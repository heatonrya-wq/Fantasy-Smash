//! Fantasy Smash runner plugin for Super Smash Bros. Ultimate 13.0.5, loaded by Skyline inside Eden.
//!
//! It talks to the runner (tools/runner/ultimate_adapter.py) through two files on the emulated SD card:
//!
//! - `sd:/fantasy/out.jsonl`, written here, one JSON object a line:
//!   `{"t":"boot",...}`, `{"t":"scene","to":name,"from":name}`, `{"t":"f","n":frame,"p":[[entry,kind,color,stocks,damage,dead,sd,beat,cpu,team,hit by,item,costume,ko reason,ko mode,ko x,launch speed],..],"stage":id,"go":bool,"result":bool}`
//!   (only when something changed), `{"t":"ack","id":n}`, `{"t":"peek","id":n,"addr":a,"hex":...}`, `{"t":"pad",...}`, `{"t":"force",...}`, `{"t":"log","msg":...}`.
//! - `sd:/fantasy/cmd.txt`, written by the runner, one command a line: `<id> <verb> <args..>`. Lines are run once, in id order:
//!   `press <mask hex> <frames>` holds menu buttons on the first connected controller, then lets go for a few frames;
//!   `wait <frames>` sends `{"t":"waited","id":n}` that many frames after the presses before it are done;
//!   `stick <x> <y> <frames>` holds the left stick (-1.0 to 1.0); `force <port 1-8> <ui_chara hash hex> <costume> [card ui_chara]`
//!   makes that port's Random pick this fighter (and, given, puts that fighter on the card, as Pyra/Mythra need); `stage <StageID>` loads that stage whatever the menus picked; `song <ui_bgm_id hex>` plays that song in the battle (music.rs); `knockback <port> <ratio>` scales the knockback that fighter takes; `team <port> <0|1>` and `owner <item kind> <0|1>` make items one team's (parity.rs); `summon <assist|pokemon> <0|1|spare> <item kind>..` gives teams their own Pokémon and Assist Trophies (summons.rs); `spirit`, `tweak` and `start` give a fighter spirits, stat changes and a starting percent (spirits.rs); `unforce` clears all of these; `peek <addr> <len>` and `poke <addr> <hex bytes>`, where addr is hex and
//!   `t+` means from the start of the game's code. A new `session <token>` line starts the ids again.
//!
//! Stats use only functions the game exports by name (lua_bind), so they don't depend on this build. The fixed code offsets
//! (scene change, controller update, decided fighter, frame tick) are 13.0.5's, from HewDraw Remix's 13.0.5 port and
//! smush_info, and are only hooked when the game says it is 13.0.5.

use std::collections::VecDeque;
use std::io::Write;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

use skyline::hooks::{getRegionAddress, InlineCtx, Region};
use smash::app::{self, lua_bind::*};

mod music;
mod parity;
mod spirits;
mod throws;
mod summons;

const DIR: &str = "sd:/fantasy";
const OUT: &str = "sd:/fantasy/out.jsonl";
const CMD: &str = "sd:/fantasy/cmd.txt";
const GAME_VERSION: &str = "13.0.5";

const SCENE_CHANGE: usize = 0x37266d0; // (queue, target, leaving, params); the name is a C string at +8
const CONTROLLER_UPDATE: usize = 0x3665670; // (controller, ..), the raw pad the menus read
const SET_RANDOM_FIGHTER: usize = 0x1a0d540; // (record, ..): port at byte 0 (from 1), ui_chara at word 3 (low 40 bits), costume at +0x20
const COPY_FIGHTER_RECORD: usize = 0x17989e8; // inline, x0 = the record about to be copied into the match
const CSS_READY_CHECK: usize = 0x1a2fecc; // inline in the CSS's ready check: x24 = the CharaSelect, w11 = players needed to start
const LOAD_MELEE_SCENE: usize = 0x1850810; // (setup): called when a battle loads // inline, once a frame on the main thread, after the frame's objects ran
/// Where the game takes the battle's stage ID (smash's StageID). HewDraw Remix 13.0.5, stage_hazards.rs and lib.rs.
const STAGE_PRELOAD: usize = 0x25f7c80; // (manager, info): the stage's ID is the u16 at info
const STAGE_INFO: usize = 0x25fca94; // inline, x1 = the same info
const STAGE_INIT: usize = 0x178a9c0; // inline, w1 = the stage ID
/// Inline in the Trainer's change: x8 = which Pokémon comes next (0 Squirtle, 1 Ivysaur, 2 Charizard).
const NEXT_POKEMON: usize = 0x34cec44;
/// (FighterManager, attacker object, receiver object, ..): called for every hit that lands.
const HIT_LANDED: usize = 0x67a7b0;
const KEY_MASK: u64 = 0xFFFFFF_0000000000;
const NANA: i32 = 76;
/// How long after a hit a fighter's new damage still counts as that hit's.
const HIT_FRAMES: u64 = 60;
/// Fighters whose down special turns them into another draftable fighter: the Trainer's three Pokémon, Pyra and Mythra.
/// The runner stops that move on its first frame, so each fighter stays itself for the whole match.
const SWAPPERS: [i32; 5] = [0x24, 0x25, 0x26, 0x5A, 0x5B];

