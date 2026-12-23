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
//! - `weak <port> bag <factor>`: the damage its teammates' hits do to it.
//! - `weak <port> from <throw|final|item> <factor>`: the damage it takes from throws, Final Smashes, or items.
//! - `weak <port> bleed <percent> <more> <every frames> <times>`: after a hit of that much or more it loses more, bit by bit.
//! - `weak <port> trip <seed> <at least> <at most>`: trips while it walks or runs, every so many frames.
//! - `weak <port> grief <percent>`: takes damage when a teammate loses a stock.
//! - `weak <port> when <start|over|last|alone|behind|late> <n> <power> <taken>`: does `power` times the damage and takes `taken`
//!   times as much: the first n frames of each stock, from n percent, on its last stock, once a teammate is out, while its team has
//!   fewer stocks than another, or more and more until frame n of the battle.
//! - `weak <port> hands`: can't pick up items. `weak <port> peace`: no Final Smash. `weak <port> balls <kind>..`: leaves those items alone, and lets go of one it gets anyway.
//! - `weak <port> size <factor>`: how big it is.
//! - `weak <port> flee <reach>`: runs from an opponent that near.
//! - `weak <port> hoard <more>`: its computer player wants every item that much more.
//! - `weak <port> mind <type>`: the game's own kind of computer player (CPU_CHICKEN 7, CPU_ITEM 11).
//! - `weak <port> grudge <frames>`: goes only for the opponent that hit it last, that long.
//! - `weak <port> show <seed> <at least> <at most>`: taunts when it next stands or moves on the ground, every so many frames.
//! - `weak <port> daze <seed> <at least> <at most> <length>`: a computer of level 1 for `length`, every so many frames.
//! - `weak <port> bare`: never shields.
//!
//! Reports `{"t":"weak set","fighters":[[entry,strengths worked in,[what else]],..]}` once, at the battle's first frame, and
//! `{"t":"weak","n":frame,"e":entry,"what":..}` for each thing one of them did, so the runner knows it was no fault.

use std::sync::atomic::{AtomicI32, AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

use smash::app::{self, lua_bind::*};
use smash::lib::lua_const::*;

use crate::{emit, parity, readable, text_base, FRAME, HITS, HIT_FRAMES};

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
    bag: f32,
    from: [f32; 3], // throws, Final Smashes, items
    bleed: (f32, f32, u32, u32),
    trip: (u32, u32, u32),
    grief: f32,
    when: [(f32, f32, f32); 6], // in the order of WHEN: n, power, taken. Power 0 is none.
    hands: bool,
    peace: bool,
    balls: [i32; 4],
    size: f32,
    mind: i32,
    grudge: u32,
    daze: (u32, u32, u32, u32),
    show: (u32, u32, u32),
    bare: bool,
    flee: f32,
}

const WHEN: [&str; 6] = ["start", "over", "last", "alone", "behind", "late"];

const NONE: Weak = Weak { poison: (0.0, 0), sleep: (0, 0, 0, 0), drop: 0.0, jumps: 0, mates: 0.0, bag: 0.0, from: [0.0; 3], bleed: (0.0, 0.0, 0, 0),
    trip: (0, 0, 0), grief: 0.0, when: [(0.0, 0.0, 0.0); 6], hands: false, peace: false, balls: [-1; 4], size: 0.0,
    mind: 0, grudge: 0, daze: (0, 0, 0, 0), show: (0, 0, 0), bare: false, flee: 0.0 };

/// How it goes in this battle.
#[derive(Clone, Copy)]
struct State {
    damage: f32,
    clock: u32, // frames it was in since the battle began
    poison_due: bool,
    random: u32,
    sleep_in: u32,
    slept: u32, // frames since it was sent to sleep, 0 while awake
    trip_random: u32,
    trip_in: u32,
    alive: u32, // frames since this stock began
    bleeding: u32, // times it still loses some
    lost: i32, // teammates' stocks it has grieved for
    weaker: [bool; 6],
    mind_set: bool,
    enemy: i32, // who it has a grudge against, and for how many more frames
    grudge: u32,
    daze_random: u32,
    daze_in: u32,
    dazed: u32, // frames it stays that way
    rank: i32, // its own, to give back
    show_random: u32,
    show_in: u32,
    taunting: u32, // frames it has been at it
    fleeing: u32, // frames it has been running from somebody
    met: bool, // its Final Smash meter was held at zero in this battle
    smashing: bool,
    owed: (f32, f32, u32), // damage we added that the game shows a frame later: with a hit, from its own weakness, and for how many more frames we expect it
}

