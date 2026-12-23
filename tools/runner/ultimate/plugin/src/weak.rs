//! Weaknesses of our own: the negative traits the game has no effect for. The runner sends every number, from its table
//! (tools/runner/ultimate_weaknesses.json), so a strength changes without a new build.
//!
//! - `rate <port> <strength> <factor>`: multiplies one of the game's own strengths for a fighter, such as run_speed_max, defense
//!   or power_attack_air. The names are those of fighter/common/param/spirits.prc. The game works them in with the effects of its
//!   spirits (`apply`, called by spirits::on_strengths), so the fighter needs a main spirit.
//! - `weak <port> poison <percent> <every frames>`: takes damage as time passes.
//! - `weak <port> sleep <seed> <at least> <at most> <length>`: falls asleep on the ground, every so many frames, for `length`.
//! - `weak <port> drop <percent>`: a hit of that much or more makes it drop what it holds.
//! - `weak <port> jumps <n>`: how many jumps it has, the one from the ground included.
//! - `weak <port> mates <factor>`: the damage its hits do to its teammates.
//!
//! Reports `{"t":"weak set","fighters":[[entry,strengths worked in,[what else]],..]}` once, at the battle's first frame, and
//! `{"t":"weak","n":frame,"e":entry,"what":..}` for each thing one of them did, so the runner knows it was no fault.

use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

use smash::app::{self, lua_bind::*};
use smash::lib::lua_const::*;

use crate::{emit, parity, FRAME, HITS, HIT_FRAMES};

/// What the game's own function for strengths reads: a name, a second one for strengths inside another, and the factor.
#[repr(C)]
#[derive(Clone, Copy)]
pub struct Rate {
    name: u64,
    inside: u64,
    factor: f32,
    pad: u32,
}
const _: () = assert!(std::mem::size_of::<Rate>() == 0x18);

/// What a port was given besides strengths.
#[derive(Clone, Copy)]
struct Weak {
    poison: (f32, u32),
    sleep: (u32, u32, u32, u32),
    drop: f32,
    jumps: i32,
    mates: f32,
}

const NONE: Weak = Weak { poison: (0.0, 0), sleep: (0, 0, 0, 0), drop: 0.0, jumps: 0, mates: 0.0 };

/// How it goes in this battle.
#[derive(Clone, Copy)]
struct State {
    damage: f32,
    clock: u32, // frames it was in since the battle began
    poison_due: bool,
    random: u32,
    sleep_in: u32,
    slept: u32, // frames since it was sent to sleep, 0 while awake
}

const FRESH: State = State { damage: -1.0, clock: 0, poison_due: false, random: 0, sleep_in: 0, slept: 0 };

static WEAK: Mutex<[Weak; 8]> = Mutex::new([NONE; 8]);
static STATE: Mutex<[State; 8]> = Mutex::new([FRESH; 8]);
/// Apart from the rest: the game can work out strengths in the middle of what `frame` asks of it.
static RATES: Mutex<[Vec<Rate>; 8]> = Mutex::new([const { Vec::new() }; 8]);
/// Each port's own information, where its effects are, and how many strengths were worked in the last time.
static OWN: [AtomicUsize; 8] = [const { AtomicUsize::new(0) }; 8];
static WORKED: [AtomicUsize; 8] = [const { AtomicUsize::new(0) }; 8];

pub fn clear() {
    if let Ok(mut weak) = WEAK.lock() {
        *weak = [NONE; 8];
    }
    if let Ok(mut rates) = RATES.lock() {
        for own in rates.iter_mut() {
            own.clear();
        }
    }
    begin();
}

/// A battle is loading.
pub fn begin() {
    if let Ok(mut state) = STATE.lock() {
        *state = [FRESH; 8];
    }
}