static LINES: Mutex<Vec<String>> = Mutex::new(Vec::new());
static FRAME: AtomicU64 = AtomicU64::new(0);
static MANAGER: AtomicUsize = AtomicUsize::new(0);
static ITEM_MANAGER: AtomicUsize = AtomicUsize::new(0);
static MENU_NPAD: AtomicU32 = AtomicU32::new(u32::MAX);
static OFFSETS_OK: AtomicBool = AtomicBool::new(false);

fn emit(line: String) {
    if let Ok(mut lines) = LINES.lock() {
        if lines.len() < 20000 {
            lines.push(line);
        }
    }
}

fn log(msg: impl AsRef<str>) {
    emit(format!("{{\"t\":\"log\",\"n\":{},\"msg\":{}}}", FRAME.load(Relaxed), quote(msg.as_ref())));
}

fn quote(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn text_base() -> usize {
    unsafe { getRegionAddress(Region::Text) as usize }
}

fn game_version() -> String {
    let mut v = skyline::nn::oe::DisplayVersion { name: [0; 16] };
    unsafe { skyline::nn::oe::GetDisplayVersion(&mut v) };
    let end = v.name.iter().position(|&b| b == 0).unwrap_or(16);
    String::from_utf8_lossy(&v.name[..end]).trim().to_string()
}

// ---------- commands from the runner ----------

#[derive(Clone, Copy)]
struct Press {
    mask: u32,
    stick: Option<(f32, f32)>,
    frames: u32,
    tell: u64, // a `wait`: the command to answer when it is over, or 0
}

struct Pad {
    queue: VecDeque<Press>,
    active: Option<Press>,
    left: u32,
    gap: u32,
    start: u64,
    last_frame: u64,
}

static PAD: Mutex<Pad> = Mutex::new(Pad { queue: VecDeque::new(), active: None, left: 0, gap: 0, start: 0, last_frame: u64::MAX });
/// Per port: the chosen fighter (record word 3), its costume and, when not 0, the fighter on the card (word 2).
static FORCED: Mutex<[Option<(u64, u8, u64)>; 8]> = Mutex::new([None; 8]);
/// Bytes of a Mii fighter record (from the save's mii_<n>.bin) the record takes at +0x38, as a card has at +0x228.
const MII_LEN: usize = 0x90;
/// Per port: the Mii fighter record to use; all zero leaves the record's own.
static MII: Mutex<[[u8; MII_LEN]; 8]> = Mutex::new([[0; MII_LEN]; 8]);
/// Per port: the CPU level the record takes at +0x21 (0 leaves it). The character select builds its cards from these
/// records, and a CPU the saved ruleset brings (P2) keeps level 3 whatever its card says.
static LEVEL: Mutex<[u8; 8]> = Mutex::new([0; 8]);
/// The stage every battle loads, or NO_STAGE for the one picked in the menus.
const NO_STAGE: u32 = u32::MAX;
static STAGE: AtomicU32 = AtomicU32::new(NO_STAGE);
/// The victory screen's own stage. It is loaded in the battle's scene, and with the match's stage in its place Coliseum
/// crashed the game: that stage reads a list there that only a battle fills (0x284d490, December 23, 2026).
const RESULTS_STAGE: u16 = 310;
/// Per entry: what the knockback the fighter takes is multiplied by, as f32 bits (0 leaves the game's).
static KNOCKBACK: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];
/// Per entry: who landed the last hit on it (entry, or -1 for nobody's), whether it was an item, and the frame.
static HITS: Mutex<[(i32, bool, u64); 8]> = Mutex::new([(-1, false, 0); 8]);
/// Whether the entry plays one of the Trainer's Pokémon (kept while it is out of the battle between stocks).
static TRAINER: [AtomicBool; 8] = [const { AtomicBool::new(false) }; 8];
/// Item kinds already reported, one bit each.
static ITEMS_SEEN: [AtomicU64; 8] = [const { AtomicU64::new(0) }; 8];
static REDIRECTS: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());
static DUMP_LEN: AtomicUsize = AtomicUsize::new(0x200);

fn parse_addr(text: &str) -> Option<usize> {
    let (base, rest) = match text.strip_prefix("t+") {
        Some(rest) => (text_base(), rest),
        None => (0, text),
    };
    usize::from_str_radix(rest.trim_start_matches("0x"), 16).ok().map(|x| base + x)
}

#[repr(C)]
#[derive(Default)]
struct MemoryInfo {
    addr: u64,
    size: u64,
    kind: u32,
    attr: u32,
    perm: u32,
    ipc_refs: u32,
    device_refs: u32,
    pad: u32,
}

/// svcQueryMemory: the mapping that holds addr, as (start, end, readable).
fn query_memory(addr: usize) -> Option<(usize, usize, bool)> {
    let mut info = MemoryInfo::default();
    let result: u64;
    unsafe {
        core::arch::asm!("svc #0x6", inout("x0") &mut info as *mut MemoryInfo as u64 => result,
                         inout("x1") 0u64 => _, in("x2") addr as u64, options(nostack));
    }
    if result as u32 != 0 || info.size == 0 {
        return None;
    }
    Some((info.addr as usize, (info.addr + info.size) as usize, info.kind != 0 && info.perm & 1 != 0))
}

/// Whether [addr, addr + len) is mapped and readable (one mapping).
fn readable(addr: usize, len: usize) -> bool {
    if addr < 0x10000 || addr >> 48 != 0 || len > 0x100000 {
        return false;
    }
    matches!(query_memory(addr), Some((_, end, true)) if addr + len <= end)
}

