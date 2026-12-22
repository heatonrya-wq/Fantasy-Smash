-- Plays one Smash 64 VS match in BizHawk without menus, and writes what happens for ssb64_adapter.py.
--
-- At the game's first screen change after boot, this fills in the next battle's settings and switches the screen to
-- the VS battle, so no menu is ever shown. Addresses are from the ssb-decomp-re symbols for the US ROM
-- (SHA-1 e2929e10fccc0aa84e5776227e798abc07cedabf); see docs/multi-game-plan.md, G.1.
--
-- The request file (FS64_REQUEST) has one setting per line, "name value ...". This writes JSON lines to the "out" path:
--   {"kind":"loading"}     the battle starts to load: its countdown is still to come
--   {"kind":"read", ...}   the settings as the battle loaded them, once the countdown is over
--   {"kind":"sample", "frame":n, "status":s, "p":[[stock, percent, kos x4, damage taken from x4, self-destructs], x4]}
--   {"kind":"end", "frame":n, "status":s, "scene":s}

local BUS = 'System Bus'
local SCENE = 0x800A4AD0        -- gSCManagerSceneData.scene_curr, then scene_prev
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

local request = {fighters = {}, pokes = {}}
for line in io.lines(os.getenv('FS64_REQUEST')) do
  local words = {}
  for word in line:gmatch('%S+') do words[#words + 1] = word end
  if words[1] == 'fighter' then
    request.fighters[#request.fighters + 1] = {kind = tonumber(words[2]), level = tonumber(words[3]), team = tonumber(words[4])}
  elseif words[1] == 'poke' then         -- a game setting outside the battle state: address and 32-bit value
    request.pokes[#request.pokes + 1] = {address = tonumber(words[2]), value = tonumber(words[3])}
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
local function observe_items(frame)
  local obj = r32(0x80046700)
  for _ = 1, 32 do
    if not in_ram(obj) then return end
    local item = r32(obj + 0x84)
    if in_ram(item) and r32(item + 4) == obj then
      local kind = rs32(item + 0x0C)
      if kind >= 0 and kind < 256 and not seen_items[kind] then
        seen_items[kind] = true
        observed[#observed + 1] = string.format('{"frame":%d,"item":%d}', frame, kind)
      end
    end
    obj = r32(obj + 4)
  end
end

local function percent(player)
  -- The fighter's live damage: SCPlayerData.fighter_gobj -> GObj.user_data -> FTStruct.percent_damage
  local gobj = r32(player + 0x58)
  if not in_ram(gobj) then return 0 end
  local fighter = r32(gobj + 0x84)
  if not in_ram(fighter) then return 0 end
  return rs32(fighter + 0x2C)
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
  w8(BATTLE + 0x08, 0)                     -- no handicap
  w8(BATTLE + 0x09, request.team_attack)
  w32(BATTLE + 0x0C, request.items)
  w8(BATTLE + 0x1C, request.rate)
  for _, poke in ipairs(request.pokes) do w32(poke.address, poke.value) end
  for i = 0, 3 do
    local player, fighter = BATTLE + PLAYER + PLAYER_SIZE * i, request.fighters[i + 1]
    if fighter then
      w8(player + 0x00, fighter.level); w8(player + 0x02, 1); w8(player + 0x03, fighter.kind)
      w8(player + 0x04, fighter.team); w8(player + 0x05, fighter.team); w8(player + 0x06, 0)  -- in team battles the game reads a fighter's team from +0x05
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
    parts[#parts + 1] = string.format('{"kind":%d,"level":%d,"team":%d,"cpu":%s}', r8(player + 0x03), r8(player), r8(player + 0x04),
      r8(player + 0x02) == 1 and 'true' or 'false')
  end
  local pokes = {}
  for _, poke in ipairs(request.pokes) do pokes[#pokes + 1] = string.format('[%d,%d]', poke.address, r32(poke.address)) end
  write(string.format('{"kind":"read","stage":%d,"stocks":%d,"rules":%d,"minutes":%d,"items":%d,"rate":%d,"teams":%d,"team_attack":%d,"fighters":[%s],"pokes":[%s]}',
    r8(BATTLE + 0x01), r8(BATTLE + 0x07) + 1, r8(BATTLE + 0x03), r8(BATTLE + 0x06), r32(BATTLE + 0x0C), r8(BATTLE + 0x1C), r8(BATTLE + 0x02),
    r8(BATTLE + 0x09), table.concat(parts, ','), table.concat(pokes, ',')))
end

local function sample(frame)
  local parts = {}
  for i = 0, #request.fighters - 1 do
    local p = BATTLE + PLAYER + PLAYER_SIZE * i
    parts[#parts + 1] = string.format('[%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]', rs8(p + 0x0B), percent(p),
      rs32(p + 0x18), rs32(p + 0x1C), rs32(p + 0x20), rs32(p + 0x24), rs32(p + 0x3C), rs32(p + 0x40), rs32(p + 0x44), rs32(p + 0x48), rs32(p + 0x30))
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
    if not read and r8(BATTLE + 0x11) >= 1 then
      read_back(); read = true
      if request.song_address then song = string.format(',"song":%d', rs32(request.song_address)) end  -- the song Remix picked for this battle
    end
    if read then
      battle_frame = battle_frame + 1
      if battle_frame == 30 and request.stock_dump == 1 then dump_stocks() end
      observe_items(battle_frame)
      local now = sample(battle_frame)
      local body = now:gsub('"frame":%d+,', '')
      if body ~= sent then write(now); sent = body end
    end
  end
  if forced and (scene == VS_RESULTS or (read and r8(BATTLE + 0x11) >= STATUS_END and battle_frame > 0 and scene ~= VS_BATTLE)) then
    break
  end
  if forced and scene ~= VS_BATTLE and scene ~= VS_RESULTS and read then break end
end
write(string.format('{"kind":"end","frame":%d,"status":%d,"scene":%d,"observedItems":[%s]%s}', battle_frame, r8(BATTLE + 0x11), r8(SCENE), table.concat(observed, ','), song))
out:close()
client.exit()