pub fn command(verb: &str, args: &[&str]) {
    let float = |i: usize| args.get(i).and_then(|x| x.parse::<f32>().ok()).filter(|x| x.is_finite()).unwrap_or(0.0);
    let whole = |i: usize| args.get(i).and_then(|x| x.parse::<u32>().ok()).unwrap_or(0);
    let port = whole(0) as usize;
    if !(1..=8).contains(&port) {
        return;
    }
    let what = args.get(1).copied().unwrap_or("");
    if verb == "rate" {
        let Ok(mut rates) = RATES.lock() else { return };
        if float(2) > 0.0 && !what.is_empty() && rates[port - 1].len() < 400 {
            rates[port - 1].push(Rate { name: smash::hash40(what), inside: 0, factor: float(2), pad: 0 });
        }
        return;
    }
    let Ok(mut all) = WEAK.lock() else { return };
    let weak = &mut all[port - 1];
    match what {
        "poison" => weak.poison = (float(2).clamp(0.0, 100.0), whole(3)),
        "sleep" => weak.sleep = (whole(2), whole(3).max(1), whole(4).max(whole(3)).max(1), whole(5)),
        "drop" => weak.drop = float(2),
        "jumps" => weak.jumps = whole(2) as i32,
        "mates" => weak.mates = float(2).clamp(0.0, 20.0),
        _ => crate::log(format!("unknown weakness {what}")),
    }
}

/// Where the game keeps a port's own information, from the moment it fills it for a battle.
pub fn filled(port: usize, own: usize) {
    for old in &OWN {
        let _ = old.compare_exchange(own, 0, Relaxed, Relaxed);
    }
    OWN[port].store(own, Relaxed);
    WORKED[port].store(0, Relaxed);
}

/// The game works out a fighter's strengths: ours go in with them.
pub unsafe fn apply(own: usize, sums: usize, game: extern "C" fn(usize, usize, usize)) {
    let Some(port) = OWN.iter().position(|o| o.load(Relaxed) == own) else { return };
    let rates = RATES.lock().map(|r| r[port].clone()).unwrap_or_default();
    WORKED[port].store(rates.len(), Relaxed);
    if !rates.is_empty() {
        let from = rates.as_ptr();
        game(sums, from as usize, from.add(rates.len()) as usize);
    }
}

/// What each fighter really has, once a battle.
pub fn report(count: usize) {
    let Ok(weak) = WEAK.lock() else { return };
    let rows: Vec<String> = (0..count.min(8)).map(|e| {
        let (w, mut what) = (&weak[e], Vec::new());
        for (on, name) in [(w.poison.1 > 0, "poison"), (w.sleep.3 > 0, "sleep"), (w.drop > 0.0, "drop"), (w.jumps > 0, "jumps"), (w.mates > 0.0, "mates")] {
            if on {
                what.push(format!("\"{name}\""));
            }
        }
        format!("[{e},{},[{}]]", WORKED[e].load(Relaxed), what.join(","))
    }).collect();
    emit(format!("{{\"t\":\"weak set\",\"fighters\":[{}]}}", rows.join(",")));
}

fn did(entry: usize, what: &str, more: &str) {
    emit(format!("{{\"t\":\"weak\",\"n\":{},\"e\":{entry},\"what\":\"{what}\"{more}}}", FRAME.load(Relaxed)));
}

fn next(random: &mut u32, low: u32, high: u32) -> u32 {
    *random ^= *random << 13;
    *random ^= *random >> 17;
    *random ^= *random << 5;
    low + *random % (high - low + 1)
}

unsafe fn asleep(status: i32) -> bool {
    [*FIGHTER_STATUS_KIND_DAMAGE_SONG_START, *FIGHTER_STATUS_KIND_DAMAGE_SONG, *FIGHTER_STATUS_KIND_DAMAGE_SONG_FALL].contains(&status)
}