fn run_command(id: u64, verb: &str, args: &[&str]) {
    match verb {
        "press" | "stick" | "wait" => {
            let press = if verb == "wait" {
                Press { mask: 0, stick: None, tell: id, frames: args.first().and_then(|x| x.parse().ok()).unwrap_or(1) }
            } else if verb == "press" {
                Press { mask: u32::from_str_radix(args.first().unwrap_or(&"0").trim_start_matches("0x"), 16).unwrap_or(0), stick: None, tell: 0,
                        frames: args.get(1).and_then(|x| x.parse().ok()).unwrap_or(2) }
            } else {
                Press { mask: 0, tell: 0, stick: Some((args.first().and_then(|x| x.parse().ok()).unwrap_or(0.0), args.get(1).and_then(|x| x.parse().ok()).unwrap_or(0.0))),
                        frames: args.get(2).and_then(|x| x.parse().ok()).unwrap_or(2) }
            };
            if let Ok(mut pad) = PAD.lock() {
                pad.queue.push_back(press);
            }
        }
        "force" => {
            let port: usize = args.first().and_then(|x| x.parse().ok()).unwrap_or(0);
            let hash = args.get(1).and_then(|x| u64::from_str_radix(x.trim_start_matches("0x"), 16).ok());
            let costume: u8 = args.get(2).and_then(|x| x.parse().ok()).unwrap_or(0);
            let main = args.get(3).and_then(|x| u64::from_str_radix(x.trim_start_matches("0x"), 16).ok()).unwrap_or(0);
            if let (true, Some(hash), Ok(mut forced)) = ((1..=8).contains(&port), hash, FORCED.lock()) {
                forced[port - 1] = Some((hash, costume, main));
            }
            // optional 5th argument: a Mii fighter record, in hex (MII_LEN bytes)
            if let (true, Ok(mut miis)) = ((1..=8).contains(&port), MII.lock()) {
                let hex = args.get(4).unwrap_or(&"");
                let mut record = [0u8; MII_LEN];
                if hex.len() == 2 * MII_LEN {
                    for (i, byte) in record.iter_mut().enumerate() {
                        *byte = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).unwrap_or(0);
                    }
                }
                miis[port - 1] = record;
            }
        }
        "level" => {
            let port: usize = args.first().and_then(|x| x.parse().ok()).unwrap_or(0);
            let level: u8 = args.get(1).and_then(|x| x.parse().ok()).unwrap_or(0);
            if let (true, Ok(mut levels)) = ((1..=8).contains(&port), LEVEL.lock()) {
                levels[port - 1] = level;
            }
        }
        "stage" => STAGE.store(args.first().and_then(|x| x.parse().ok()).unwrap_or(NO_STAGE), Relaxed),
        "song" => music::set(args.first().and_then(|x| u64::from_str_radix(x.trim_start_matches("0x"), 16).ok()).unwrap_or(0)),
        "knockback" => {
            let port: usize = args.first().and_then(|x| x.parse().ok()).unwrap_or(0);
            let ratio: f32 = args.get(1).and_then(|x| x.parse().ok()).unwrap_or(0.0);
            if (1..=8).contains(&port) {
                KNOCKBACK[port - 1].store(ratio.to_bits(), Relaxed);
            }
        }
        "gift" => parity::set_gift(args.first().and_then(|x| x.parse().ok()).unwrap_or(0), args.get(1).and_then(|x| x.parse().ok()).unwrap_or(-1)),
        "team" | "owner" => {
            if let (Some(what), Some(team)) = (args.first().and_then(|x| x.parse::<i32>().ok()), args.get(1).and_then(|x| x.parse().ok())) {
                if verb == "team" { parity::set_team(what as usize, team) } else { parity::set_owner(what, team) }
            }
        }
        "summon" => summons::command(args),
        "spirit" | "tweak" | "start" | "stocks" | "params" => spirits::command(verb, args),
        "unforce" => {
            parity::clear();
            summons::clear();
            spirits::clear();
            if let Ok(mut forced) = FORCED.lock() {
                *forced = [None; 8];
            }
            if let Ok(mut miis) = MII.lock() {
                *miis = [[0; MII_LEN]; 8];
            }
            if let Ok(mut levels) = LEVEL.lock() {
                *levels = [0; 8];
            }
            STAGE.store(NO_STAGE, Relaxed);
            music::set(0);
            for state in FINALS.iter().chain(&METER_MOST).chain(&METER) {
                state.store(0, Relaxed);
            }
            for seen in &ITEMS_SEEN {
                seen.store(0, Relaxed);
            }
            for slot in &KNOCKBACK {
                slot.store(0, Relaxed);
            }
        }
        "peek" => {
            let addr = args.first().and_then(|a| parse_addr(a)).unwrap_or(0);
            let len: usize = args.get(1).and_then(|x| usize::from_str_radix(x.trim_start_matches("0x"), 16).ok()).unwrap_or(0x40);
            let hex = if readable(addr, len) {
                let bytes = unsafe { std::slice::from_raw_parts(addr as *const u8, len) };
                bytes.iter().map(|b| format!("{b:02x}")).collect::<String>()
            } else {
                String::new()
            };
            emit(format!("{{\"t\":\"peek\",\"id\":{id},\"addr\":\"{addr:#x}\",\"hex\":\"{hex}\"}}"));
        }
        "poke" => {
            let addr = args.first().and_then(|a| parse_addr(a)).unwrap_or(0);
            let hex = args.get(1).unwrap_or(&"");
            let bytes: Vec<u8> = (0..hex.len() / 2).filter_map(|i| u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).ok()).collect();
            if readable(addr, bytes.len()) {
                unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr(), addr as *mut u8, bytes.len()) };
            }
        }
        "redirect" => {
            // the next push of scene <from> goes to scene <to> instead
            if let (Some(from), Some(to), Ok(mut list)) = (args.first(), args.get(1), REDIRECTS.lock()) {
                list.push((from.to_string(), to.to_string()));
            }
        }
        "dumplen" => DUMP_LEN.store(args.first().and_then(|x| usize::from_str_radix(x.trim_start_matches("0x"), 16).ok()).unwrap_or(0x200), Relaxed),
        "scan" => {
            // scan <start|data|bss|heap> <len> <u32 value>: addresses (up to 400) whose u32 equals value
            let region = |r: &str| match r {
                "data" => Some(unsafe { skyline::hooks::getRegionAddress(skyline::hooks::Region::Data) } as usize),
                "bss" => Some(unsafe { skyline::hooks::getRegionAddress(skyline::hooks::Region::Bss) } as usize),
                _ => usize::from_str_radix(r.trim_start_matches("0x"), 16).ok(),
            };
            let start = args.first().and_then(|r| region(r)).unwrap_or(0) & !3;
            let len = args.get(1).and_then(|x| usize::from_str_radix(x.trim_start_matches("0x"), 16).ok()).unwrap_or(0);
            let value = args.get(2).and_then(|x| u32::from_str_radix(x.trim_start_matches("0x"), 16).ok()).unwrap_or(0);
            let mut hits = Vec::new();
            let mut at = start;
            while at < start + len && hits.len() < 400 {
                let Some((_, end, ok)) = query_memory(at) else { break };
                let stop = end.min(start + len);
                if ok {
                    let mut a = at;
                    while a < stop && hits.len() < 400 {
                        if unsafe { *(a as *const u32) } == value {
                            hits.push(format!("\"{a:#x}\""));
                        }
                        a += 4;
                    }
                }
                at = stop;
            }
            emit(format!("{{\"t\":\"scan\",\"id\":{id},\"start\":\"{start:#x}\",\"hits\":[{}]}}", hits.join(",")));
        }
        "minone" => MIN_ONE.store(args.first().map_or(1, |x| (*x != "0") as u64), Relaxed),
        "css" => {
            let css = CSS.load(Relaxed);
            emit(format!("{{\"t\":\"peek\",\"id\":{id},\"addr\":\"{css:#x}\",\"hex\":\"{}\"}}", hex_at(css as usize, 0x300)));
        }
        "npad" => MENU_NPAD.store(args.first().and_then(|x| x.parse().ok()).unwrap_or(u32::MAX), Relaxed),
        _ => log(format!("unknown command {verb}")),
    }
    emit(format!("{{\"t\":\"ack\",\"id\":{id}}}"));
}

