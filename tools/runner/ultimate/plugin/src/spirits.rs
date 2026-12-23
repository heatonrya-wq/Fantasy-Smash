//! Spirits on fighters in a normal battle, and the percent a fighter starts each stock with.
//!
//! The runner says what each port has: `spirit <port> <attack> <defense> <type> <kind> ..`, the primary's
//! effect first, then up to five supports' (0 for none; the numbers are the game's own, spirits.json). The spirit's level
//! is already in its attack and defense. `tweak <port> <n> <value>` sets one of the game's six powers (-10000 to 10000; 2 is
//! attack and 5 defense), `start <port> <percent>` the percent to start each stock with, and `stocks <port> <n>` is for a
//! fighter that begins with fewer stocks than the rules give.
//!
//! How the game does it (13.0.5, read from its code on December 22, 2026). As a battle loads, the menus' choices are copied
//! into one block for each player (PLAYERS). The byte SPIRITS_ON then says whether anybody has a spirit at all, and the
//! fighters are given what their block says. This writes the blocks and that byte just before the game reads them, so
//! nothing has to be owned in the save. The game's own code does everything after that.
//! A block has room for three supports. The fighter itself has 59 places for effects, of which the game fills the first four
//! from its block, so the fourth and fifth support go straight into the next two as it does that.
//!
//! Reports `{"t":"spirits","fighters":[[entry,attack,defense,type,amiibo,[kinds]],..]}` with what the fighters really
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
/// In a player's block. +0x1ba to +0x1c4 (on, level, attack, defense) are an amiibo's: they also change how the CPU plays.
const STOCK_COUNT: usize = 0x18; // one byte: the costume is the next
const POWERS: usize = 0x210; // six floats
const ATTACK: usize = 2;
const DEFENSE: usize = 5;
const TYPE: usize = 0x228;
const EFFECTS: [usize; 4] = [0x22e, 0x232, 0x234, 0x236];
/// In the fighter's own information, at +0xf8 of its entry, which is at +0x20 + 8 x entry of what the fighter manager points at.
const OWN_TYPE: usize = 0x3ad;
const OWN_EFFECTS: usize = 0x3e0; // 59 of 0x18 bytes, the kind first
const OWN_AMIIBO: usize = 0x998;
const OWN_POWERS: usize = 0x3fc0;
const KINDS: i32 = 0x11d;
/// Inline, where a fighter's places are filled from its block, before the game lists which effects it has. x8 points at
/// where the entry keeps its own information, and x9 at the player's block less BLOCK.
const FILL: usize = 0x25d15c8;
const BLOCK: usize = 0x5b0;
const PLACE: usize = 0x18; // a place: u16 the kind, +8 the hash of its name, +0x10 a u32 that is 0
const NAMES: usize = 0x4547dc0; // each kind's hash
const MOST: usize = 6; // the primary's effect and five supports'

#[derive(Clone, Copy)]
struct Spirit {
    on: bool,
    attr: u8,
    effects: [i16; MOST],
    powers: [f32; 6],
}

const NO_SPIRIT: Spirit = Spirit { on: false, attr: 0, effects: [0; MOST], powers: [0.0; 6] };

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
        if let Some(power) = spirit.powers.get_mut(number(1) as usize) {
            *power = number(2).clamp(-10000.0, 10000.0);
        }
        return;
    }
    spirit.powers[ATTACK] = number(1).clamp(0.0, 10000.0);
    spirit.powers[DEFENSE] = number(2).clamp(0.0, 10000.0);
    spirit.attr = number(3).clamp(0.0, 3.0) as u8;
    for (i, effect) in spirit.effects.iter_mut().enumerate() {
        let kind = number(4 + i) as i32;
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
        let (count, wanted) = ((base + PLAYERS + i * PLAYER_SIZE + STOCK_COUNT) as *mut u8, stocks.load(Relaxed) as u8);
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
        *((player + TYPE) as *mut u8) = spirit.attr;
        for (at, kind) in EFFECTS.iter().zip(spirit.effects) {
            *((player + at) as *mut i16) = kind;
        }
        for (n, value) in spirit.powers.iter().enumerate() {
            *((player + POWERS + n * 4) as *mut f32) = *value;
        }
    }
    *((base + SPIRITS_ON) as *mut u8) = any as u8;
    emit(format!("{{\"t\":\"spirits set\",\"at\":\"{at}\",\"any\":{any}}}"));
}

