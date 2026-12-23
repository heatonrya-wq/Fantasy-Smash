//! Spirits on fighters in a normal battle, and the percent a fighter starts each stock with.
//!
//! The runner says what each port has: `spirit <port> <level> <attack> <defense> <type> <kind> <kind> <kind> <kind>`, the
//! primary's effect first, then up to three supports' (0 for none; the numbers are the game's own, spirits.json), `tweak
//! <port> <n> <value>` for the game's six stat changes (-10000 to 10000) `start <port> <percent>` and
//! `stocks <port> <n>` for a fighter that begins with fewer stocks than the rules give.
//!
//! How the game does it (13.0.5, read from its code on December 22, 2026). As a battle loads, the menus' choices are copied
//! into one block for each player (PLAYERS). The byte SPIRITS_ON then says whether anybody has a spirit at all, and the
//! fighters are given what their block says. This writes the blocks and that byte just before the game reads them, so
//! nothing has to be owned in the save. The game's own code does everything after that.
//!
//! Reports `{"t":"spirits","fighters":[[entry,level,attack,defense,type,on,[kinds]],..]}` with what the fighters really
//! hold, once, at the battle's first frame.

use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, Ordering::Relaxed};
use std::sync::Mutex;

use skyline::hooks::InlineCtx;
use smash::app::{self, lua_bind::*};
use smash::lib::lua_const::*;

use crate::{emit, readable, text_base};

/// Inline, at the start of what loads a battle's files, and of the two functions that create its fighters. Each reads the blocks.
const PRELOAD: usize = 0x14d91a0;
const CREATE: usize = 0x14e58f0;
const CREATE_ONE: usize = 0x156f9c0;
const SPIRITS_ON: usize = 0x52c51d8;
const PLAYERS: usize = 0x52c5730;
const PLAYER_SIZE: usize = 0x260;
/// In a player's block.
const STOCK_COUNT: usize = 0x18;
const HAS: usize = 0x1ba;
const LEVEL: usize = 0x1bd;
const ATTACK: usize = 0x1c2;
const DEFENSE: usize = 0x1c4;
const TWEAKS: usize = 0x210; // six floats
const TYPE: usize = 0x228;
const EFFECTS: [usize; 4] = [0x22e, 0x232, 0x234, 0x236];
/// In the fighter's own information, at +0xf8 of its entry, which is at +0x20 + 8 x entry of what the fighter manager points at.
const OWN_TYPE: usize = 0x3ad;
const OWN_EFFECTS: usize = 0x3e0; // 59 of 0x18 bytes, the kind first
const OWN_ATTACK: usize = 0x990;
const OWN_DEFENSE: usize = 0x994;
const OWN_ON: usize = 0x998;
const OWN_LEVEL: usize = 0x99c;
const KINDS: i32 = 0x11d;

#[derive(Clone, Copy)]
struct Spirit {
    on: bool,
    level: u8,
    attack: i16,
    defense: i16,
    attr: u8,
    effects: [i16; 4],
    tweaks: [f32; 6],
}

const NO_SPIRIT: Spirit = Spirit { on: false, level: 1, attack: 0, defense: 0, attr: 0, effects: [0; 4], tweaks: [0.0; 6] };

static SPIRITS: Mutex<[Spirit; 8]> = Mutex::new([NO_SPIRIT; 8]);
/// Whether spirits were written since the game started: they stay in the blocks until something overwrites them.
static WROTE: AtomicBool = AtomicBool::new(false);
/// The stocks a port begins with, 0 for what the rules give.
static FEWER: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];
static START: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];
/// The stocks each entry had when its starting percent was last looked at, and whether it is still to be given.
static STOCKS: [AtomicI64; 8] = [const { AtomicI64::new(-1) }; 8];
static DUE: [AtomicBool; 8] = [const { AtomicBool::new(false) }; 8];
static REPORTED: AtomicBool = AtomicBool::new(true);

pub fn clear() {
    if let Ok(mut spirits) = SPIRITS.lock() {
        *spirits = [NO_SPIRIT; 8];
    }
    for start in &START {
        start.store(0, Relaxed);
    }
    for stocks in &FEWER {
        stocks.store(0, Relaxed);
    }
}

pub fn command(verb: &str, args: &[&str]) {
    let number = |i: usize| args.get(i).and_then(|x| x.parse::<f32>().ok()).unwrap_or(0.0);
    let port = number(0) as usize;
    if !(1..=8).contains(&port) {
        return;
    }
    if verb == "start" {
        START[port - 1].store(number(1).clamp(0.0, 999.0).to_bits(), Relaxed);
        return;
    }
    if verb == "stocks" {
        FEWER[port - 1].store(number(1).clamp(0.0, 99.0) as u32, Relaxed);
        return;
    }
    let Ok(mut spirits) = SPIRITS.lock() else { return };
    let spirit = &mut spirits[port - 1];
    spirit.on = true;
    if verb == "tweak" {
        if let Some(tweak) = spirit.tweaks.get_mut(number(1) as usize) {
            *tweak = number(2).clamp(-10000.0, 10000.0);
        }
        return;
    }
    spirit.level = number(1).clamp(1.0, 99.0) as u8;
    spirit.attack = number(2).clamp(0.0, 10000.0) as i16;
    spirit.defense = number(3).clamp(0.0, 10000.0) as i16;
    spirit.attr = number(4).clamp(0.0, 3.0) as u8;
    for (i, effect) in spirit.effects.iter_mut().enumerate() {
        let kind = number(5 + i) as i32;
        *effect = if (0..KINDS).contains(&kind) { kind as i16 } else { 0 };
    }
}