static COMMANDS: Mutex<(String, u64)> = Mutex::new((String::new(), 0)); // session, last command run

/// Runs new commands from cmd.txt. Called on the game's main thread every few frames: threads made by a plugin crash on
/// Eden (December 21, 2026: std::thread::spawn calls an import Eden leaves empty).
fn poll_commands() {
    let Ok(text) = std::fs::read_to_string(CMD) else { return };
    let Ok(mut state) = COMMANDS.try_lock() else { return };
    for line in text.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 2 {
            continue;
        }
        if parts[0] == "session" {
            if parts[1] != state.0 {
                state.0 = parts[1].to_string();
                state.1 = 0;
                if let Ok(mut pad) = PAD.lock() {
                    pad.queue.clear();
                    pad.active = None;
                }
                log(format!("session {}", state.0));
            }
            continue;
        }
        let Ok(id) = parts[0].parse::<u64>() else { continue };
        if id <= state.1 {
            continue;
        }
        state.1 = id;
        run_command(id, parts[1], &parts[2..]);
    }
}

/// Appends waiting lines to out.jsonl.
fn flush() {
    let lines = match LINES.try_lock() {
        Ok(mut lines) if !lines.is_empty() => std::mem::take(&mut *lines),
        _ => return,
    };
    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(OUT) {
        let mut text = lines.join("\n");
        text.push('\n');
        let _ = file.write_all(text.as_bytes());
    }
}

// ---------- scene changes ----------

