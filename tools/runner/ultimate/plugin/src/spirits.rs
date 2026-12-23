//! Spirits on fighters in a normal battle, and the percent a fighter starts each stock with.
//!
//! The runner says what each port has: `spirit <port> <attack> <defense> <type> <kind> ..`, the primary's
//! effect first, then up to 58 supports' (the numbers are the game's own, spirits.json). The spirit's level
//! is already in its attack and defense. `tweak <port> <n> <value>` sets one of the game's six powers (-10000 to 10000; 2 is
//! attack and 5 defense), `start <port> <percent>` the percent to start each stock with, and `stocks <port> <n>` is for a
//! fighter that begins with fewer stocks than the rules give.
//!
//! How the game does it (13.0.5, read from its code on December 22, 2026). As a battle loads, the menus' choices are copied
//! into one block for each player (PLAYERS). The byte SPIRITS_ON then says whether anybody has a spirit at all, and the
//! fighters are given what their block says. This writes the blocks and that byte just before the game reads them, so
//! nothing has to be owned in the save. The game's own code does everything after that.
//! A block has room for three supports. The fighter itself has 59 places for effects, of which the game fills the first four
//! from its block, so the fourth support and later ones go straight into the next places as it does that. The game fills
//! those only with Adventure's skills, which our battles never have.
//!
//! "Personal" effects (kinds 237 to 268 and 283: jump, speed and weight, single kinds of attacks, weaknesses) do nothing in
//! those 59 places: the game's loop over them wants strengths named `param_rate`, and theirs are `param_rate_single`. The game
//! takes them from two places of their own (+0x3b0, +0x3c8), too few for a main trait and several negative ones. So they stay
//! in the 59, where they are read back like the rest, and on_strengths gives each to the game's own function for them.
//!
//! Reports `{"t":"spirits","fighters":[[entry,attack,defense,type,amiibo,[kinds]],..]}` with what the fighters really
//! hold, once, at the battle's first frame.

use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, Ordering::Relaxed};
use std::sync::Mutex;

use skyline::hooks::InlineCtx;
use smash::app::{self, lua_bind::*};
use smash::lib::lua_const::*;

use crate::{emit, readable, text_base, weak};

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
/// Inline, where the game works out a fighter's strengths, after its own two personal places and before the 59. x19 is that
/// part of the fighter, x28 the table of every effect.
const STRENGTHS: usize = 0x6f3214;
/// The game's own: applies strengths without levels (from, to) to what is being worked out.
const APPLY_SINGLE: usize = 0x77cc90;
const PARAM_RATE_SINGLE: u64 = 0x11_819d_fe79; // the name's length and crc32
/// Only against Galeem's or Dharkon's side, which nobody is on in our battles. Their strength holds against everybody, so never apply it.
const SLAYERS: [u16; 2] = [267, 268];
const MOST: usize = 59; // the primary's effect and 58 supports': every place there is. The game never checks for more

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
    if verb == "params" {
        if let Ok(mut more) = MORE_PARAMS.lock() {
            *more = args.iter().take(60).map(|x| x.to_string()).collect();
        }
        ASKED.store(0xff, Relaxed);
        return;
    }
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
    weak::filled(past / PLAYER_SIZE, own);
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

/// What the game's getters return: a thing and its type, whose functions take a pointer to the pair.
#[repr(C)]
#[derive(Clone, Copy)]
struct Found {
    kind: *const usize,
    at: *const usize,
}

/// A place in the 59 whose effect the game's loop will skip is applied here.
#[skyline::hook(offset = STRENGTHS, inline)]
unsafe fn on_strengths(ctx: &mut InlineCtx) {
    let (part, table) = (ctx.registers[19].x() as usize, ctx.registers[28].x() as *const *const usize);
    let own = *((*((part + 0x50) as *const usize) + 8) as *const usize);
    let sums = *((*((part + 0x38) as *const usize) + 8) as *const usize);
    if own == 0 || sums == 0 {
        return;
    }
    let get: extern "C" fn(*const *const usize, u64) -> Found = core::mem::transmute(*(*table).add(2));
    let apply: extern "C" fn(usize, usize, usize) = core::mem::transmute(text_base() + APPLY_SINGLE);
    for n in 0..MOST {
        let place = own + OWN_EFFECTS + n * PLACE;
        let kind = *(place as *const u16);
        if kind == 0 || SLAYERS.contains(&kind) {
            continue;
        }
        let effect = get(table, *((place + 8) as *const u64));
        if effect.at.is_null() {
            continue;
        }
        let has_parts: extern "C" fn(*const Found) -> bool = core::mem::transmute(*effect.kind.add(4));
        if !has_parts(&effect) {
            continue;
        }
        let part_named: extern "C" fn(*const Found, u64) -> Found = core::mem::transmute(*effect.kind.add(10));
        let rates = part_named(&effect, PARAM_RATE_SINGLE);
        if !rates.at.is_null() {
            apply(sums, *rates.at, *rates.at.add(1));
        }
    }
    weak::apply(own, sums, apply);
}