/// A battle is loading.
pub fn begin() {
    for i in 0..8 {
        STOCKS[i].store(-1, Relaxed);
        DUE[i].store(false, Relaxed);
    }
    REPORTED.store(false, Relaxed);
}

#[skyline::hook(offset = PRELOAD, inline)]
unsafe fn on_preload(_ctx: &mut InlineCtx) {
    apply("preload");
}

#[skyline::hook(offset = CREATE, inline)]
unsafe fn on_create(_ctx: &mut InlineCtx) {
    apply("create");
}

#[skyline::hook(offset = CREATE_ONE, inline)]
unsafe fn on_create_one(_ctx: &mut InlineCtx) {
    apply("create one");
}

unsafe fn apply(at: &str) {
    let Ok(spirits) = SPIRITS.lock() else { return };
    let base = text_base();
    for (i, stocks) in FEWER.iter().enumerate() {
        let (count, wanted) = ((base + PLAYERS + i * PLAYER_SIZE + STOCK_COUNT) as *mut u32, stocks.load(Relaxed));
        if wanted > 0 && *count > wanted {
            *count = wanted;
        }
    }
    let any = spirits.iter().any(|s| s.on);
    if !any && !WROTE.swap(false, Relaxed) {
        return;
    }
    if any {
        WROTE.store(true, Relaxed);
    }
    for (i, spirit) in spirits.iter().enumerate() {
        let player = base + PLAYERS + i * PLAYER_SIZE;
        *((player + HAS) as *mut u8) = spirit.on as u8;
        *((player + LEVEL) as *mut u8) = spirit.level;
        *((player + ATTACK) as *mut i16) = spirit.attack;
        *((player + DEFENSE) as *mut i16) = spirit.defense;
        *((player + TYPE) as *mut u8) = spirit.attr;
        for (at, kind) in EFFECTS.iter().zip(spirit.effects) {
            *((player + at) as *mut i16) = kind;
        }
        for (n, value) in spirit.tweaks.iter().enumerate() {
            *((player + TWEAKS + n * 4) as *mut f32) = *value;
        }
    }
    *((base + SPIRITS_ON) as *mut u8) = any as u8;
    emit(format!("{{\"t\":\"spirits set\",\"at\":\"{at}\",\"any\":{any}}}"));
}

/// Reads back what every fighter holds. Call once a battle frame, with the fighter manager.
pub unsafe fn report(manager: usize, count: i32) {
    if REPORTED.swap(true, Relaxed) {
        return;
    }
    let mut out = Vec::new();
    let entries = *(manager as *const usize); // the manager only points at the entries
    if !readable(entries, 0x60) {
        return;
    }
    for entry in 0..count as usize {
        let at = entries + 0x20 + entry * 8;
        if !readable(at, 8) {
            continue;
        }
        let object = *(at as *const usize);
        if object == 0 || !readable(object + 0xf8, 8) {
            continue;
        }
        let own = *((object + 0xf8) as *const usize);
        if own == 0 || !readable(own, 0xa00) {
            continue;
        }
        let kinds: Vec<String> = (0..59).map(|n| *((own + OWN_EFFECTS + n * 0x18) as *const u16)).filter(|k| *k != 0).map(|k| k.to_string()).collect();
        out.push(format!("[{entry},{},{:.0},{:.0},{},{},[{}]]", *((own + OWN_LEVEL) as *const i32), *((own + OWN_ATTACK) as *const f32),
                         *((own + OWN_DEFENSE) as *const f32), *((own + OWN_TYPE) as *const u8), *((own + OWN_ON) as *const u8), kinds.join(",")));
    }
    emit(format!("{{\"t\":\"spirits\",\"fighters\":[{}]}}", out.join(",")));
}

/// Gives the entry its starting percent at the start and each time it comes back with no damage.
pub unsafe fn start_percent(entry: usize, stocks: i64, boma: *mut app::BattleObjectModuleAccessor) {
    let start = f32::from_bits(START[entry].load(Relaxed));
    if start <= 0.0 || boma.is_null() {
        return;
    }
    if STOCKS[entry].swap(stocks, Relaxed) != stocks {
        DUE[entry].store(true, Relaxed);
    }
    let status = StatusModule::status_kind(boma);
    if !DUE[entry].load(Relaxed) || stocks <= 0 || status == *FIGHTER_STATUS_KIND_DEAD || status == *FIGHTER_STATUS_KIND_STANDBY {
        return;
    }
    if DamageModule::damage(boma, 0) < 0.05 {
        DamageModule::add_damage(boma, start, 0);
    }
    DUE[entry].store(false, Relaxed);
}

pub fn install() {
    skyline::install_hooks!(on_preload, on_create, on_create_one);
}