unsafe fn c_name(base: *const u8) -> String {
    if base.is_null() || !readable(base as usize, 72) {
        return String::new();
    }
    let mut out = Vec::new();
    for i in 0..64 {
        let b = *base.add(8 + i);
        if b == 0 {
            break;
        }
        out.push(b);
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[skyline::hook(offset = SCENE_CHANGE)]
unsafe fn on_scene_change(queue: u64, target: *const u8, leaving: *const u8, params: u64) -> u64 {
    CSS.store(0, Relaxed); // the next character select reports itself again

    let name = c_name(target);
    if let Ok(mut list) = REDIRECTS.try_lock() {
        if let Some(i) = list.iter().position(|(from, _)| *from == name) {
            let (_, to) = list.remove(i);
            if to.len() < 63 && !target.is_null() {
                let text = target as *mut u8;
                *(text as *mut u32) = to.len() as u32;
                std::ptr::copy_nonoverlapping(to.as_ptr(), text.add(8), to.len());
                *text.add(8 + to.len()) = 0;
                log(format!("redirected {name} to {to}"));
            }
        }
    }
    emit(format!("{{\"t\":\"scene\",\"n\":{},\"to\":{},\"from\":{}}}", FRAME.load(Relaxed), quote(&c_name(target)), quote(&c_name(leaving))));
    flush();
    call_original!(queue, target, leaving, params)
}

// ---------- menu presses ----------

#[repr(C)]
struct Controller {
    vtable: u64,
    current_buttons: u32,
    previous_buttons: u32,
    left_stick_x: f32,
    left_stick_y: f32,
    _rest_of_sticks_gyro_timespans: [u8; 112],
    just_down: u32,
    just_release: u32,
    _autorepeat: [u32; 3],
    style: u32,
    controller_id: u32,
    _colors: [u32; 4],
    _flags: [u8; 16],
    npad_number: u32,
    _tail: [u8; 8],
}
const _: () = assert!(std::mem::size_of::<Controller>() == 0xd0);

static PAD_TICKS: AtomicU64 = AtomicU64::new(0);
static PAD_CALLS: AtomicU64 = AtomicU64::new(0);
static SEEN_PADS: Mutex<Vec<(u32, u32, u32)>> = Mutex::new(Vec::new());

#[skyline::hook(offset = CONTROLLER_UPDATE)]
unsafe fn on_controller_update(ctrl: *mut Controller, a1: u64, a2: u64, a3: u64) -> u64 {
    let ret = call_original!(ctrl, a1, a2, a3);
    let calls = PAD_CALLS.fetch_add(1, Relaxed);
    if calls % 4 == 0 {
        poll_commands();
        flush();
    }
    if ctrl.is_null() {
        return ret;
    }
    let c = &mut *ctrl;
    let key = (c.style, c.npad_number, c.controller_id);
    if let Ok(mut seen) = SEEN_PADS.try_lock() {
        if seen.len() < 12 && !seen.contains(&key) {
            seen.push(key);
            emit(format!("{{\"t\":\"pad\",\"style\":{},\"npad\":{},\"id\":{}}}", key.0, key.1, key.2));
        }
    }
    let wanted = MENU_NPAD.load(Relaxed);
    if c.style == 0 || (wanted != u32::MAX && c.npad_number != wanted) {
        return ret;
    }
    if wanted == u32::MAX {
        MENU_NPAD.store(c.npad_number, Relaxed); // the first connected controller gets the presses
    }
    FRAME.fetch_add(1, Relaxed); // the chosen controller updates once a frame, menus and battles alike
    sample();
    let Ok(mut pad) = PAD.try_lock() else { return ret };
    // Counted in this controller's own updates: the frame hook doesn't run in menus.
    let frame = PAD_TICKS.fetch_add(1, Relaxed);
    {
        if pad.active.is_some() {
            if pad.left > 0 {
                pad.left -= 1;
            } else {
                if let Some(Press { tell: id @ 1.., .. }) = pad.active {
                    emit(format!("{{\"t\":\"waited\",\"id\":{id}}}"));
                }
                pad.active = None;
                pad.gap = 4; // let go, so the next press is a new press
            }
        } else if pad.gap > 0 {
            pad.gap -= 1;
        } else if let Some(next) = pad.queue.pop_front() {
            pad.active = Some(next);
            pad.left = next.frames.max(1);
            pad.start = frame;
        }
    }
    if let Some(press) = pad.active {
        c.current_buttons |= press.mask;
        if frame == pad.start {
            c.just_down |= press.mask & !c.previous_buttons;
        }
        if let Some((x, y)) = press.stick {
            c.left_stick_x = x;
            c.left_stick_y = y;
        }
    }
    ret
}

// ---------- forced fighters ----------

unsafe fn force_record(record: *mut u64, phase: &str) {
    if record.is_null() || !readable(record as usize, 0x28) {
        return;
    }
    let port = (*record as u8) as usize;
    if !(1..=8).contains(&port) {
        return;
    }
    let Ok(forced) = FORCED.try_lock() else { return };
    let words: Vec<String> = (0..5).map(|i| format!("{:#x}", *record.add(i))).collect();
    let raw = hex_at(record as usize, 0x80);
    let costume_at = (record as *mut u8).add(0x20);
    if let Some((hash, costume, main)) = forced[port - 1] {
        // A full key (with the game's upper bits) is written as is; a bare hash40 keeps the record's upper bits.
        let key = |hash: u64, old: u64| if hash & KEY_MASK != 0 { hash } else { hash | (old & KEY_MASK) };
        *record.add(3) = key(hash, *record.add(3));
        if main != 0 {
            *record.add(2) = key(main, *record.add(2));
        }
        *costume_at = costume;
        if let Ok(levels) = LEVEL.try_lock() {
            if levels[port - 1] != 0 {
                *costume_at.add(1) = levels[port - 1];
            }
        }
        // A Mii fighter also needs which saved Mii fighter it is, or the battle never finishes loading.
        if let Ok(miis) = MII.try_lock() {
            if miis[port - 1].iter().any(|b| *b != 0) && readable(record as usize, 0x38 + MII_LEN) {
                std::ptr::copy_nonoverlapping(miis[port - 1].as_ptr(), (record as *mut u8).add(0x38), MII_LEN);
            }
        }
    }
    emit(format!("{{\"t\":\"force\",\"phase\":\"{phase}\",\"addr\":\"{:#x}\",\"port\":{port},\"before\":[{}],\"costume\":{},\"raw\":\"{raw}\"}}",
                 record as usize, words.iter().map(|w| quote(w)).collect::<Vec<_>>().join(","), *costume_at));
}

#[skyline::hook(offset = SET_RANDOM_FIGHTER)]
unsafe fn on_set_random(record: *mut u64, a1: u64, a2: u64, a3: u64) -> u64 {
    force_record(record, "pre");
    let ret = call_original!(record, a1, a2, a3);
    force_record(record, "post");
    ret
}

#[skyline::hook(offset = COPY_FIGHTER_RECORD, inline)]
unsafe fn on_copy_record(ctx: &mut InlineCtx) {
    force_record(ctx.registers[0].x() as *mut u64, "copy");
}

// ---------- the stage ----------

#[skyline::hook(offset = STAGE_PRELOAD)]
unsafe fn on_stage_preload(manager: u64, info: *mut u16) {
    set_stage(info, "preload");
    call_original!(manager, info)
}

#[skyline::hook(offset = STAGE_INFO, inline)]
unsafe fn on_stage_info(ctx: &mut InlineCtx) {
    set_stage(ctx.registers[1].x() as *mut u16, "info");
}

#[skyline::hook(offset = STAGE_INIT, inline)]
unsafe fn on_stage_init(ctx: &mut InlineCtx) {
    parity::report();
    summons::report();
    spirits::begin();
    parity::begin();
    let (had, asked) = (ctx.registers[1].w(), STAGE.load(Relaxed));
    if asked != NO_STAGE {
        ctx.registers[1].set_w(asked);
    }
    emit(format!("{{\"t\":\"stage\",\"at\":\"init\",\"had\":{had},\"set\":{}}}", ctx.registers[1].w()));
}

unsafe fn set_stage(info: *mut u16, at: &str) {
    if !readable(info as usize, 0x40) {
        return;
    }
    let (had, asked) = (*info, STAGE.load(Relaxed));
    let raw = hex_at(info as usize, 0x40);
    if asked != NO_STAGE && had != RESULTS_STAGE {
        *info = asked as u16;
    }
    if had != RESULTS_STAGE {
        music::in_stage_info(info);
    }
    emit(format!("{{\"t\":\"stage\",\"at\":\"{at}\",\"had\":{had},\"set\":{},\"raw\":\"{raw}\"}}", *info));
}

// ---------- Pokémon Trainer ----------

/// The Trainer only changes when a Pokémon is knocked out (its down special is stopped below), and the next one in
/// turn would come out. The one before the next is the one that was out, so each Pokémon stays itself.
#[skyline::hook(offset = NEXT_POKEMON, inline)]
unsafe fn on_next_pokemon(ctx: &mut InlineCtx) {
    let next = ctx.registers[8].x();
    if next < 3 {
        ctx.registers[8].set_x((next + 2) % 3);
    }
    log(format!("next pokemon {next} -> {}", ctx.registers[8].x()));
}

// ---------- who hit whom ----------

/// The entry of the fighter behind a battle object: itself, or whoever owns the projectile or used the item. -1 for nobody.
unsafe fn entry_behind(object: u32) -> i32 {
    let mut id = object;
    for _ in 0..4 {
        if id == 0x50000000 { // no object. 0 is a real one: the first fighter
            return -1;
        }
        let boma = app::sv_battle_object::module_accessor(id);
        if boma.is_null() {
            return -1;
        }
        if app::sv_battle_object::category(id) == *smash::lib::lua_const::BATTLE_OBJECT_CATEGORY_FIGHTER {
            return WorkModule::get_int(boma, *smash::lib::lua_const::FIGHTER_INSTANCE_WORK_ID_INT_ENTRY_ID);
        }
        let owner = TeamModule::team_owner_id(boma) as u32;
        if owner == id {
            return -1;
        }
        id = owner;
    }
    -1
}

#[skyline::hook(offset = HIT_LANDED)]
unsafe fn on_hit(manager: u64, attacker: u32, receiver: u32, kind: u64, a4: u64, a5: u64) -> u64 {
    if app::sv_battle_object::category(receiver) == *smash::lib::lua_const::BATTLE_OBJECT_CATEGORY_FIGHTER {
        let victim = entry_behind(receiver);
        let by = entry_behind(attacker);
        let item = app::sv_battle_object::category(attacker) == *smash::lib::lua_const::BATTLE_OBJECT_CATEGORY_ITEM;
        if (0..8).contains(&victim) {
            if let Ok(mut hits) = HITS.try_lock() {
                hits[victim as usize] = (by, item, FRAME.load(Relaxed));
            }
            if item {
                summons::note_hit(app::utility::get_kind(&mut *app::sv_battle_object::module_accessor(attacker)), by, victim);
            }
        }
    }
    call_original!(manager, attacker, receiver, kind, a4, a5)
}

// ---------- battle setup, dumped for discovery ----------

fn hex_at(addr: usize, len: usize) -> String {
    if !readable(addr, len) {
        return String::new();
    }
    unsafe { std::slice::from_raw_parts(addr as *const u8, len) }.iter().map(|b| format!("{b:02x}")).collect()
}

#[skyline::hook(offset = LOAD_MELEE_SCENE)]
unsafe fn on_load_melee_scene(setup: u64) {
    let len = DUMP_LEN.load(Relaxed);
    emit(format!("{{\"t\":\"melee\",\"n\":{},\"setup\":\"{setup:#x}\",\"hex\":\"{}\"}}", FRAME.load(Relaxed), hex_at(setup as usize, len)));
    call_original!(setup)
}

// ---------- live stats, once a frame ----------

static LAST: Mutex<String> = Mutex::new(String::new());

unsafe fn manager() -> *mut app::FighterManager {
    let slot = MANAGER.load(Relaxed);
    if slot == 0 {
        return std::ptr::null_mut();
    }
    *(slot as *mut *mut app::FighterManager)
}

unsafe fn item_manager() -> *mut app::ItemManager {
    let slot = ITEM_MANAGER.load(Relaxed);
    if slot == 0 {
        return std::ptr::null_mut();
    }
    *(slot as *mut *mut app::ItemManager)
}

/// Reports each item kind the first time one is out, so the runner can tell that only listed items appeared. Fighters' own
/// items (bombs, turnips, ...) count too.
unsafe fn note_items() {
    let mgr = item_manager();
    if mgr.is_null() {
        return;
    }
    for i in 0..ItemManager::get_num_of_active_item_all(mgr) {
        let item = ItemManager::get_active_item(mgr, i) as *mut app::Item;
        if item.is_null() {
            continue;
        }
        let boma = app::sv_battle_object::module_accessor(Item::get_battle_object_id(item) as u32);
        if boma.is_null() {
            continue;
        }
        let kind = app::utility::get_kind(&mut *boma);
        if (0..512).contains(&kind) && ITEMS_SEEN[kind as usize / 64].fetch_or(1 << (kind % 64), Relaxed) >> (kind % 64) & 1 == 0 {
            emit(format!("{{\"t\":\"item\",\"kind\":{kind},\"n\":{}}}", FRAME.load(Relaxed)));
        }
    }
}

/// What each entry's Final Smash meter did, bits: it began to fill, a Final Smash is ready, one is going on. And the meter's highest.
static FINALS: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];
static METER_MOST: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];
static METER: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];