impl State {
    /// The game shows added damage a frame later (seen December 23, 2026: each extra was taken for a new hit, and +50% became +100%).
    fn owe(&mut self, hit: f32, own: f32) {
        self.owed = (self.owed.0 + hit, self.owed.1 + own, 4);
    }
    /// How much of this frame's rise is ours: with a hit, and from its own weakness.
    fn ours(&mut self, rose: f32) -> (f32, f32) {
        let hit = self.owed.0.min(rose).max(0.0);
        let own = self.owed.1.min(rose - hit).max(0.0);
        self.owed = if self.owed.2 <= 1 { (0.0, 0.0, 0) } else { (self.owed.0 - hit, self.owed.1 - own, self.owed.2 - 1) };
        (hit, own)
    }
}

const FRESH: State = State { damage: -1.0, clock: 0, poison_due: false, random: 0, sleep_in: 0, slept: 0,
    trip_random: 0, trip_in: 0, alive: 0, bleeding: 0, lost: 0, weaker: [false; 6],
    mind_set: false, enemy: -1, grudge: 0, daze_random: 0, daze_in: 0, dazed: 0, rank: -1, show_random: 0, show_in: 0, taunting: 0, fleeing: 0, met: false, smashing: false, owed: (0.0, 0.0, 0) };

static WEAK: Mutex<[Weak; 8]> = Mutex::new([NONE; 8]);
static STATE: Mutex<[State; 8]> = Mutex::new([FRESH; 8]);
/// Apart from the rest: the game can work out strengths in the middle of what `frame` asks of it.
static RATES: Mutex<[Vec<Rate>; 8]> = Mutex::new([const { Vec::new() }; 8]);
/// Each port's own information, where its effects are, and how many strengths were worked in the last time.
static OWN: [AtomicUsize; 8] = [const { AtomicUsize::new(0) }; 8];
static WORKED: [AtomicUsize; 8] = [const { AtomicUsize::new(0) }; 8];
/// Everyone's stocks now, -1 for nobody, and how many they lost since the battle began.
static STOCKS: [AtomicI32; 8] = [const { AtomicI32::new(-1) }; 8];
static LOST: [AtomicI32; 8] = [const { AtomicI32::new(0) }; 8];

/// Called every frame of a battle for everyone in it, also for who is out.
pub fn stocks(entry: usize, now: i64) {
    let before = STOCKS[entry].swap(now as i32, Relaxed);
    if before > now as i32 {
        LOST[entry].fetch_add(before - now as i32, Relaxed);
    }
}

fn mates(entry: usize) -> impl Iterator<Item = usize> {
    let team = parity::team_of(entry as i32);
    (0..8).filter(move |&e| e != entry && team >= 0 && STOCKS[e].load(Relaxed) >= 0 && parity::team_of(e as i32) == team)
}

/// Whether another team has more stocks left than this fighter's.
fn behind(entry: usize) -> bool {
    let mut left = std::collections::BTreeMap::new();
    for e in 0..8 {
        let stocks = STOCKS[e].load(Relaxed);
        if stocks >= 0 {
            let team = parity::team_of(e as i32);
            *left.entry(if team < 0 { 100 + e as i32 } else { team }).or_insert(0) += stocks;
        }
    }
    let team = parity::team_of(entry as i32);
    let own = left.get(&if team < 0 { 100 + entry as i32 } else { team }).copied().unwrap_or(0);
    left.values().any(|&other| other > own)
}

pub fn install() {
    skyline::install_hooks!(on_give_final);
}