/// Reads back what every fighter holds, once a battle: true when it did. Call once a battle frame, with the fighter manager.
pub unsafe fn report(manager: usize, count: i32) -> bool {
    if REPORTED.swap(true, Relaxed) {
        return false;
    }
    let mut out = Vec::new();
    let entries = *(manager as *const usize); // the manager only points at the entries
    if !readable(entries, 0x60) {
        return false;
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
        let kinds: Vec<String> = (0..MOST).map(|n| *((own + OWN_EFFECTS + n * PLACE) as *const u16)).filter(|k| *k != 0).map(|k| k.to_string()).collect();
        out.push(format!("[{entry},{:.0},{:.0},{},{},[{}]]", *((own + OWN_POWERS + ATTACK * 4) as *const f32),
                         *((own + OWN_POWERS + DEFENSE * 4) as *const f32), *((own + OWN_TYPE) as *const u8), *((own + OWN_AMIIBO) as *const u8), kinds.join(",")));
    }
    emit(format!("{{\"t\":\"spirits\",\"fighters\":[{}]}}", out.join(",")));
    true
}

/// Entries whose strengths were asked for with `params`, for checks: a fighter's own numbers after its spirit's effects.
static ASKED: AtomicU32 = AtomicU32::new(0);
/// More of them, named in the command.
static MORE_PARAMS: Mutex<Vec<String>> = Mutex::new(Vec::new());
const PARAMS: [&str; 14] = ["run_speed_max", "dash_speed", "walk_speed_max", "jump_y", "jump_initial_y", "jump_initial_speed_y", "mini_jump_y", "jump_aerial_y",
                            "weight", "damage_mul_attack_attr_fire", "damage_mul_attack_attr_water", "damage_mul_attack_attr_elec", "attack_power_mul_region_sword", "attack_power_mul_region_punch"];

unsafe fn tell_params(entry: usize, boma: *mut app::BattleObjectModuleAccessor) {
    if boma.is_null() || ASKED.fetch_and(!(1 << entry), Relaxed) & 1 << entry == 0 {
        return;
    }
    let more = MORE_PARAMS.lock().map(|m| m.clone()).unwrap_or_default();
    let mut values: Vec<String> = PARAMS.iter().copied().chain(more.iter().map(|x| x.as_str()))
        .map(|name| format!("\"{name}\":{:.4}", WorkModule::get_param_float(boma, smash::hash40(name), 0))).collect();
    values.push(format!("\"jumps\":{},\"shield\":{:.2}", WorkModule::get_int(boma, *FIGHTER_INSTANCE_WORK_ID_INT_JUMP_COUNT_MAX),
                        WorkModule::get_float(boma, *FIGHTER_INSTANCE_WORK_ID_FLOAT_GUARD_SHIELD_MAX)));
    emit(format!("{{\"t\":\"params\",\"e\":{entry},{}}}", values.join(",")));
}

static WAITS: [AtomicBool; 8] = [const { AtomicBool::new(true) }; 8]; // for the battle to begin

/// Gives the entry its starting percent on the frame the battle begins, and each time it comes back with no damage.
/// Not before it begins: the entrance puts the damage back to 0 for some fighters (seen December 23, 2026). A spirit that
/// starts its fighter with damage has done so by then, and this comes on top, as it does on every later stock.
pub unsafe fn start_percent(entry: usize, stocks: i64, boma: *mut app::BattleObjectModuleAccessor, go: bool) {
    tell_params(entry, boma);
    if !go {
        WAITS[entry].store(true, Relaxed);
        return;
    }
    let start = f32::from_bits(START[entry].load(Relaxed));
    if start <= 0.0 || boma.is_null() {
        return;
    }
    if WAITS[entry].swap(false, Relaxed) {
        STOCKS[entry].store(stocks, Relaxed);
        DUE[entry].store(false, Relaxed);
        DamageModule::add_damage(boma, start, 0);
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
    skyline::install_hooks!(on_preload, on_create, on_create_one, on_fill, on_strengths);
}