/// Reports when a fighter's Final Smash meter begins to fill, when a Final Smash is ready and when one starts.
unsafe fn note_final(entry: usize, boma: *mut app::BattleObjectModuleAccessor) {
    use smash::lib::lua_const::*;
    if entry >= 8 {
        return;
    }
    let meter = WorkModule::get_float(boma, *FIGHTER_INSTANCE_WORK_ID_FLOAT_CHARGE_FINAL_GAUGE);
    METER[entry].store(meter.to_bits(), Relaxed);
    let most = meter.max(f32::from_bits(METER_MOST[entry].load(Relaxed)));
    METER_MOST[entry].store(most.to_bits(), Relaxed);
    let was = FINALS[entry].load(Relaxed);
    let ready = WorkModule::is_flag(boma, *FIGHTER_INSTANCE_WORK_ID_FLAG_FINAL) as u32;
    let going = WorkModule::is_flag(boma, *FIGHTER_INSTANCE_WORK_ID_FLAG_FINAL_STATUS) as u32;
    let now = (was & 1) | (meter > 0.0) as u32 | ready << 1 | going << 2;
    if now == was {
        return;
    }
    FINALS[entry].store(now, Relaxed);
    for (bit, what) in [(1, "fills"), (2, "ready"), (4, "used")] {
        if now & bit != 0 && was & bit == 0 {
            emit(format!("{{\"t\":\"final\",\"e\":{entry},\"n\":{},\"what\":\"{what}\",\"meter\":{most:.2}}}", FRAME.load(Relaxed)));
        }
    }
    if going != 0 && was & 4 == 0 {
        METER_MOST[entry].store(0, Relaxed);
    }
}