/// One frame of one fighter, after the game's own. True when the damage it took now is nobody's.
pub unsafe fn frame(entry: usize, stocks: i64, boma: *mut app::BattleObjectModuleAccessor, go: bool) -> bool {
    let (Ok(all), Ok(mut state)) = (WEAK.lock(), STATE.lock()) else { return false };
    let (weak, s) = (&all[entry], &mut state[entry]);
    let status = StatusModule::status_kind(boma);
    let out = stocks <= 0 || [*FIGHTER_STATUS_KIND_DEAD, *FIGHTER_STATUS_KIND_STANDBY, *FIGHTER_STATUS_KIND_REBIRTH].contains(&status);
    let damage = DamageModule::damage(boma, 0);
    if !go || out {
        s.damage = damage;
        s.slept = 0;
        return false;
    }
    if weak.jumps > 0 && WorkModule::get_int(boma, *FIGHTER_INSTANCE_WORK_ID_INT_JUMP_COUNT_MAX) > weak.jumps {
        WorkModule::set_int(boma, weak.jumps, *FIGHTER_INSTANCE_WORK_ID_INT_JUMP_COUNT_MAX);
    }
    let rose = if s.damage < 0.0 { 0.0 } else { damage - s.damage };
    s.damage = damage;
    s.clock += 1;
    let (by, _, at) = HITS.try_lock().map(|h| h[entry]).unwrap_or((-1, false, 0));
    let by = if at != 0 && FRAME.load(Relaxed) <= at + HIT_FRAMES { by } else { -1 };
    if rose > 0.05 && by >= 0 {
        // A teammate that hits its own harder: the rest of the damage follows on the next frame at the latest, as that hit's.
        if (0..8).contains(&by) && by as usize != entry && all[by as usize].mates > 0.0 && parity::team_of(by) >= 0 && parity::team_of(by) == parity::team_of(entry as i32) {
            let more = rose * (all[by as usize].mates - 1.0);
            DamageModule::add_damage(boma, more, 0);
            s.damage = DamageModule::damage(boma, 0);
            did(by as usize, "mates", &format!(",\"to\":{entry},\"hit\":{rose:.2},\"more\":{more:.2}"));
        }
        if weak.drop > 0.0 && rose >= weak.drop && ItemModule::is_have_item(boma, 0) {
            let kind = ItemModule::get_have_item_kind(boma, 0);
            ItemModule::drop_item(boma, 90.0, 0.0, 0);
            did(entry, "drop", &format!(",\"kind\":{kind},\"left\":{}", ItemModule::is_have_item(boma, 0)));
        }
    }
    if weak.sleep.3 > 0 {
        sleep(entry, weak.sleep, s, status, boma);
    }
    if weak.poison.1 > 0 {
        s.poison_due |= s.clock % weak.poison.1 == 0;
        // Not on the frame of a hit, whose damage somebody is credited with.
        if s.poison_due && rose.abs() < 0.01 {
            s.poison_due = false;
            DamageModule::add_damage(boma, weak.poison.0, 0);
            s.damage = DamageModule::damage(boma, 0);
            did(entry, "poison", "");
            return true;
        }
    }
    false
}

unsafe fn sleep(entry: usize, (seed, least, most, length): (u32, u32, u32, u32), s: &mut State, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    if s.random == 0 {
        s.random = (seed ^ (entry as u32 + 1).wrapping_mul(0x9E37_79B9)).max(1);
        s.sleep_in = next(&mut s.random, least, most);
    }
    if s.slept > 0 {
        s.slept += 1;
        if s.slept > 3 && !asleep(status) {
            did(entry, "woke", &format!(",\"after\":{},\"status\":{status}", s.slept - 1)); // it was hit, or fell off
            s.slept = 0;
        } else if s.slept <= length {
            ControlModule::set_clatter_time(boma, 30.0, 0); // it can't shake it off early
        } else if s.slept > length + 1 {
            StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_DAMAGE_SONG_END, false);
        }
        return;
    }
    if s.sleep_in > 0 {
        s.sleep_in -= 1;
        return;
    }
    let idle = [*FIGHTER_STATUS_KIND_WAIT, *FIGHTER_STATUS_KIND_WALK, *FIGHTER_STATUS_KIND_DASH, *FIGHTER_STATUS_KIND_RUN, *FIGHTER_STATUS_KIND_RUN_BRAKE,
                *FIGHTER_STATUS_KIND_TURN, *FIGHTER_STATUS_KIND_SQUAT_WAIT, *FIGHTER_STATUS_KIND_LANDING, *FIGHTER_STATUS_KIND_GUARD_OFF].contains(&status);
    if idle && StatusModule::situation_kind(boma) == *SITUATION_KIND_GROUND {
        StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_DAMAGE_SONG_START, false);
        s.slept = 1;
        s.sleep_in = next(&mut s.random, least, most);
        did(entry, "sleep", &format!(",\"next\":{}", s.sleep_in));
    }
}
