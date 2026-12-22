-- Plays one Smash 64 VS match in BizHawk without menus, and writes what happens for ssb64_adapter.py.
--
-- At the game's first screen change after boot, this fills in the next battle's settings and switches the screen to
-- the VS battle, so no menu is ever shown. Addresses are from the ssb-decomp-re symbols for the US ROM
-- (SHA-1 e2929e10fccc0aa84e5776227e798abc07cedabf); see docs/multi-game-plan.md, G.1.
--
-- The request file (FS64_REQUEST) has one setting per line, "name value ...". This writes JSON lines to the "out" path:
--   {"kind":"loading"}     the battle starts to load: its countdown is still to come
--   {"kind":"read", ...}   the settings as the battle loaded them, once the countdown is over
--   {"kind":"sample", "frame":n, "status":s, "p":[[stock, percent, kos x4, damage taken from x4, self-destructs,
--      last hit by an item, last hit sent downward, knocked-out state or -1, side of the stage], x4]}
--   {"kind":"end", "frame":n, "reason":"stocks" or "time", "status":s, "scene":s}

local BUS = 'System Bus'
local SCENE = 0x800A4AD0        -- gSCManagerSceneData.scene_curr, then scene_prev
local BATTLE_POINTER = 0x800A50E8  -- gSCManagerBattleState: moves off BATTLE for sudden death
local GKIND = 0x800A4ADF        -- gSCManagerSceneData.gkind, which the VS battle copies
local BATTLE = 0x800A4D08       -- gSCManagerTransferBattleState, which the VS battle uses
local SEED_POINTER = 0x8003B944 -- sSYUtilsRandomSeedPtr: where the game keeps its random number. The same in Smash Remix
local PLAYER, PLAYER_SIZE = 0x20, 0x74
local VS_BATTLE, VS_RESULTS = 22, 24
local STATUS_END = 5

local function r8(a) return memory.read_u8(a, BUS) end
local function rs8(a) return memory.read_s8(a, BUS) end
local function r32(a) return memory.read_u32_be(a, BUS) end
local function rs32(a) return memory.read_s32_be(a, BUS) end
local function w8(a, v) memory.write_u8(a, v, BUS) end
local function w32(a, v) memory.write_u32_be(a, v, BUS) end

