-- Runs inside OBS. Does what the command center asks, and stops the stream if OBS could show anything but the game and the site's pages,
-- or play anything but the game, the music folder's files and its own clips of the match.
-- There is no network control of OBS: requests come from want.json and the answer goes to status.json, both in this PC's private folder.
local obs = obslua
local folder, game, pages = '', '', {}
local stream, record, game_on, near = false, false, false, false -- the last request, kept if the file can't be read for a moment
local problem, ticks, recording, tried = nil, 0, false, 0
local streamed = 0 -- when the stream was last asked to start
local music, allowed, track, loudest, loud = {}, {}, 1, 0, 0
local clips, saves, waiting, saved = '', nil, {}, {} -- the clips folder, the last number asked for, and the numbers OBS is still saving
local played, reel, about = nil, nil, '[]' -- the last list asked for, the clips being shown, and what the page says about them (JSON)

local KINDS = { scene = true, game_capture = true, wasapi_process_output_capture = true, browser_source = true, ffmpeg_source = true }

-- A numbered file straight in the clips folder.
local function is_clip(file)
  return clips ~= '' and file:sub(1, #clips + 1) == clips .. '/' and file:sub(#clips + 2):match('^%d+%.mp4$') ~= nil
end

local function check_source(source)
  local kind, name = obs.obs_source_get_unversioned_id(source), obs.obs_source_get_name(source)
  if not KINDS[kind] then return name .. ' (' .. kind .. ') is not allowed' end
  local settings, bad = obs.obs_source_get_settings(source), nil
  if kind == 'game_capture' and (obs.obs_data_get_string(settings, 'capture_mode') ~= 'window' or obs.obs_data_get_bool(settings, 'capture_audio')) then bad = name .. ' is not limited to the game' end
  if (kind == 'game_capture' or kind == 'wasapi_process_output_capture')
    and (obs.obs_data_get_string(settings, 'window') ~= game or obs.obs_data_get_int(settings, 'priority') ~= 2) then bad = name .. ' is not limited to the game' end
  if kind == 'browser_source' and (not pages[obs.obs_data_get_string(settings, 'url')] or obs.obs_data_get_bool(settings, 'is_local_file')) then bad = name .. ' shows another page' end
  if kind == 'ffmpeg_source' then
    local file = obs.obs_data_get_string(settings, 'local_file')
    local ours = allowed[file]
    if name == 'Clip' then ours = file == '' or is_clip(file) end
    if not obs.obs_data_get_bool(settings, 'is_local_file') or not ours then bad = name .. ' plays something outside its folder' end
  end
  obs.obs_data_release(settings)
  return bad
end

-- What is wrong with this OBS, or nil.
local function look()
  local found
  local scenes = obs.obs_frontend_get_scenes()
  if scenes then
    for _, source in ipairs(scenes) do found = found or check_source(source) end
    obs.source_list_release(scenes)
  end
  local sources = obs.obs_enum_sources()
  if sources then
    for _, source in ipairs(sources) do found = found or check_source(source) end
    obs.source_list_release(sources)
  end
  for channel = 1, 6 do -- desktop sound and microphones
    local source = obs.obs_get_output_source(channel)
    if source then
      found = found or 'a microphone or desktop sound is on'
      obs.obs_source_release(source)
    end
  end
  return found
end

-- Off means OBS lets go of the game completely. Attaching while it is in its main menu made it freeze there far more often.
-- Near means OBS attaches, which takes a second or two, with the game outside the picture and silent.
local AWAY = -5000
local LONGEST = 75 -- looks, five a second. A clip that takes longer is stuck
local function show_game(on, near)
  local match = obs.obs_get_source_by_name('Match')
  if match then
    local item = obs.obs_scene_find_source(obs.obs_scene_from_source(match), 'Game')
    if item then
      local spot = obs.vec2()
      spot.x, spot.y = on and 0 or AWAY, 0
      obs.obs_sceneitem_set_pos(item, spot)
      if obs.obs_sceneitem_visible(item) ~= (on or near) then obs.obs_sceneitem_set_visible(item, on or near) end
    end
    obs.obs_source_release(match)
  end
  local sound = obs.obs_get_source_by_name('Game sound')
  if sound then
    if obs.obs_source_muted(sound) == on then obs.obs_source_set_muted(sound, not on) end
    obs.obs_source_release(sound)
  end
end

-- Music plays while no game is on. It fades out as soon as a game is about to start, and back in slowly afterwards.
local function play_music(on)
  local source = obs.obs_get_source_by_name('Music')
  if not source then return end
  local most = reel and 0.3 or 1 -- quiet under the clips, which have the game's sound
  loud = on and (loud < most and math.min(most, loud + 0.06) or math.max(most, loud - 0.15)) or math.max(0, loud - 0.15)
  obs.obs_source_set_volume(source, loudest * loud)
  if obs.obs_source_media_get_state(source) == obs.OBS_MEDIA_STATE_ENDED and #music > 1 then
    track = track % #music + 1
    local settings = obs.obs_data_create()
    obs.obs_data_set_string(settings, 'local_file', music[track])
    obs.obs_source_update(source, settings)
    obs.obs_data_release(settings)
  end
  obs.obs_source_release(source)
end

-- A clip is moved into the picture once it really plays, and out once the curtain is over it.
local function clip_item(work)
  local match = obs.obs_get_source_by_name('Match')
  if not match then return end
  local item, source = obs.obs_scene_find_source(obs.obs_scene_from_source(match), 'Clip'), obs.obs_get_source_by_name('Clip')
  if item and source then work(item, source) end
  if source then obs.obs_source_release(source) end
  obs.obs_source_release(match)
end

local function place_clip(item, source, on)
  local spot = obs.vec2()
  spot.x, spot.y = on and 0 or AWAY, 0
  obs.obs_sceneitem_set_pos(item, spot)
  obs.obs_source_set_muted(source, not on)
end

local function load_clip(source, file)
  local settings = obs.obs_data_create()
  obs.obs_data_set_string(settings, 'local_file', file)
  obs.obs_source_update(source, settings)
  obs.obs_data_release(settings)
end

-- The site's page draws everything around the clips. It is told what is on, inside this OBS.
local function tell_page(step, n)
  local page = obs.obs_get_source_by_name('Highlights')
  if not page then return end
  local call = obs.calldata_create()
  obs.calldata_set_string(call, 'eventName', 'fs-reel')
  obs.calldata_set_string(call, 'jsonString', string.format('{"step":"%s","n":%d,"clips":%s}', step, n, about))
  obs.proc_handler_call(obs.obs_source_get_proc_handler(page), 'javascript_event', call)
  obs.calldata_destroy(call)
  obs.obs_source_release(page)
end

-- One reel: a title, then the clips with a curtain between them, then back to the result. The curtain is closed whenever no clip is on,
-- so the result is never seen in between. Times are in looks, five a second; the page's curtain takes 0.45 seconds (apps/web/components/reel.css).
local TITLE, CURTAIN, BETWEEN, FINAL = 14, 3, 5, 8
local ENDING = 700 -- milliseconds before the end of a clip, when the curtain starts to close
local function close_reel(step)
  reel.state, reel.ticks = 'closing', 0
  tell_page(step, reel.n + 1)
end

local function play_reel(stop)
  if not reel then return end
  reel.ticks = reel.ticks + 1
  clip_item(function(item, source)
    local state = obs.obs_source_media_get_state(source)
    if stop and not reel.stopped then
      reel.stopped = true
      if reel.state ~= 'final' then close_reel('end') end
    end
    if reel.state == 'waiting' then
      if reel.ticks < reel.wait then return end
      load_clip(source, reel.list[reel.n])
      reel.state, reel.ticks = 'loading', 0
    elseif reel.state == 'loading' then
      if state == obs.OBS_MEDIA_STATE_PLAYING and obs.obs_source_media_get_time(source) > 0 then
        reel.state, reel.ticks, reel.at = 'on', 0, 0
        place_clip(item, source, true)
        obs.obs_source_set_volume(source, 0.3)
        tell_page('clip', reel.n)
      elseif reel.ticks == 6 then obs.obs_source_media_restart(source)
      elseif reel.ticks > 15 then close_reel(reel.n < #reel.list and 'next' or 'end') end -- it never came: go on to the next
    elseif reel.state == 'on' then
      local at, long = obs.obs_source_media_get_time(source), obs.obs_source_media_get_duration(source)
      if reel.ticks <= 3 then obs.obs_source_set_volume(source, math.min(1, 0.3 + 0.25 * reel.ticks)) end
      local over = at < reel.at or state ~= obs.OBS_MEDIA_STATE_PLAYING and state ~= obs.OBS_MEDIA_STATE_BUFFERING
      reel.at = at
      if over or long > 0 and at >= long - ENDING or reel.ticks > LONGEST then close_reel(reel.n < #reel.list and 'next' or 'end') end
    elseif reel.state == 'closing' then
      obs.obs_source_set_volume(source, math.max(0, 1 - reel.ticks / CURTAIN))
      if reel.ticks < CURTAIN then return end
      place_clip(item, source, false)
      load_clip(source, '')
      reel.ticks = 0
      if reel.stopped or reel.n == #reel.list then
        reel.state = 'final'
      else
        reel.n, reel.state, reel.wait = reel.n + 1, 'waiting', BETWEEN -- OBS needs a moment to let go of one file before the next
      end
    elseif reel.ticks >= (reel.stopped and 1 or FINAL) then
      tell_page('off', reel.n)
      reel = nil
    end
  end)
end

-- OBS holds the last seconds in memory while it sends or saves anyway, with the same encoder, so this is nearly free.
local function keep_clips(on)
  local active = obs.obs_frontend_replay_buffer_active()
  if on and not active and ticks % 10 == 0 then obs.obs_frontend_replay_buffer_start() end
  if not on and active then obs.obs_frontend_replay_buffer_stop() end
  return active
end

local function on_event(event)
  if event == obs.OBS_FRONTEND_EVENT_REPLAY_BUFFER_SAVED and #waiting > 0 then
    saved[#saved + 1] = table.remove(waiting, 1) .. ' ' .. obs.obs_frontend_get_last_replay()
  end
end

-- Returns true when the list is empty, which means: stop the clips.
local function read_clips(want, active)
  local number, list_number = obs.obs_data_get_int(want, 'clip'), obs.obs_data_get_int(want, 'play')
  if saves and number > saves and active then
    waiting[#waiting + 1] = number
    obs.obs_frontend_replay_buffer_save()
  end
  saves = number
  local halt = false
  if played and list_number > played then
    local list = obs.obs_data_get_array(want, 'list')
    halt = obs.obs_data_array_count(list) == 0
    local files = {}
    for i = 0, obs.obs_data_array_count(list) - 1 do
      local item = obs.obs_data_array_item(list, i)
      local file = obs.obs_data_get_string(item, 'path')
      if is_clip(file) then files[#files + 1] = file end
      obs.obs_data_release(item)
    end
    obs.obs_data_array_release(list)
    if #files > 0 and not reel then
      about = obs.obs_data_get_string(want, 'about')
      if about == '' then about = '[]' end
      reel = { list = files, n = 1, state = 'waiting', ticks = 0, wait = TITLE }
      tell_page('intro', 1)
    end
  end
  played = list_number
  return halt
end

local function tick()
  ticks = ticks + 1
  problem = problem or look() -- a problem stays until OBS is started again
  local halt = false
  local want = obs.obs_data_create_from_json_file(folder .. '/want.json')
  if want then
    stream, record = obs.obs_data_get_bool(want, 'stream'), obs.obs_data_get_bool(want, 'record')
    game_on, near = obs.obs_data_get_bool(want, 'game'), obs.obs_data_get_bool(want, 'near')
    if clips ~= '' then halt = read_clips(want, obs.obs_frontend_replay_buffer_active()) end
    obs.obs_data_release(want)
  end
  if problem then stream, record, game_on, near = false, false, false, false end
  show_game(game_on, near)
  if clips ~= '' then play_reel(halt or game_on or near or problem ~= nil or not (stream or record)) end
  play_music((stream or record) and not game_on and not near)
  local active = obs.obs_frontend_streaming_active()
  if clips ~= '' then keep_clips((stream or record) and (active or recording)) end
  -- By the clock, not by ticks: after the PC stalls OBS runs the missed ticks at once, and two connections opened together crash it.
  if stream and not active and os.time() - streamed >= 10 then
    streamed = os.time()
    obs.obs_frontend_streaming_start()
  end
  if not stream and active then obs.obs_frontend_streaming_stop() end
  recording = obs.obs_frontend_recording_active()
  if record and not recording and os.time() - tried >= 5 then
    tried = os.time()
    obs.obs_frontend_recording_start()
  end
  if not record then tried = 0 end
  if not record and recording then obs.obs_frontend_recording_stop() end
  if ticks % 5 == 0 then
    local status = obs.obs_data_create()
    obs.obs_data_set_int(status, 'tick', ticks)
    obs.obs_data_set_bool(status, 'recording', recording)
    obs.obs_data_set_string(status, 'problem', problem or '')
    obs.obs_data_set_string(status, 'clips', table.concat(saved, '\n'))
    obs.obs_data_set_string(status, 'clip', reel and reel.list[reel.n] or '')
    local output = obs.obs_frontend_get_streaming_output()
    if output then
      obs.obs_data_set_bool(status, 'streaming', obs.obs_output_active(output) and not obs.obs_output_reconnecting(output))
      obs.obs_data_set_int(status, 'frames', obs.obs_output_get_total_frames(output))
      obs.obs_data_set_int(status, 'dropped', obs.obs_output_get_frames_dropped(output))
      obs.obs_output_release(output)
    end
    obs.obs_data_save_json_safe(status, folder .. '/status.json', 'tmp', 'bak')
    obs.obs_data_release(status)
  end
end

function script_description() return 'Fantasy Smash: shows only the game and the site.' end

function script_load(settings)
  folder, game = obs.obs_data_get_string(settings, 'folder'), obs.obs_data_get_string(settings, 'game')
  for _, name in ipairs({ 'scoreboard', 'popups', 'highlights' }) do
    local page = obs.obs_data_get_string(settings, name)
    if page ~= '' then pages[page] = true end
  end
  clips = obs.obs_data_get_string(settings, 'clips')
  if clips ~= '' then obs.obs_frontend_add_event_callback(on_event) end
  loudest = obs.obs_data_get_double(settings, 'music_volume')
  local list = obs.obs_data_get_array(settings, 'music')
  for i = 0, obs.obs_data_array_count(list) - 1 do
    local item = obs.obs_data_array_item(list, i)
    music[i + 1] = obs.obs_data_get_string(item, 'path')
    allowed[music[i + 1]] = true
    obs.obs_data_release(item)
  end
  obs.obs_data_array_release(list)
  obs.timer_add(tick, 200)
end