pub fn clear() {
    for own in &PEACE {
        own.store(0, Relaxed);
    }
    for kind in LEAVES.iter().flatten() {
        kind.store(-1, Relaxed);
    }
    for more in &HOARDS {
        more.store(0, Relaxed);
    }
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
    if let Ok(mut all) = METERS.lock() {
        *all = [(0.0, 0.0, 0, false); 8];
    }
    if let Ok(mut all) = HABITS.lock() {
        *all = [(0.0, 0, 0, -1); 8];
    }
    for scale in &SIZES {
        scale.store(-1000, Relaxed);
    }
    for e in 0..8 {
        let _ = PEACE[e].compare_exchange(2, 1, Relaxed, Relaxed);
        STOCKS[e].store(-1, Relaxed);
        LOST[e].store(0, Relaxed);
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
        "bag" => weak.bag = float(2).clamp(0.0, 20.0),
        "from" => match ["throw", "final", "item"].iter().position(|x| Some(x) == args.get(2)) {
            Some(i) => weak.from[i] = float(3).clamp(0.0, 20.0),
            None => crate::log("unknown kind of hit"),
        },
        "bleed" => weak.bleed = (float(2).max(0.1), float(3).clamp(0.0, 100.0), whole(4).max(1), whole(5)),
        "trip" => weak.trip = (whole(2), whole(3).max(1), whole(4).max(whole(3)).max(1)),
        "grief" => weak.grief = float(2).clamp(0.0, 300.0),
        "when" => match WHEN.iter().position(|x| Some(x) == args.get(2)) {
            Some(i) => weak.when[i] = (float(3), float(4).clamp(0.0, 20.0), float(5).clamp(0.0, 20.0)),
            None => crate::log("unknown time to be weaker"),
        },
        "hands" => {
            weak.hands = true;
            LEAVES[port - 1][4].store(ALL, Relaxed);
        }
        "peace" => {
            weak.peace = true;
            PEACE[port - 1].store(1, Relaxed);
        }
        "balls" => {
            for (i, ball) in weak.balls.iter_mut().enumerate() {
                *ball = args.get(i + 2).and_then(|x| x.parse().ok()).unwrap_or(-1);
                LEAVES[port - 1][i].store(*ball, Relaxed);
            }
        }
        "size" => weak.size = float(2).clamp(0.0, 3.0),
        "mind" => weak.mind = whole(2).min(0x27) as i32,
        "grudge" => weak.grudge = whole(2),
        "daze" => weak.daze = (whole(2), whole(3).max(1), whole(4).max(whole(3)).max(1), whole(5)),
        "show" => weak.show = (whole(2), whole(3).max(1), whole(4).max(whole(3)).max(1)),
        "bare" => weak.bare = true,
        "flee" => weak.flee = float(2).clamp(0.0, 200.0),
        "hoard" => HOARDS[port - 1].store(whole(2).min(100) as i32, Relaxed),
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

/// A player's Final Smash meter, 0 to 100. The game keeps it in the player's record (it gives the Final Smash at 100, read from its code at
/// 0x615560, 13.0.5). The fighter's own FLOAT_CHARGE_FINAL_GAUGE stays 0 all battle.
unsafe fn gauge(entry: usize) -> Option<*mut f32> {
    let mgr = crate::manager();
    if mgr.is_null() {
        return None;
    }
    let info = FighterManager::get_fighter_information(mgr, app::FighterEntryID(entry as i32)) as usize;
    let data = if info == 0 { 0 } else { *((info + 8) as *const usize) };
    if data == 0 { None } else { Some((data + 0x1a4) as *mut f32) }
}

/// (player's record, what for, ..): gives a player its Final Smash. The one place for all of them: 0 a Smash Ball, 2 the full meter, 3 the
/// one for a player far behind. 0 back means it gave none.
const GIVE_FINAL: usize = 0x65acd0;
static PEACE: [AtomicI32; 8] = [const { AtomicI32::new(0) }; 8]; // 1: no Final Smash. 2: and this battle's log has one it was refused

#[skyline::hook(offset = GIVE_FINAL)]
unsafe fn on_give_final(player: usize, why: i32, a2: i32, a3: i32) -> u64 {
    let now = *((player + 0x5918) as *const u8) as usize;
    let fighter = if now < 8 { *((player + 0x4160 + now * 8) as *const usize) } else { 0 };
    let entry = if fighter == 0 { 8 } else { *((fighter + 0x10) as *const i32) as usize };
    if entry < 8 && PEACE[entry].load(Relaxed) > 0 {
        if PEACE[entry].swap(2, Relaxed) == 1 {
            did(entry, "nofinal", &format!(",\"why\":{why}"));
        }
        return 0;
    }
    call_original!(player, why, a2, a3)
}

/// Each fighter's Final Smash meter, at its highest, and the Final Smashes it started: `{"t":"meter","e":entry,"most":..,"finals":n}` whenever one starts and for every tenth the highest goes up.
unsafe fn meter(entry: usize, boma: *mut app::BattleObjectModuleAccessor) {
    let Ok(mut all) = METERS.lock() else { return };
    let (most, said, finals, on) = &mut all[entry];
    let now = gauge(entry).map_or(0.0, |g| *g);
    let smashing = WorkModule::is_flag(boma, *FIGHTER_INSTANCE_WORK_ID_FLAG_FINAL_STATUS);
    *most = most.max(now);
    let started = smashing && !*on;
    *on = smashing;
    *finals += started as u32;
    if started || (*most > 0.0 && *most >= *said * 1.1) {
        *said = *most;
        emit(format!("{{\"t\":\"meter\",\"n\":{},\"e\":{entry},\"most\":{most:.2},\"finals\":{finals}}}", FRAME.load(Relaxed)));
    }
}
/// How big a fighter really is, every one of them: `{"t":"size","e":entry,"scale":..}` whenever it changes.
unsafe fn size(entry: usize, boma: *mut app::BattleObjectModuleAccessor) {
    let now = (PostureModule::scale(boma) * 1000.0) as i32;
    if (now - SIZES[entry].swap(now, Relaxed)).abs() > 5 {
        emit(format!("{{\"t\":\"size\",\"n\":{},\"e\":{entry},\"scale\":{:.3}}}", FRAME.load(Relaxed), now as f32 / 1000.0));
    }
}
static SIZES: [AtomicI32; 8] = [const { AtomicI32::new(-1000) }; 8];

static METERS: Mutex<[(f32, f32, u32, bool); 8]> = Mutex::new([(0.0, 0.0, 0, false); 8]);

/// What each fighter really has, once a battle.
pub fn report(count: usize) {
    let Ok(weak) = WEAK.lock() else { return };
    let rows: Vec<String> = (0..count.min(8)).map(|e| {
        let (w, mut what) = (&weak[e], Vec::new());
        for (on, name) in [(w.poison.1 > 0, "poison"), (w.sleep.3 > 0, "sleep"), (w.drop > 0.0, "drop"), (w.jumps > 0, "jumps"), (w.mates > 0.0, "mates"),
                           (w.bag > 0.0, "bag"), (w.from.iter().any(|f| *f > 0.0), "from"), (w.bleed.3 > 0, "bleed"), (w.trip.2 > 0, "trip"),
                           (w.grief > 0.0, "grief"), (w.when.iter().any(|x| x.1 > 0.0), "when"), (w.hands, "hands"), (w.peace, "peace"),
                           (w.balls[0] >= 0, "balls"), (w.size > 0.0, "size"),
                           (w.mind > 0, "mind"), (w.grudge > 0, "grudge"), (w.daze.3 > 0, "daze"), (w.show.2 > 0, "show"), (w.bare, "bare"), (w.flee > 0.0, "flee"), (hoards(e) > 0, "hoard")] {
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
    meter(entry, boma);
    size(entry, boma);
    let (Ok(all), Ok(mut state)) = (WEAK.lock(), STATE.lock()) else { return false };
    let (weak, s) = (&all[entry], &mut state[entry]);
    let status = StatusModule::status_kind(boma);
    let out = stocks <= 0 || [*FIGHTER_STATUS_KIND_DEAD, *FIGHTER_STATUS_KIND_STANDBY, *FIGHTER_STATUS_KIND_REBIRTH].contains(&status);
    let damage = DamageModule::damage(boma, 0);
    if !go || out {
        s.damage = damage;
        (s.slept, s.alive, s.bleeding) = (0, 0, 0);
        s.owed = (0.0, 0.0, 0);
        return false;
    }
    if weak.jumps > 0 && WorkModule::get_int(boma, *FIGHTER_INSTANCE_WORK_ID_INT_JUMP_COUNT_MAX) > weak.jumps {
        WorkModule::set_int(boma, weak.jumps, *FIGHTER_INSTANCE_WORK_ID_INT_JUMP_COUNT_MAX);
    }
    let rose = if s.damage < 0.0 { 0.0 } else { damage - s.damage };
    let (extra, own) = s.ours(rose);
    let rose = rose - extra - own;
    let quiet = rose.abs() < 0.01 && extra + own < 0.01;
    let nobodys = own > 0.0 && rose < 0.05 && extra < 0.05;
    s.damage = damage;
    s.clock += 1;
    s.alive += 1;
    habit(entry, status, boma);
    always(entry, weak, s, stocks, damage, boma);
    if weak.mind > 0 || weak.grudge > 0 || weak.daze.3 > 0 {
        think(entry, weak, s);
    }
    let (by, item, at) = HITS.try_lock().map(|h| h[entry]).unwrap_or((-1, false, 0));
    let by = if at != 0 && FRAME.load(Relaxed) <= at + HIT_FRAMES { by } else { -1 };
    if rose > 0.05 && by >= 0 {
        // Hits that do more to this one: the rest of the damage follows at once, as that hit's.
        let mut all_more = 0.0;
        let mut add = |who: usize, what: &str, factor: f32, about: String| if factor > 0.0 {
            let more = rose * (factor - 1.0);
            DamageModule::add_damage(boma, more, 0);
            all_more += more;
            did(who, what, &format!("{about},\"hit\":{rose:.2},\"more\":{more:.2}"));
        };
        if (0..8).contains(&by) && by as usize != entry {
            let other = by as usize;
            if parity::team_of(by) >= 0 && parity::team_of(by) == parity::team_of(entry as i32) {
                add(other, "mates", all[other].mates, format!(",\"to\":{entry}"));
                add(entry, "bag", weak.bag, format!(",\"by\":{other}"));
            }
            if weak.from.iter().any(|f| *f > 0.0) {
                let id = app::Fighter::get_id_from_entry_id(by);
                let other = if id == 0x50000000 { std::ptr::null_mut() } else { app::sv_battle_object::module_accessor(id) };
                let how = if item { 2 } else if other.is_null() { 3 } else if StatusModule::status_kind(other) == *FIGHTER_STATUS_KIND_THROW { 0 }
                    else if WorkModule::is_flag(other, *FIGHTER_INSTANCE_WORK_ID_FLAG_FINAL_STATUS) { 1 } else { 3 };
                if how < 3 {
                    add(entry, "from", weak.from[how], format!(",\"by\":{by},\"how\":{how}"));
                }
            }
        }
        s.owe(all_more, 0.0);
        if weak.grudge > 0 && (0..8).contains(&by) && by as usize != entry && !mates(entry).any(|e| e == by as usize) {
            if s.enemy != by || s.grudge == 0 {
                did(entry, "grudge", &format!(",\"to\":{by}"));
            }
            (s.enemy, s.grudge) = (by, weak.grudge);
        }
        if weak.bleed.3 > 0 && rose >= weak.bleed.0 {
            s.bleeding = weak.bleed.3;
            did(entry, "bleed", &format!(",\"hit\":{rose:.2}"));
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
    if weak.flee > 0.0 {
        flee(entry, weak.flee, s, status, boma);
    }
    if weak.show.2 > 0 {
        show(entry, weak.show, s, status, boma);
    }
    if weak.trip.2 > 0 {
        trip(entry, weak.trip, s, status, boma);
    }
    if weak.bleed.3 > 0 && s.bleeding > 0 && s.clock % weak.bleed.2 == 0 && quiet {
        s.bleeding -= 1;
        DamageModule::add_damage(boma, weak.bleed.1, 0);
        s.owe(0.0, weak.bleed.1);
        return nobodys;
    }
    if weak.grief > 0.0 && quiet {
        let lost: i32 = mates(entry).map(|e| LOST[e].load(Relaxed)).sum();
        if lost > s.lost {
            s.lost += 1;
            DamageModule::add_damage(boma, weak.grief, 0);
            s.owe(0.0, weak.grief);
            did(entry, "grief", "");
            return nobodys;
        }
    }
    if weak.poison.1 > 0 {
        s.poison_due |= s.clock % weak.poison.1 == 0;
        // Not on the frame of a hit, whose damage somebody is credited with.
        if s.poison_due && quiet {
            s.poison_due = false;
            DamageModule::add_damage(boma, weak.poison.0, 0);
            s.owe(0.0, weak.poison.0);
            did(entry, "poison", "");
            return nobodys;
        }
    }
    nobodys
}

// The game's computer player of each fighter (FighterAI), from the names it keeps of its own functions (docs/negative-traits.md).
const AI_MANAGER: usize = 0x52b6fd8;
const AI_KINDS: usize = 0x52b70e8;
const AI_ENTRY: usize = 0x160;
const AI_KIND: usize = 0xc08;
const AI_RANK: usize = 0xc0c;
const AI_FLAGS: usize = 0xc12;
const AI_TARGET: usize = 0xc50;

unsafe fn pointer(at: usize) -> Option<usize> {
    readable(at, 8).then(|| *(at as *const usize)).filter(|&p| p != 0)
}

/// The computer player of a fighter, only when it looks like one in every field that is used.
unsafe fn mind(entry: usize) -> Option<usize> {
    let ai = pointer(pointer(pointer(text_base() + AI_MANAGER)?)? + entry * 8)?;
    let fits = readable(ai, 0xd00) && *((ai + AI_ENTRY) as *const i32) == entry as i32 && (0..=100).contains(&*((ai + AI_RANK) as *const i32));
    fits.then_some(ai)
}

/// The switches of a kind of computer: eleven bytes, each 0 or 1, in rows of 16. None when the table isn't that.
unsafe fn switches(kind: usize) -> Option<u16> {
    let rows = pointer(pointer(pointer(text_base() + AI_KINDS)?)? + 0x88)?;
    if !readable(rows, 0x28 * 16) {
        return None;
    }
    let row = |k: usize| (0..11).map(move |i| *((rows + k * 16 + i) as *const u8));
    if (0..0x28).any(|k| row(k).any(|b| b > 1)) {
        return None;
    }
    Some(row(kind).enumerate().map(|(i, b)| (b as u16) << i).sum())
}

/// The items a fighter leaves alone, by kind, or ALL in the last place. Apart from the rest: items change hands in the middle of what `frame` asks of the game.
const LEFT: AtomicI32 = AtomicI32::new(-1);
const NOTHING: [AtomicI32; 5] = [LEFT; 5];
static LEAVES: [[AtomicI32; 5]; 8] = [NOTHING; 8];
const ALL: i32 = i32::MAX;

/// How much more a fighter's computer player wants any item. The game's own kind for that (11) counts only up to level 30 of 100.
static HOARDS: [AtomicI32; 8] = [const { AtomicI32::new(0) }; 8];
pub fn hoards(entry: usize) -> i32 {
    HOARDS[entry].load(Relaxed)
}

pub fn leaves(entry: usize, kind: i32) -> bool {
    kind >= 0 && LEAVES[entry].iter().any(|l| [kind, ALL].contains(&l.load(Relaxed)))
}

unsafe fn think(entry: usize, weak: &Weak, s: &mut State) {
    let Some(ai) = mind(entry) else {
        if !s.mind_set {
            s.mind_set = true;
            did(entry, "no mind", "");
        }
        return;
    };
    let kind = (ai + AI_KIND) as *mut u8;
    if weak.mind > 0 && *kind != weak.mind as u8 {
        let (before, flags) = (*kind, switches(weak.mind as usize));
        let at = (ai + AI_FLAGS) as *mut u16;
        let old = *at;
        *kind = weak.mind as u8;
        if let Some(flags) = flags {
            *at = flags;
        }
        did(entry, "mind", &format!(",\"from\":{before},\"to\":{},\"flags\":[{old},{}],\"rank\":{}", *kind, *at, *((ai + AI_RANK) as *const i32)));
    }
    if s.grudge > 0 {
        s.grudge -= 1;
        if STOCKS[s.enemy as usize].load(Relaxed) > 0 {
            *((ai + AI_TARGET) as *mut i32) = s.enemy;
        }
    }
    if weak.daze.3 > 0 {
        let rank = (ai + AI_RANK) as *mut i32;
        if s.rank < 0 {
            s.rank = *rank;
            s.daze_random = (weak.daze.0.rotate_left(13) ^ (entry as u32 + 1).wrapping_mul(0xC2B2_AE35)).max(1);
            s.daze_in = next(&mut s.daze_random, weak.daze.1, weak.daze.2);
        }
        if s.dazed > 0 {
            s.dazed -= 1;
            *rank = if s.dazed > 0 { 0 } else { s.rank };
            if s.dazed == 0 {
                did(entry, "back", &format!(",\"rank\":{}", *rank));
            }
        } else if s.daze_in > 0 {
            s.daze_in -= 1;
        } else {
            s.dazed = weak.daze.3;
            s.daze_in = next(&mut s.daze_random, weak.daze.1, weak.daze.2);
            did(entry, "daze", &format!(",\"rank\":{}", s.rank));
        }
    }
}

/// What holds all the time or while something is so.
unsafe fn always(entry: usize, weak: &Weak, s: &mut State, stocks: i64, damage: f32, boma: *mut app::BattleObjectModuleAccessor) {
    let keep = |id: i32| if WorkModule::get_int(boma, id) < 3 {
        WorkModule::set_int(boma, 3, id);
    };
    if weak.hands {
        keep(*FIGHTER_INSTANCE_WORK_ID_INT_NO_PICKUP_ITEM_FRAME);
    }
    if weak.peace {
        keep(*FIGHTER_INSTANCE_WORK_ID_INT_NO_FINAL_FRAME);
        // With the meter on there is no ball: it never fills.
        if let Some(meter) = gauge(entry).filter(|g| **g > 0.0).map(|g| std::mem::replace(&mut *g, 0.0)) {
            if !s.met {
                s.met = true;
                did(entry, "meter", &format!(",\"was\":{meter:.2}"));
            }
        }
        // Must never happen, so the log says when it does.
        let smashing = WorkModule::is_flag(boma, *FIGHTER_INSTANCE_WORK_ID_FLAG_FINAL_STATUS);
        if smashing && !s.smashing {
            did(entry, "final", "");
        }
        s.smashing = smashing;
    }
    if weak.balls[0] >= 0 && ItemModule::is_have_item(boma, 0) {
        let kind = ItemModule::get_have_item_kind(boma, 0);
        if weak.balls.contains(&kind) {
            ItemModule::drop_item(boma, 90.0, 0.0, 0);
            did(entry, "ball", &format!(",\"kind\":{kind},\"left\":{}", ItemModule::is_have_item(boma, 0)));
        }
    }
    if weak.bare {
        WorkModule::unable_transition_term(boma, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_GUARD_ON);
        if StatusModule::status_kind(boma) == *FIGHTER_STATUS_KIND_GUARD_ON {
            StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_WAIT, false);
            did(entry, "bare", "");
        }
    }
    if weak.size > 0.0 {
        // Only from its usual size, so a mushroom still does what it does.
        let (usual, now) = (WorkModule::get_float(boma, *FIGHTER_INSTANCE_WORK_ID_FLOAT_INIT_SCALE), PostureModule::scale(boma));
        if usual > 0.0 && (now - usual).abs() < 0.001 {
            PostureModule::set_scale(boma, usual * weak.size, false);
            did(entry, "size", &format!(",\"from\":{now:.3},\"to\":{:.3}", PostureModule::scale(boma)));
        }
    }
    if weak.when.iter().all(|w| w.1 <= 0.0) {
        return;
    }
    let (mut power, mut taken) = (1.0, 1.0);
    for (i, &(n, less, more)) in weak.when.iter().enumerate() {
        if less <= 0.0 {
            continue;
        }
        let part = match WHEN[i] {
            "start" => (s.alive as f32 <= n) as i32 as f32,
            "over" => (damage >= n) as i32 as f32,
            "last" => (stocks == 1) as i32 as f32,
            "alone" => mates(entry).any(|e| STOCKS[e].load(Relaxed) == 0) as i32 as f32,
            "behind" => behind(entry) as i32 as f32,
            _ => (s.clock as f32 / n.max(1.0)).min(1.0),
        };
        power *= 1.0 + (less - 1.0) * part;
        taken *= 1.0 + (more - 1.0) * part;
        let on = if i == 5 { part >= 1.0 } else { part > 0.0 };
        if on != s.weaker[i] {
            s.weaker[i] = on;
            did(entry, "weaker", &format!(",\"when\":\"{}\",\"on\":{on}", WHEN[i]));
        }
    }
    AttackModule::set_power_mul_5th(boma, power);
    DamageModule::set_damage_mul_2nd(boma, taken);
}

/// Where the nearest opponent is, from here.
unsafe fn nearest(entry: usize, boma: *mut app::BattleObjectModuleAccessor) -> Option<(f32, f32)> {
    let (x, y) = (PostureModule::pos_x(boma), PostureModule::pos_y(boma));
    (0..8).filter(|&e| e != entry && STOCKS[e].load(Relaxed) > 0 && !mates(entry).any(|m| m == e)).filter_map(|e| {
        let id = app::Fighter::get_id_from_entry_id(e as i32);
        let other = if id == 0x50000000 { std::ptr::null_mut() } else { app::sv_battle_object::module_accessor(id) };
        if other.is_null() { None } else { Some((PostureModule::pos_x(other) - x, PostureModule::pos_y(other) - y)) }
    }).min_by(|a, b| a.0.hypot(a.1).total_cmp(&b.0.hypot(b.1)))
}

/// How every fighter plays, for telling a computer player with a weakness from one without: `{"t":"habit","e":entry,"frames":..,"near":the
/// average distance to the nearest opponent,"attacks":started}` for every ten seconds it was in.
unsafe fn habit(entry: usize, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    let Ok(mut all) = HABITS.lock() else { return };
    let (sum, frames, attacks, before) = &mut all[entry];
    let attack = [*FIGHTER_STATUS_KIND_ATTACK, *FIGHTER_STATUS_KIND_ATTACK_DASH, *FIGHTER_STATUS_KIND_ATTACK_S3, *FIGHTER_STATUS_KIND_ATTACK_HI3, *FIGHTER_STATUS_KIND_ATTACK_LW3,
                  *FIGHTER_STATUS_KIND_ATTACK_S4_START, *FIGHTER_STATUS_KIND_ATTACK_HI4_START, *FIGHTER_STATUS_KIND_ATTACK_LW4_START, *FIGHTER_STATUS_KIND_ATTACK_AIR, *FIGHTER_STATUS_KIND_CATCH,
                  *FIGHTER_STATUS_KIND_SPECIAL_N, *FIGHTER_STATUS_KIND_SPECIAL_S, *FIGHTER_STATUS_KIND_SPECIAL_HI, *FIGHTER_STATUS_KIND_SPECIAL_LW].contains(&status);
    *attacks += (attack && *before != status) as u32;
    *before = status;
    if let Some((dx, dy)) = nearest(entry, boma) {
        *sum += dx.hypot(dy);
        *frames += 1;
    }
    if *frames >= 600 {
        emit(format!("{{\"t\":\"habit\",\"n\":{},\"e\":{entry},\"frames\":{frames},\"near\":{:.1},\"attacks\":{attacks},\"meter\":{:.2}}}", FRAME.load(Relaxed), *sum / *frames as f32, gauge(entry).map_or(0.0, |g| *g)));
        (*sum, *frames, *attacks) = (0.0, 0, 0);
    }
}
static HABITS: Mutex<[(f32, u32, u32, i32); 8]> = Mutex::new([(0.0, 0, 0, -1); 8]);

/// On the ground and in no attack, dodge or hit.
unsafe fn at_ease(status: i32) -> bool {
    [*FIGHTER_STATUS_KIND_WAIT, *FIGHTER_STATUS_KIND_WALK, *FIGHTER_STATUS_KIND_WALK_BRAKE, *FIGHTER_STATUS_KIND_DASH, *FIGHTER_STATUS_KIND_RUN, *FIGHTER_STATUS_KIND_RUN_BRAKE,
     *FIGHTER_STATUS_KIND_TURN, *FIGHTER_STATUS_KIND_TURN_DASH, *FIGHTER_STATUS_KIND_TURN_RUN, *FIGHTER_STATUS_KIND_TURN_RUN_BRAKE, *FIGHTER_STATUS_KIND_SQUAT, *FIGHTER_STATUS_KIND_SQUAT_WAIT,
     *FIGHTER_STATUS_KIND_SQUAT_RV, *FIGHTER_STATUS_KIND_LANDING, *FIGHTER_STATUS_KIND_LANDING_LIGHT].contains(&status)
}

/// Runs from the nearest opponent within reach, as long as there is floor to run on. The game's own kind that keeps away (7) hardly does at level 9.
unsafe fn flee(entry: usize, reach: f32, s: &mut State, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    let (x, y) = (PostureModule::pos_x(boma), PostureModule::pos_y(boma));
    // Once it runs, it runs until it is well clear. Stopping at the edge of its reach, it came straight back (24 times in two minutes, December 23, 2026).
    let reach = if s.fleeing > 0 { reach * 2.5 } else { reach };
    let near = nearest(entry, boma).filter(|(dx, dy)| dx.abs() < reach && dy.abs() < reach);
    let Some((dx, _)) = near else {
        if s.fleeing > 0 {
            did(entry, "fled", &format!(",\"frames\":{}", s.fleeing));
            s.fleeing = 0;
        }
        return;
    };
    let away = if dx > 0.0 { -1.0 } else { 1.0 };
    if !at_ease(status) || StatusModule::situation_kind(boma) != *SITUATION_KIND_GROUND {
        return;
    }
    let floor = GroundModule::ray_check(boma, &smash::phx::Vector2f { x: x + away * 14.0, y: y + 6.0 }, &smash::phx::Vector2f { x: 0.0, y: -16.0 }, true);
    if floor == 0 {
        return; // cornered, so it fights
    }
    if s.fleeing == 0 {
        did(entry, "flee", &format!(",\"from\":{dx:.1}"));
    }
    s.fleeing += 1;
    let running = [*FIGHTER_STATUS_KIND_DASH, *FIGHTER_STATUS_KIND_TURN_DASH, *FIGHTER_STATUS_KIND_RUN].contains(&status) && PostureModule::lr(boma) == away;
    if !running {
        PostureModule::set_lr(boma, away);
        PostureModule::update_rot_y_lr(boma);
        StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_DASH, false);
    }
}

/// The game's own computer that taunts did it 5 times in two minutes (December 23, 2026), so the mod starts the taunt.
unsafe fn show(entry: usize, (seed, least, most): (u32, u32, u32), s: &mut State, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    if s.show_random == 0 {
        s.show_random = (seed.rotate_left(19) ^ (entry as u32 + 1).wrapping_mul(0x27D4_EB2F)).max(1);
        s.show_in = next(&mut s.show_random, least, most);
    }
    if status == *FIGHTER_STATUS_KIND_APPEAL {
        s.taunting += 1;
        return;
    }
    if s.taunting > 0 {
        did(entry, "taunted", &format!(",\"frames\":{},\"status\":{status}", s.taunting));
        s.taunting = 0;
    }
    if s.show_in > 0 {
        s.show_in -= 1;
    } else if at_ease(status) && StatusModule::situation_kind(boma) == *SITUATION_KIND_GROUND {
        StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_APPEAL, false);
        s.show_in = next(&mut s.show_random, least, most);
        did(entry, "taunt", &format!(",\"next\":{}", s.show_in));
    }
}

unsafe fn trip(entry: usize, (seed, least, most): (u32, u32, u32), s: &mut State, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    if s.trip_random == 0 {
        s.trip_random = (seed.rotate_left(7) ^ (entry as u32 + 1).wrapping_mul(0x85EB_CA6B)).max(1);
        s.trip_in = next(&mut s.trip_random, least, most);
    }
    if s.trip_in > 0 {
        s.trip_in -= 1;
    } else if [*FIGHTER_STATUS_KIND_WALK, *FIGHTER_STATUS_KIND_DASH, *FIGHTER_STATUS_KIND_RUN].contains(&status) && StatusModule::situation_kind(boma) == *SITUATION_KIND_GROUND {
        StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_SLIP, false);
        s.trip_in = next(&mut s.trip_random, least, most);
        did(entry, "trip", &format!(",\"next\":{}", s.trip_in));
    }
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