local request = {fighters = {}, pokes = {}, memory = {}, changes = {}}
for line in io.lines(os.getenv('FS64_REQUEST')) do
  local words = {}
  for word in line:gmatch('%S+') do words[#words + 1] = word end
  if words[1] == 'fighter' then
    request.fighters[#request.fighters + 1] = {kind = tonumber(words[2]), level = tonumber(words[3]), team = tonumber(words[4]),
      handicap = tonumber(words[5]), costume = tonumber(words[6]), shade = tonumber(words[7])}
  elseif words[1] == 'poke' then         -- a game setting outside the battle state: address and 32-bit value
    request.pokes[#request.pokes + 1] = {address = tonumber(words[2]), value = tonumber(words[3])}
  elseif words[1] == 'memory' then       -- our own code and tables, see n64_codes.py
    request.memory[#request.memory + 1] = {address = tonumber(words[2]), value = tonumber(words[3])}
  elseif words[1] == 'change' then       -- two words of the game's code or tables: what they must be, and what they become
    request.changes[#request.changes + 1] = {address = tonumber(words[2]), old = {tonumber(words[3]), tonumber(words[4])}, new = {tonumber(words[5]), tonumber(words[6])}}
  elseif words[1] == 'out' then
    request.out = line:sub(5)
  else
    request[words[1]] = tonumber(words[2])
  end
end

local out = io.open(request.out, 'w')
local function write(text) out:write(text .. '\n'); out:flush() end

local function in_ram(address) return address >= 0x80000000 and address < 0x80800000 end

-- gGCCommonLinks[4] is the US game's active item list. Record each kind once, containers included,
-- independently of the switch mask we wrote at setup; the adapter decides which kinds count.
local seen_items, observed = {}, {}
-- Every Pokemon out of a Poke Ball (kinds 32 to 44), with the fighter whose ball it was: ITStruct.owner_gobj and .player.
local out_now, summons = {}, {}
local function observe_items(frame)
  local obj, before = r32(0x80046700), out_now
  out_now = {}
  for _ = 1, 32 do
    if not in_ram(obj) then return end
    local item = r32(obj + 0x84)
    if in_ram(item) and r32(item + 4) == obj then
      local kind = rs32(item + 0x0C)
      if kind >= 0 and kind < 256 and not seen_items[kind] then
        seen_items[kind] = true
        observed[#observed + 1] = string.format('{"frame":%d,"item":%d}', frame, kind)
      end
      if kind >= 32 and kind <= 44 then
        out_now[item] = kind
        if before[item] ~= kind then
          local player = r8(item + 0x15)
          summons[#summons + 1] = string.format('[%d,%s,"pokemon",%d]', frame, r32(item + 0x08) ~= 0 and player < 4 and tostring(player) or 'null', kind)
        end
      end
    end
    obj = r32(obj + 4)
  end
end

-- SCPlayerData.fighter_gobj -> GObj.user_data, the live FTStruct, or nil
local function fighter_of(player)
  local gobj = r32(player + 0x58)
  if not in_ram(gobj) then return nil end
  local fighter = r32(gobj + 0x84)
  return in_ram(fighter) and fighter or nil, gobj
end

-- The battle code is loaded from the cartridge for each battle, so a change is made where the original words are seen.
local function make_changes()
  for _, change in ipairs(request.changes) do
    if r32(change.address) == change.old[1] and r32(change.address + 4) == change.old[2] then
      w32(change.address, change.new[1]); w32(change.address + 4, change.new[2])
    end
  end
end

local function changes_made()
  local made = 0
  for _, change in ipairs(request.changes) do
    if r32(change.address) == change.new[1] and r32(change.address + 4) == change.new[2] then made = made + 1 end
  end
  return made
end

-- Whether the hit a fighter just took came from an item: thrown or swung, its shots, or a Poke Ball's Pokemon.
-- FTStruct.damage_object_class (1 fighter, 2 weapon, 3 item, 4 stage) and damage_object_kind.
local function hit_by_item(fighter)
  local class, kind = rs32(fighter + 0x820), rs32(fighter + 0x824)
  if class == 3 then return kind < 20 or (kind >= 32 and kind < 0x3A) end  -- not Ness's fire, Link's bombs or the stage's own
  if class == 2 then return kind >= 0x14 and kind <= 0x1D end              -- Ray Gun shots to Koffing's smog
  if class ~= 1 then return false end
  local by = rs32(fighter + 0x80C)                                         -- damage_player
  local attacker = by >= 0 and by < 4 and fighter_of(BATTLE + PLAYER + PLAYER_SIZE * by)
  if not attacker then return false end
  local status = rs32(attacker + 0x24)
  return (status >= 126 and status <= 141) or (status >= 146 and status <= 151)  -- item swings, and the Hammer
end

local extras, pickups = {}, {}
for i = 1, 4 do extras[i] = {taken = 0, item = 0, down = 0, held = 0, star = 0} end
local function extra(i, player, frame)
  local memo, fighter, gobj = extras[i + 1], fighter_of(player)
  if not fighter then return 0, '0,0,-1,0' end
  local taken = rs32(player + 0x3C) + rs32(player + 0x40) + rs32(player + 0x44) + rs32(player + 0x48)
  if taken > memo.taken then
    memo.item = hit_by_item(fighter) and 1 or 0
    memo.down = memory.readfloat(fighter + 0x58, true, BUS) < 0 and 1 or 0  -- physics.vel_damage_air.y
  end
  memo.taken = taken
  local held = r32(fighter + 0x84C)                                        -- item_gobj
  if held ~= memo.held and in_ram(held) and in_ram(r32(held + 0x84)) then
    pickups[#pickups + 1] = string.format('[%d,%d,%d]', frame, i, rs32(r32(held + 0x84) + 0x0C))
  end
  memo.held = held
  local star = rs32(fighter + 0x5B0)                                       -- star_invincible_tics: the Starman is taken by touch
  if star > memo.star then pickups[#pickups + 1] = string.format('[%d,%d,6]', frame, i) end
  memo.star = star
  local status, side = rs32(fighter + 0x24), 0
  if status < 0 or status > 3 then
    status = -1                                                            -- 0 bottom, 1 side, 2 star, 3 into the screen
  elseif status == 1 then
    side = memory.readfloat(r32(gobj + 0x74) + 0x1C, true, BUS) < 0 and -1 or 1
  end
  return rs32(fighter + 0x2C), string.format('%d,%d,%d,%d', memo.item, memo.down, status, side)
end

local function set_up()
  -- The game boots with the same random number every time, so the same settings would replay the same match.
  local seed = r32(SEED_POINTER)
  if not in_ram(seed) then error('no random seed') end
  w32(seed, request.seed)
  w8(BATTLE + 0x00, 1)                     -- VS
  w8(BATTLE + 0x01, request.stage); w8(GKIND, request.stage)
  w8(BATTLE + 0x02, 1)                     -- teams
  w8(BATTLE + 0x03, request.rules)
  w8(BATTLE + 0x04, 0); w8(BATTLE + 0x05, #request.fighters)
  w8(BATTLE + 0x06, request.minutes)
  w8(BATTLE + 0x07, request.stocks - 1)  -- the game counts lives left after this one; -1 is out
  w8(BATTLE + 0x08, 0)                     -- the menu's handicap setting; the fight itself reads each fighter's number
  w8(BATTLE + 0x09, request.team_attack)
  w32(BATTLE + 0x0C, request.items)
  w8(BATTLE + 0x1C, request.rate)
  for _, poke in ipairs(request.pokes) do w32(poke.address, poke.value) end
  for _, word in ipairs(request.memory) do w32(word.address, word.value) end
  for i = 0, 3 do
    local player, fighter = BATTLE + PLAYER + PLAYER_SIZE * i, request.fighters[i + 1]
    if fighter then
      w8(player + 0x00, fighter.level); w8(player + 0x02, 1); w8(player + 0x03, fighter.kind)
      w8(player + 0x04, fighter.team); w8(player + 0x05, fighter.team)  -- in team battles the game reads a fighter's team from +0x05
      w8(player + 0x01, fighter.handicap); w8(player + 0x06, fighter.costume); w8(player + 0x07, fighter.shade)
      w8(player + 0x08, fighter.team == 2 and 3 or fighter.team)  -- marker and emblem color: 0 red, 1 blue, 3 green
      w8(player + 0x09, 0)                   -- one stock icon for each stock left
      w8(player + 0x0A, 4)                   -- the CP marker, as the menus give a computer player
      w8(player + 0x0B, request.stocks - 1)
    else
      w8(player + 0x02, 2)                   -- nobody
    end
  end
end

local function read_back()
  local parts = {}
  for i = 0, #request.fighters - 1 do
    local player = BATTLE + PLAYER + PLAYER_SIZE * i
    parts[#parts + 1] = string.format('{"kind":%d,"level":%d,"team":%d,"handicap":%d,"costume":%d,"cpu":%s}', r8(player + 0x03), r8(player), r8(player + 0x04), r8(player + 0x01), r8(player + 0x06),
      r8(player + 0x02) == 1 and 'true' or 'false')
  end
  local pokes = {}
  for _, poke in ipairs(request.pokes) do pokes[#pokes + 1] = string.format('[%d,%d]', poke.address, r32(poke.address)) end
  write(string.format('{"kind":"read","stage":%d,"stocks":%d,"rules":%d,"minutes":%d,"items":%d,"rate":%d,"teams":%d,"team_attack":%d,"changes":%d,"fighters":[%s],"pokes":[%s]}',
    r8(BATTLE + 0x01), r8(BATTLE + 0x07) + 1, r8(BATTLE + 0x03), r8(BATTLE + 0x06), r32(BATTLE + 0x0C), r8(BATTLE + 0x1C), r8(BATTLE + 0x02),
    r8(BATTLE + 0x09), changes_made(), table.concat(parts, ','), table.concat(pokes, ',')))
end

local function sample(frame)
  local parts = {}
  for i = 0, #request.fighters - 1 do
    local p = BATTLE + PLAYER + PLAYER_SIZE * i
    local percent, more = extra(i, p, frame)
    parts[#parts + 1] = string.format('[%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%s]', rs8(p + 0x0B), percent,
      rs32(p + 0x18), rs32(p + 0x1C), rs32(p + 0x20), rs32(p + 0x24), rs32(p + 0x3C), rs32(p + 0x40), rs32(p + 0x44), rs32(p + 0x48), rs32(p + 0x30), more)
  end
  return string.format('{"kind":"sample","frame":%d,"status":%d,"p":[%s]}', frame, r8(BATTLE + 0x11), table.concat(parts, ','))
end


local function hex(a, n)
  local t = {}
  for i = 0, n - 1 do t[#t + 1] = string.format('%02x', memory.read_u8(a + i, BUS)) end
  return table.concat(t)
end
-- Only for tools/runner/remix_faces.py (request line "stock_dump 1"): each fighter's stock icon, by the decomp's
-- FTStruct.attr (+0x9C8) -> FTAttributes.sprites (+0x340) -> FTSprites {stock_sprite, stock_luts}. Sprite and Bitmap are libultra's.
local function dump_stocks()
  for i = 0, #request.fighters - 1 do
    local p = BATTLE + PLAYER + PLAYER_SIZE * i
    local gobj = r32(p + 0x58); local f = in_ram(gobj) and r32(gobj + 0x84) or 0
    local attr = in_ram(f) and r32(f + 0x9C8) or 0
    local spr = in_ram(attr) and r32(attr + 0x340) or 0
    if in_ram(spr) then
      local sprite, luts = r32(spr), r32(spr + 4)
      local nb, bitmap = memory.read_s16_be(sprite + 0x28, BUS), r32(sprite + 0x34)
      local bufs = {}
      for b = 0, nb - 1 do bufs[#bufs + 1] = '"' .. hex(r32(bitmap + b * 0x10 + 8), 0x800) .. '"' end
      local lut = in_ram(luts) and r32(luts) or 0
      write(string.format('{"kind":"stock","fighter":%d,"sprite":"%s","bitmaps":"%s","bufs":[%s],"lut":"%s"}', request.fighters[i + 1].kind,
        hex(sprite, 0x44), hex(bitmap, nb * 0x10), table.concat(bufs, ','), in_ram(lut) and hex(lut, 0x200) or ''))
    else
      write(string.format('{"kind":"stock","fighter":%d,"missing":true}', request.fighters[i + 1].kind))
    end
  end
end

emu.limitframerate(request.fast ~= 1)  -- always say which: BizHawk remembers the last run's choice

local frame, last_scene, forced, read, battle_frame, sent = 0, r8(SCENE), false, false, 0, ''
local song = ''
local timed_out = false
local limit = request.limit_frames or (60 * 60 * 20)
while frame < limit do
  emu.frameadvance()
  frame = frame + 1
  local scene = r8(SCENE)
  if not forced and scene ~= last_scene then
    set_up()
    w8(SCENE + 1, scene); w8(SCENE, VS_BATTLE)
    forced, scene = true, VS_BATTLE
    write('{"kind":"loading"}')
  end
  last_scene = scene
  if forced and scene == VS_BATTLE then
    make_changes()
    if not read and r8(BATTLE + 0x11) >= 1 then
      read_back(); read = true
      if request.song_address then song = string.format(',"song":%d', rs32(request.song_address)) end  -- the song Remix picked for this battle
    end
    if read then
      battle_frame = battle_frame + 1
      if battle_frame == 30 and request.stock_dump == 1 then dump_stocks() end
      -- gSCManagerBattleState.time_remain. What happens once time is up doesn't count.
      if not timed_out and r8(BATTLE + 0x11) == STATUS_END and request.rules % 2 == 1 and request.minutes < 100 and r32(BATTLE + 0x14) == 0 then timed_out = true end
      if r32(BATTLE_POINTER) ~= BATTLE then break end  -- a tie on time: the league's own rule decides, not sudden death
      observe_items(battle_frame)
      local now = sample(battle_frame)
      local body = now:gsub('"frame":%d+,', '')
      if body ~= sent and not timed_out then write(now); sent = body end
    end
  end
  if forced and (scene == VS_RESULTS or (read and r8(BATTLE + 0x11) >= STATUS_END and battle_frame > 0 and scene ~= VS_BATTLE)) then
    break
  end
  if forced and scene ~= VS_BATTLE and scene ~= VS_RESULTS and read then break end
end
write(string.format('{"kind":"end","frame":%d,"reason":"%s","status":%d,"scene":%d,"observedItems":[%s],"pickups":[%s],"summons":[%s]%s}', battle_frame, timed_out and 'time' or 'stocks', r8(BATTLE + 0x11), r8(SCENE), table.concat(observed, ','), table.concat(pickups, ','), table.concat(summons, ','), song))
out:close()
client.exit()