unsafe fn sample() {
    let mgr = manager();
    if mgr.is_null() {
        return;
    }
    let count = FighterManager::entry_count(mgr);
    if count <= 0 || count > 8 {
        return;
    }
    let result = FighterManager::is_result_mode(mgr);
    if result {
        let mut last = LAST.lock().unwrap();
        if !last.starts_with("result") {
            *last = String::from("result");
            emit(format!("{{\"t\":\"result\",\"n\":{}}}", FRAME.load(Relaxed)));
        }
        return;
    }
    let go = FighterManager::is_ready_go(mgr);
    let (mut players, mut loaded) = (Vec::new(), 0);
    for entry in 0..count {
        let info = FighterManager::get_fighter_information(mgr, app::FighterEntryID(entry)) as *mut app::FighterInformation;
        if info.is_null() || !readable(info as usize, 8) {
            continue;
        }
        let stocks = FighterInformation::stock_count(info) as i64;
        let color = FighterInformation::fighter_color(info) as i64;
        let cpu = FighterInformation::is_operation_cpu(info);
        let id = app::Fighter::get_id_from_entry_id(entry);
        let mut own = std::ptr::null_mut();
        let (mut kind, mut damage, mut team) = (-1, -1.0f32, -1i64);
        if id != 0x50000000 {
            let boma = app::sv_battle_object::module_accessor(id);
            own = boma;
            if !boma.is_null() {
                kind = app::utility::get_kind(&mut *boma);
                team = TeamModule::team_no(boma) as i64;
                TRAINER[entry as usize].store((0x24..=0x26).contains(&kind), Relaxed);
                if SWAPPERS.contains(&kind) && StatusModule::status_kind(boma) == *smash::lib::lua_const::FIGHTER_STATUS_KIND_SPECIAL_LW {
                    use smash::lib::lua_const::*;
                    let air = StatusModule::situation_kind(boma) == *SITUATION_KIND_AIR;
                    StatusModule::change_status_request(boma, if air { *FIGHTER_STATUS_KIND_FALL } else { *FIGHTER_STATUS_KIND_WAIT }, false);
                    if !SWAP_LOGGED.swap(true, Relaxed) {
                        log(format!("stopped a swap by kind {kind}"));
                    }
                }
                let ratio = f32::from_bits(KNOCKBACK[entry as usize].load(Relaxed));
                if ratio > 0.0 {
                    DamageModule::set_reaction_mul_4th(boma, ratio);
                }
                loaded += 1;
                spirits::start_percent(entry as usize, stocks, boma, go);
                if kind != NANA {
                    note_final(entry as usize, boma);
                    damage = DamageModule::damage(boma, 0);
                }
            }
        }
        // The Trainer has a count for each Pokémon; everyone else has one.
        let slots = if TRAINER[entry as usize].load(Relaxed) { 3 } else { 1 };
        let dead: i64 = (0..slots).map(|i| FighterInformation::dead_count(info, i) as i64).sum();
        let sds: i64 = (0..slots).map(|i| FighterInformation::suicide_count(info, i) as i64).sum();
        let beat: i64 = (0..slots).map(|i| FighterInformation::total_beat_count(info, i) as i64).sum();
        // Who hit it last, while that hit is fresh enough to be what the damage came from: entry, item (0 or 1), or -1.
        let (by, item, at) = HITS.try_lock().map(|h| h[entry as usize]).unwrap_or((-1, false, 0));
        let fresh = at != 0 && FRAME.load(Relaxed) <= at + HIT_FRAMES;
        let (by, item) = if fresh { (by, item as u8) } else { (-1, 0) };
        players.push(format!("[{entry},{kind},{color},{stocks},{damage:.1},{dead},{sds},{beat},{},{team},{by},{item},{}]", cpu as u8, parity::row(entry as usize, own)));
    }
    if loaded == count {
        spirits::report(mgr as usize, count);
    }
    note_items();
    // Every meter once a second, for what a trait does to it.
    if go && FRAME.load(Relaxed) % 60 == 0 && FINALS.iter().any(|state| state.load(Relaxed) & 1 != 0) {
        let all: Vec<String> = METER.iter().take(count as usize).map(|m| format!("{:.2}", f32::from_bits(m.load(Relaxed)))).collect();
        emit(format!("{{\"t\":\"meters\",\"n\":{},\"m\":[{}]}}", FRAME.load(Relaxed), all.join(",")));
    }
    let stage = app::stage::get_stage_id();
    let body = format!("\"p\":[{}],\"stage\":{},\"go\":{}", players.join(","), stage, go);
    let mut last = LAST.lock().unwrap();
    let frame = FRAME.load(Relaxed);
    if *last != body || frame >= LAST_SENT.load(Relaxed) + 60 {
        // On every change, and once a second regardless so the runner can tell a quiet battle from a stalled game.
        emit(format!("{{\"t\":\"f\",\"n\":{frame},{body}}}"));
        *last = body;
        LAST_SENT.store(frame, Relaxed);
    }
}