#[skyline::hook(offset = FILL, inline)]
unsafe fn on_fill(ctx: &mut InlineCtx) {
    let (own, block) = (*(ctx.registers[8].x() as *const usize), ctx.registers[9].x() as usize + BLOCK);
    let base = text_base();
    let Some(past) = block.checked_sub(base + PLAYERS) else { return };
    if own == 0 || past % PLAYER_SIZE != 0 || past / PLAYER_SIZE >= 8 {
        return;
    }
    let Ok(spirits) = SPIRITS.lock() else { return };
    for (n, kind) in spirits[past / PLAYER_SIZE].effects.iter().enumerate().skip(EFFECTS.len()) {
        let place = own + OWN_EFFECTS + n * PLACE;
        if *kind == 0 && *(place as *const u16) == 0 {
            continue;
        }
        *(place as *mut u16) = *kind as u16;
        *((place + 8) as *mut u64) = *((base + NAMES + *kind as usize * 8) as *const u64);
        *((place + 0x10) as *mut u32) = 0;
    }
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
        if own == 0 || !readable(own, OWN_POWERS + 0x18) {
            continue;
        }
        let kinds: Vec<String> = (0..59).map(|n| *((own + OWN_EFFECTS + n * PLACE) as *const u16)).filter(|k| *k != 0).map(|k| k.to_string()).collect();
        out.push(format!("[{entry},{:.0},{:.0},{},{},[{}]]", *((own + OWN_POWERS + ATTACK * 4) as *const f32),
                         *((own + OWN_POWERS + DEFENSE * 4) as *const f32), *((own + OWN_TYPE) as *const u8), *((own + OWN_AMIIBO) as *const u8), kinds.join(",")));
    }
    emit(format!("{{\"t\":\"spirits\",\"fighters\":[{}]}}", out.join(",")));
}

/// What the victory screen no longer gets, as bits: 1 the places past the game's own four, 2 every place, 4 the byte that says
/// anybody has a spirit, 8 the blocks. The runner can choose with `ending <bits>`.
pub static ENDING: AtomicU32 = AtomicU32::new(0);

/// Takes the spirits away again once the battle is over: the victory screen makes the winners anew, and the game crashed there
/// after a battle with five effects on a fighter (December 23, 2026).
pub unsafe fn over(manager: usize, count: i32) {
    let bits = ENDING.load(Relaxed);
    if bits == 0 || !WROTE.load(Relaxed) {
        return;
    }
    let (base, mut cleared) = (text_base(), 0);
    let entries = *(manager as *const usize);
    if bits & 3 != 0 && readable(entries, 0x60) {
        for entry in 0..count as usize {
            let object = *((entries + 0x20 + entry * 8) as *const usize);
            if object == 0 || !readable(object + 0xf8, 8) {
                continue;
            }
            let own = *((object + 0xf8) as *const usize);
            if own == 0 || !readable(own, OWN_POWERS + 0x18) {
                continue;
            }
            for n in (if bits & 2 != 0 { 0 } else { EFFECTS.len() })..59 {
                let place = own + OWN_EFFECTS + n * PLACE;
                if *(place as *const u16) != 0 {
                    *(place as *mut u16) = 0;
                    *((place + 8) as *mut u64) = *((base + NAMES) as *const u64);
                    cleared += 1;
                }
            }
        }
    }
    if bits & 4 != 0 {
        *((base + SPIRITS_ON) as *mut u8) = 0;
    }
    if bits & 8 != 0 {
        for i in 0..8 {
            let player = base + PLAYERS + i * PLAYER_SIZE;
            *((player + TYPE) as *mut u8) = 0;
            for at in EFFECTS {
                *((player + at) as *mut i16) = 0;
            }
            for n in 0..6 {
                *((player + POWERS + n * 4) as *mut f32) = 0.0;
            }
        }
    }
    emit(format!("{{\"t\":\"spirits over\",\"bits\":{bits},\"cleared\":{cleared}}}"));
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
    skyline::install_hooks!(on_preload, on_create, on_create_one, on_fill);
}