static CSS: AtomicU64 = AtomicU64::new(0);
static LAST_SENT: AtomicU64 = AtomicU64::new(0);
static SWAP_LOGGED: AtomicBool = AtomicBool::new(false);
static MIN_ONE: AtomicU64 = AtomicU64::new(0);

#[skyline::hook(offset = CSS_READY_CHECK, inline)]
unsafe fn on_css_ready_check(ctx: &mut InlineCtx) {
    let css = ctx.registers[24].x();
    if CSS.swap(css, Relaxed) != css {
        emit(format!("{{\"t\":\"css\",\"addr\":\"{css:#x}\",\"need\":{}}}", ctx.registers[11].w()));
    }
    if MIN_ONE.load(Relaxed) != 0 && readable(css as usize + 0x16c, 4) && *((css + 0x16c) as *const u32) == 0 {
        ctx.registers[11].set_w(1);
    }
}

#[skyline::main(name = "fantasy_smash")]
pub fn main() {
    let _ = std::fs::create_dir_all(DIR);
    let _ = std::fs::write(OUT, "");
    let version = game_version();
    let mut slot = 0usize;
    unsafe {
        skyline::nn::ro::LookupSymbol(&mut slot, "_ZN3lib9SingletonIN3app14FighterManagerEE9instance_E\0".as_ptr());
    }
    MANAGER.store(slot, Relaxed);
    let mut items = 0usize;
    unsafe {
        skyline::nn::ro::LookupSymbol(&mut items, "_ZN3lib9SingletonIN3app11ItemManagerEE9instance_E\0".as_ptr());
    }
    ITEM_MANAGER.store(items, Relaxed);
    let ok = version == GAME_VERSION;
    OFFSETS_OK.store(ok, Relaxed);
    emit(format!("{{\"t\":\"boot\",\"version\":{},\"text\":\"{:#x}\",\"manager\":\"{slot:#x}\",\"hooks\":{ok}}}", quote(&version), text_base()));
    if ok {
        skyline::install_hooks!(on_scene_change, on_controller_update, on_set_random, on_copy_record, on_css_ready_check, on_load_melee_scene,
                                on_stage_preload, on_stage_info, on_stage_init, on_next_pokemon, on_hit);
        music::install();
        parity::install();
        summons::install();
        spirits::install();
        throws::install();
    } else {
        log(format!("game {version} is not {GAME_VERSION}: no hooks"));
    }
    flush();
}
