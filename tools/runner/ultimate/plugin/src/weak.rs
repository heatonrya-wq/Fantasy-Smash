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
//! - `weak <port> naive`: only for tests. Its computer doesn't know what it can't do (mind.rs) and presses for it as before.
//! - `weak <port> cant <kind>..`: never starts those moves (KINDS). The game itself holds them back: `forbid`.
//! - `weak <port> pony <seed>`: one special move, drawn anew each stock, and no other attack. The mod starts it near an opponent.
//! - `weak <port> right`: turns to the right as an attack begins.
//! - `weak <port> wanted`: every opponent's computer player goes for this one.
//! - `weak <port> heals <share>`: who hits it gets that share of the damage back.
//! - `weak <port> mourned <percent>`: its teammates take damage when it loses a stock.
//! - `weak <port> gift`: whoever knocks it out has a full Final Smash meter.
//! - `weak <port> shrink <less>`: that much smaller with every stock it lost.
//! - `weak <port> hiccup <seed> <at least> <at most>`: jumps by itself, every so many frames.
//! - `weak <port> stink <reach> <factor>`: teammates that near do `factor` times the damage.
//! - `weak <port> trainer`: what comes out of its Poké Balls and Assist Trophies belongs to an opponent.
//! - `weak <port> crush <seed> <factor>`: `factor` times the damage to one opponent, drawn once a battle.
//!
//! Reports `{"t":"weak set","fighters":[[entry,strengths worked in,[what else]],..]}` once, at the battle's first frame, and
//! `{"t":"weak","n":frame,"e":entry,"what":..}` for each thing one of them did, so the runner knows it was no fault.

use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU64, AtomicUsize, Ordering::Relaxed};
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
    cant: u32, // a bit for each of KINDS
    pony: u32,
    right: bool,
    wanted: bool,
    heals: f32,
    mourned: f32,
    gift: bool,
    shrink: f32,
    hiccup: (u32, u32, u32),
    stink: (f32, f32),
    trainer: bool,
    crush: (u32, f32),
}

const WHEN: [&str; 6] = ["start", "over", "last", "alone", "behind", "late"];

const NONE: Weak = Weak { poison: (0.0, 0), sleep: (0, 0, 0, 0), drop: 0.0, jumps: 0, mates: 0.0, bag: 0.0, from: [0.0; 3], bleed: (0.0, 0.0, 0, 0),
    trip: (0, 0, 0), grief: 0.0, when: [(0.0, 0.0, 0.0); 6], hands: false, peace: false, balls: [-1; 4], size: 0.0,
    mind: 0, grudge: 0, daze: (0, 0, 0, 0), show: (0, 0, 0), bare: false, flee: 0.0,
    cant: 0, pony: 0, right: false, wanted: false, heals: 0.0, mourned: 0.0, gift: false, shrink: 0.0, hiccup: (0, 0, 0), stink: (0.0, 0.0),
    trainer: false, crush: (0, 0.0) };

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
    taunt: usize, // which of TAUNTS
    fleeing: u32, // frames it has been running from somebody
    met: bool, // its Final Smash meter was held at zero in this battle
    smashing: bool,
    forbidden: u32, // the kinds of moves held back now
    before: i32, // its status the frame before, and whether it was in the air
    aloft: bool,
    pony_random: u32,
    only: i32, // the special it has this stock
    trick_in: u32,
    idle: u32, // frames it has stood still, and whether we send it to an opponent
    going: bool,
    crush: i32,
    mourned: i32, // stocks of others it paid for
    small: f32, // the size it was given
    hiccup_random: u32,
    hiccup_in: u32,
    stunk: bool,
    hunting: i32,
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
    mind_set: false, enemy: -1, grudge: 0, daze_random: 0, daze_in: 0, dazed: 0, rank: -1, show_random: 0, show_in: 0, taunting: 0, taunt: 0, fleeing: 0, met: false, smashing: false,
    forbidden: 0, before: -1, aloft: false, pony_random: 0, only: -1, trick_in: 0, idle: 0, going: false, crush: -1, mourned: 0, small: 0.0, hiccup_random: 0, hiccup_in: 0, stunk: false, hunting: -1,
    owed: (0.0, 0.0, 0) };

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
        LOST_AT[entry].store(FRAME.load(Relaxed), Relaxed);
    }
}

/// When each lost its last stock and when each last knocked somebody out, 0 for never or already paid for.
static LOST_AT: [AtomicU64; 8] = [const { AtomicU64::new(0) }; 8];
static BEAT_AT: [AtomicU64; 8] = [const { AtomicU64::new(0) }; 8];
static BEATS: [AtomicI32; 8] = [const { AtomicI32::new(-1) }; 8];

/// Called every frame of a battle with how many a fighter has knocked out, after `stocks` of everyone the frame before.
pub unsafe fn beat(entry: usize, count: i64) {
    let now = FRAME.load(Relaxed);
    let before = BEATS[entry].swap(count as i32, Relaxed);
    if before >= 0 && count as i32 > before {
        BEAT_AT[entry].store(now, Relaxed);
    }
    let fresh = |at: u64| at != 0 && now <= at + 30;
    if !fresh(BEAT_AT[entry].load(Relaxed)) {
        return;
    }
    let Some(gift) = (0..8).find(|&e| e != entry && fresh(LOST_AT[e].load(Relaxed)) && !mates(entry).any(|m| m == e) && WEAK.lock().map_or(false, |w| w[e].gift)) else { return };
    BEAT_AT[entry].store(0, Relaxed);
    LOST_AT[gift].store(0, Relaxed);
    if let Some(meter) = gauge(entry) {
        let was = std::mem::replace(&mut *meter, 100.0);
        did(gift, "gift", &format!(",\"to\":{entry},\"was\":{was:.2}"));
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
    for own in &TRAINERS {
        own.store(false, Relaxed);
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
    crate::mind::clear();
    if let Ok(mut rates) = RATES.lock() {
        for own in rates.iter_mut() {
            own.clear();
        }
    }
    begin();
}

/// A battle is loading.
pub fn begin() {
    crate::mind::begin();
    if let Ok(mut state) = STATE.lock() {
        *state = [FRESH; 8];
    }
    if let Ok(mut all) = METERS.lock() {
        *all = [(0.0, 0.0, 0, false); 8];
    }
    if let Ok(mut all) = HABITS.lock() {
        *all = [HABIT; 8];
    }
    for scale in &SIZES {
        scale.store(-1000, Relaxed);
    }
    for e in 0..8 {
        let _ = PEACE[e].compare_exchange(2, 1, Relaxed, Relaxed);
        STOCKS[e].store(-1, Relaxed);
        LOST[e].store(0, Relaxed);
        LOST_AT[e].store(0, Relaxed);
        BEAT_AT[e].store(0, Relaxed);
        BEATS[e].store(-1, Relaxed);
        SMASHED[e].store(0, Relaxed);
        FULL[e].store(false, Relaxed);
        WAITING[e].0.store(0, Relaxed);
        WAITING[e].1.store(-1, Relaxed);
        WAITING[e].2.store(0, Relaxed);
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
        "naive" => crate::mind::naive(port - 1),
        "cant" => for word in args.iter().skip(2) {
            match KINDS.iter().position(|k| k == word) {
                Some(i) => weak.cant |= 1 << i,
                None => crate::log(format!("unknown kind of move {word}")),
            }
        },
        "pony" => weak.pony = whole(2).max(1),
        "right" => weak.right = true,
        "wanted" => weak.wanted = true,
        "heals" => weak.heals = float(2).clamp(0.0, 5.0),
        "mourned" => weak.mourned = float(2).clamp(0.0, 300.0),
        "gift" => weak.gift = true,
        "shrink" => weak.shrink = float(2).clamp(0.0, 0.9),
        "hiccup" => weak.hiccup = (whole(2), whole(3).max(1), whole(4).max(whole(3)).max(1)),
        "stink" => weak.stink = (float(2).clamp(0.0, 500.0), float(3).clamp(0.0, 20.0)),
        "trainer" => {
            weak.trainer = true;
            TRAINERS[port - 1].store(true, Relaxed);
        }
        "crush" => weak.crush = (whole(2), float(3).clamp(0.0, 20.0)),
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
    if now >= 100.0 && !FULL[entry].swap(now >= 100.0, Relaxed) {
        emit(format!("{{\"t\":\"full\",\"n\":{},\"e\":{entry}}}", FRAME.load(Relaxed)));
    } else if now < 100.0 {
        FULL[entry].store(false, Relaxed);
    }
    let started = smashing && !*on;
    if smashing != std::mem::replace(on, smashing) {
        emit(format!("{{\"t\":\"final\",\"n\":{},\"e\":{entry},\"on\":{}}}", FRAME.load(Relaxed), smashing as u8));
    }
    if smashing {
        SMASHED[entry].store(FRAME.load(Relaxed), Relaxed);
    }
    *finals += started as u32;
    if started || (*most > 0.0 && *most >= *said * 1.1) {
        *said = *most;
        emit(format!("{{\"t\":\"meter\",\"n\":{},\"e\":{entry},\"most\":{most:.2},\"finals\":{finals}}}", FRAME.load(Relaxed)));
    }
}
/// When each was last in its Final Smash, whether its meter is full, and since when it has been out after losing a stock with one waiting.
static SMASHED: [AtomicU64; 8] = [const { AtomicU64::new(0) }; 8];
static FULL: [AtomicBool; 8] = [const { AtomicBool::new(false) }; 8];
static WAITING: [(AtomicU64, AtomicI32, AtomicU64); 8] = [const { (AtomicU64::new(0), AtomicI32::new(-1), AtomicU64::new(0)) }; 8];

/// Whether a Final Smash that waited, or a full meter, is still there after its fighter lost a stock:
/// `{"t":"full lost","e":entry,"kept":0 or 1}` once it is back, or at once when that was its last.
unsafe fn waiting(entry: usize, stocks: i64, playing: bool, boma: *mut app::BattleObjectModuleAccessor) {
    let (had, before, fell) = &WAITING[entry];
    let now = FRAME.load(Relaxed);
    let has = gauge(entry).map_or(false, |g| *g >= 100.0) || WorkModule::is_flag(boma, *FIGHTER_INSTANCE_WORK_ID_FLAG_FINAL);
    let say = |kept: bool| emit(format!("{{\"t\":\"full lost\",\"n\":{now},\"e\":{entry},\"kept\":{}}}", kept as u8));
    let last = before.swap(stocks as i32, Relaxed);
    // The game may take it away some frames before the stock.
    if (stocks as i32) < last && had.load(Relaxed) != 0 && now <= had.load(Relaxed) + 120 && SMASHED[entry].load(Relaxed) < had.load(Relaxed) {
        if stocks > 0 { fell.store(now, Relaxed) } else { say(false) }
        had.store(0, Relaxed);
    }
    if playing && fell.load(Relaxed) != 0 {
        fell.store(0, Relaxed);
        say(has);
    }
    if has {
        had.store(now, Relaxed);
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

/// What a hit of this frame loses again on the next, in hundredths of a percent, 0 or below: damage we take back shows a frame late,
/// and who did it would be credited with all of it.
static LESS: [AtomicI32; 8] = [const { AtomicI32::new(0) }; 8];
pub fn less(entry: usize) -> f32 {
    LESS[entry].load(Relaxed) as f32 / 100.0
}

/// What each fighter really has, once a battle.
pub fn report(count: usize) {
    let Ok(weak) = WEAK.lock() else { return };
    let rows: Vec<String> = (0..count.min(8)).map(|e| {
        let (w, mut what) = (&weak[e], Vec::new());
        for (on, name) in [(w.poison.1 > 0, "poison"), (w.sleep.3 > 0, "sleep"), (w.drop > 0.0, "drop"), (w.jumps > 0, "jumps"), (w.mates > 0.0, "mates"),
                           (w.bag > 0.0, "bag"), (w.from.iter().any(|f| *f > 0.0), "from"), (w.bleed.3 > 0, "bleed"), (w.trip.2 > 0, "trip"),
                           (w.grief > 0.0, "grief"), (w.when.iter().any(|x| x.1 > 0.0), "when"), (w.hands, "hands"), (w.peace, "peace"),
                           (w.balls[0] >= 0, "balls"), (w.size > 0.0, "size"),
                           (w.mind > 0, "mind"), (w.grudge > 0, "grudge"), (w.daze.3 > 0, "daze"), (w.show.2 > 0, "show"), (w.bare, "bare"), (w.flee > 0.0, "flee"), (hoards(e) > 0, "hoard"),
                           (w.cant > 0, "cant"), (w.pony > 0, "pony"), (w.right, "right"), (w.wanted, "wanted"), (w.heals > 0.0, "heals"), (w.mourned > 0.0, "mourned"),
                           (w.gift, "gift"), (w.shrink > 0.0, "shrink"), (w.hiccup.2 > 0, "hiccup"), (w.stink.0 > 0.0, "stink"), (w.trainer, "trainer"), (w.crush.1 > 0.0, "crush")] {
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
    LESS[entry].store(0, Relaxed);
    meter(entry, boma);
    size(entry, boma);
    let (Ok(all), Ok(mut state)) = (WEAK.lock(), STATE.lock()) else { return false };
    let (weak, s) = (&all[entry], &mut state[entry]);
    let status = StatusModule::status_kind(boma);
    let out = stocks <= 0 || [*FIGHTER_STATUS_KIND_DEAD, *FIGHTER_STATUS_KIND_STANDBY, *FIGHTER_STATUS_KIND_REBIRTH].contains(&status);
    let damage = DamageModule::damage(boma, 0);
    let held = weak.cant | if weak.pony > 0 && s.only >= 0 { ATTACKS & !(1 << s.only) } else { 0 } | if weak.bare { crate::mind::SHIELD } else { 0 }
        | if crate::SWAPPERS.contains(&app::utility::get_kind(&mut *boma)) { crate::mind::LW } else { 0 }
        // No Double Jump: only the jump in the air is held back.
        | if weak.jumps == 1 && StatusModule::situation_kind(boma) == *SITUATION_KIND_AIR { crate::mind::JUMP } else { 0 };
    crate::mind::hold(entry, held);
    waiting(entry, stocks, go && !out, boma);
    if !go || out {
        s.damage = damage;
        (s.slept, s.alive, s.bleeding) = (0, 0, 0);
        s.owed = (0.0, 0.0, 0);
        s.before = status;
        s.stunk = false;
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
    let kind = if status != s.before { kind_of(status, s.aloft) } else { 0 };
    moves(entry, weak, s, kind, boma);
    crate::mind::reels(entry, [*FIGHTER_STATUS_KIND_DAMAGE_FLY, *FIGHTER_STATUS_KIND_DAMAGE_FLY_ROLL, *FIGHTER_STATUS_KIND_DAMAGE_FLY_METEOR, *FIGHTER_STATUS_KIND_DAMAGE_FLY_REFLECT_LR,
        *FIGHTER_STATUS_KIND_DAMAGE_FLY_REFLECT_U, *FIGHTER_STATUS_KIND_DAMAGE_FLY_REFLECT_D, *FIGHTER_STATUS_KIND_DAMAGE_AIR, *FIGHTER_STATUS_KIND_DAMAGE_FALL].contains(&status));
    crate::mind::watch(entry, held, StatusModule::situation_kind(boma) == *SITUATION_KIND_AIR, boma);
    habit(entry, status, kind, boma);
    let stink = stench(entry, &all, s, boma);
    always(entry, weak, s, stocks, damage, stink, boma);
    // Its opponents' computers, not its own: whoever is wanted is somebody else's weakness.
    let hunted = (0..8).find(|&e| e != entry && all[e].wanted && STOCKS[e].load(Relaxed) > 0 && !mates(entry).any(|m| m == e));
    if weak.mind > 0 || weak.grudge > 0 || weak.daze.3 > 0 || hunted.is_some() {
        think(entry, weak, s, hunted);
    }
    s.before = status;
    s.aloft = StatusModule::situation_kind(boma) == *SITUATION_KIND_AIR;
    let (by, item, at) = HITS.try_lock().map(|h| h[entry]).unwrap_or((-1, false, 0));
    let by = if at != 0 && FRAME.load(Relaxed) <= at + HIT_FRAMES { by } else { -1 };
    if rose > 0.05 && (0..8).contains(&by) && by as usize != entry {
        // A hit by somebody in a Final Smash, or up to two seconds after: what it sent off may still be flying, and so may an ordinary hit.
        let ago = FRAME.load(Relaxed) - SMASHED[by as usize].load(Relaxed);
        if SMASHED[by as usize].load(Relaxed) != 0 && ago <= 120 {
            emit(format!("{{\"t\":\"final hit\",\"n\":{},\"e\":{by},\"to\":{entry},\"hit\":{rose:.2},\"item\":{},\"ago\":{ago}}}", FRAME.load(Relaxed), item as u8));
        }
    }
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
            if all[other].crush.1 > 0.0 && admires(other, all[other].crush.0) == entry as i32 {
                add(other, "crush", all[other].crush.1, format!(",\"to\":{entry}"));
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
        s.owe(all_more.max(0.0), 0.0);
        LESS[entry].store((all_more.min(0.0) * 100.0) as i32, Relaxed);
        if weak.heals > 0.0 && (0..8).contains(&by) && by as usize != entry {
            let id = app::Fighter::get_id_from_entry_id(by);
            let other = if id == 0x50000000 { std::ptr::null_mut() } else { app::sv_battle_object::module_accessor(id) };
            if !other.is_null() {
                let (had, back) = (DamageModule::damage(other, 0), ((rose + all_more) * weak.heals).max(0.0));
                DamageModule::heal(other, -back.min(had), 0);
                did(entry, "heals", &format!(",\"by\":{by},\"hit\":{:.2},\"had\":{had:.2},\"has\":{:.2}", rose + all_more, DamageModule::damage(other, 0)));
            }
        }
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
    if s.forbidden & 1 << 5 != 0 && s.forbidden & 1 << 9 == 0 {
        approach(entry, s, status, boma);
    }
    if weak.pony > 0 {
        trick(entry, s, status, boma);
    }
    if weak.hiccup.2 > 0 {
        hiccup(entry, weak.hiccup, s, status, boma);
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
    if quiet {
        // Each teammate's stocks count from its own percent, so two that are mourned add up.
        let due: Vec<(i32, f32)> = mates(entry).filter(|&e| all[e].mourned > 0.0).map(|e| (LOST[e].load(Relaxed), all[e].mourned)).collect();
        let lost: i32 = due.iter().map(|d| d.0).sum();
        if lost > s.mourned {
            s.mourned += 1;
            let hurt = due.iter().map(|d| d.1).fold(0.0, f32::max);
            DamageModule::add_damage(boma, hurt, 0);
            s.owe(0.0, hurt);
            did(entry, "mourns", &format!(",\"more\":{hurt:.0}"));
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

unsafe fn think(entry: usize, weak: &Weak, s: &mut State, hunted: Option<usize>) {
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
    } else if let Some(e) = hunted {
        *((ai + AI_TARGET) as *mut i32) = e as i32;
        if s.hunting != e as i32 {
            did(entry, "hunts", &format!(",\"to\":{e}"));
        }
    }
    s.hunting = hunted.map_or(-1, |e| e as i32);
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
unsafe fn always(entry: usize, weak: &Weak, s: &mut State, stocks: i64, damage: f32, stink: f32, boma: *mut app::BattleObjectModuleAccessor) {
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
    if weak.shrink > 0.0 {
        let usual = WorkModule::get_float(boma, *FIGHTER_INSTANCE_WORK_ID_FLOAT_INIT_SCALE);
        let (now, want) = (PostureModule::scale(boma), usual * (1.0 - weak.shrink * LOST[entry].load(Relaxed) as f32).max(0.3));
        // As with `size`: only from its usual size or the one it was given, so a mushroom still does what it does.
        if usual > 0.0 && (now - want).abs() > 0.001 && ((now - usual).abs() < 0.001 || (now - s.small).abs() < 0.001) {
            PostureModule::set_scale(boma, want, false);
            s.small = want;
            did(entry, "shrink", &format!(",\"from\":{now:.3},\"to\":{:.3}", PostureModule::scale(boma)));
        }
    }
    if weak.when.iter().all(|w| w.1 <= 0.0) && stink == 1.0 && !s.stunk {
        return;
    }
    s.stunk = stink != 1.0;
    let (mut power, mut taken) = (stink, 1.0);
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
    others(entry, boma).min_by(|a, b| a.0.hypot(a.1).total_cmp(&b.0.hypot(b.1)))
}

/// Where its opponents are, seen from a fighter.
unsafe fn others(entry: usize, boma: *mut app::BattleObjectModuleAccessor) -> impl Iterator<Item = (f32, f32)> {
    let (x, y) = (PostureModule::pos_x(boma), PostureModule::pos_y(boma));
    (0..8).filter(move |&e| e != entry && STOCKS[e].load(Relaxed) > 0 && !mates(entry).any(|m| m == e)).filter_map(move |e| {
        let id = app::Fighter::get_id_from_entry_id(e as i32);
        let other = if id == 0x50000000 { std::ptr::null_mut() } else { app::sv_battle_object::module_accessor(id) };
        if other.is_null() { None } else { Some((PostureModule::pos_x(other) - x, PostureModule::pos_y(other) - y)) }
    })
}

/// The kinds of moves a fighter can be kept from, as the runner names them. The last is every attack that is none of the others.
pub const KINDS: [&str; 15] = ["n", "s", "hi", "lw", "airhi", "jump", "ledge", "air", "smash", "dash", "dodge", "tilt", "tech", "grab", "other"];
const AIR_HI: u32 = 1 << 4;
/// Every attack: what a fighter with one special goes without.
const ATTACKS: u32 = 0b0110_1001_1000_1111;
/// Those that turn a fighter who can only attack to the right.
const SWINGS: u32 = 0b0100_1001_1001_1111;

/// The kind of move that begins with a status, as a bit of KINDS. 0 for none.
unsafe fn kind_of(status: i32, aloft: bool) -> u32 {
    let is = |list: &[i32]| list.contains(&status);
    if status == *FIGHTER_STATUS_KIND_SPECIAL_HI {
        return 1 << 2 | if aloft { AIR_HI } else { 0 };
    }
    let kind = if is(&[*FIGHTER_STATUS_KIND_SPECIAL_N]) { 0 } else if is(&[*FIGHTER_STATUS_KIND_SPECIAL_S]) { 1 } else if is(&[*FIGHTER_STATUS_KIND_SPECIAL_LW]) { 3 }
        else if is(&[*FIGHTER_STATUS_KIND_JUMP_SQUAT, *FIGHTER_STATUS_KIND_JUMP_AERIAL, *FIGHTER_STATUS_KIND_WALL_JUMP, *FIGHTER_STATUS_KIND_TREAD_JUMP]) { 5 }
        else if is(&[*FIGHTER_STATUS_KIND_CLIFF_CATCH_MOVE]) { 6 }
        else if is(&[*FIGHTER_STATUS_KIND_ATTACK_AIR]) { 7 }
        else if is(&[*FIGHTER_STATUS_KIND_ATTACK_S4_START, *FIGHTER_STATUS_KIND_ATTACK_HI4_START, *FIGHTER_STATUS_KIND_ATTACK_LW4_START]) { 8 }
        else if is(&[*FIGHTER_STATUS_KIND_DASH, *FIGHTER_STATUS_KIND_TURN_DASH, *FIGHTER_STATUS_KIND_RUN]) { 9 }
        else if is(&[*FIGHTER_STATUS_KIND_ESCAPE, *FIGHTER_STATUS_KIND_ESCAPE_F, *FIGHTER_STATUS_KIND_ESCAPE_B, *FIGHTER_STATUS_KIND_ESCAPE_AIR, *FIGHTER_STATUS_KIND_CLIFF_ESCAPE]) { 10 }
        else if is(&[*FIGHTER_STATUS_KIND_ATTACK, *FIGHTER_STATUS_KIND_ATTACK_S3, *FIGHTER_STATUS_KIND_ATTACK_HI3, *FIGHTER_STATUS_KIND_ATTACK_LW3]) { 11 }
        else if is(&[*FIGHTER_STATUS_KIND_PASSIVE, *FIGHTER_STATUS_KIND_PASSIVE_FB, *FIGHTER_STATUS_KIND_PASSIVE_WALL, *FIGHTER_STATUS_KIND_PASSIVE_WALL_JUMP, *FIGHTER_STATUS_KIND_PASSIVE_CEIL]) { 12 }
        else if is(&[*FIGHTER_STATUS_KIND_CATCH, *FIGHTER_STATUS_KIND_CATCH_DASH, *FIGHTER_STATUS_KIND_CATCH_TURN]) { 13 }
        else if is(&[*FIGHTER_STATUS_KIND_ATTACK_DASH, *FIGHTER_STATUS_KIND_CLIFF_ATTACK, *FIGHTER_STATUS_KIND_ITEM_SWING, *FIGHTER_STATUS_KIND_ITEM_SWING_S3, *FIGHTER_STATUS_KIND_ITEM_SWING_S4,
                     *FIGHTER_STATUS_KIND_ITEM_SWING_DASH]) { 14 }
        else { return 0 };
    1 << kind
}

/// What the game asks about before a kind of move may begin.
unsafe fn terms(kind: usize) -> Vec<i32> {
    match KINDS[kind] {
        "n" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_N, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_N_COMMAND, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_N2_COMMAND],
        "s" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_S, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_S_COMMAND],
        "hi" | "airhi" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_HI, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_HI_COMMAND, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_COMMAND_623NB],
        "lw" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_LW, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_SPECIAL_LW_COMMAND],
        "jump" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_JUMP_SQUAT, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_JUMP_SQUAT_BUTTON,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_JUMP_AERIAL, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_JUMP_AERIAL_BUTTON,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_FLY, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_FLY_BUTTON, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_FLY_NEXT,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_TREAD_JUMP, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_TREAD_JUMP_BUTTON, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_TREAD_JUMP_NO_TRIGGER,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_WALL_JUMP, *FIGHTER_STATUS_TRANSITION_TERM_ID_PASSIVE_WALL_JUMP, *FIGHTER_STATUS_TRANSITION_TERM_ID_PASSIVE_WALL_JUMP_BUTTON,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_CLIFF_JUMP, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_CLIFF_JUMP_BUTTON,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ITEM_SHOOT_JUMP, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ITEM_SHOOT_JUMP_BUTTON],
        "ledge" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CLIFF_CATCH],
        "air" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_AIR],
        "smash" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_S4_START, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_HI4_START, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_LW4_START],
        "dash" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_DASH, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_TURN_DASH, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_TURN_DASH_DASH,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_DASH_TO_RUN, *FIGHTER_STATUS_TRANSITION_TERM_ID_RUN],
        "dodge" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ESCAPE, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ESCAPE_F, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ESCAPE_B,
                        *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ESCAPE_AIR, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_CLIFF_ESCAPE],
        "tilt" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_100, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_S3,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_HI3, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_LW3, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_COMMAND1],
        "tech" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_PASSIVE, *FIGHTER_STATUS_TRANSITION_TERM_ID_PASSIVE_FB, *FIGHTER_STATUS_TRANSITION_TERM_ID_PASSIVE_WALL,
                       *FIGHTER_STATUS_TRANSITION_TERM_ID_PASSIVE_WALL_JUMP, *FIGHTER_STATUS_TRANSITION_TERM_ID_PASSIVE_WALL_JUMP_BUTTON, *FIGHTER_STATUS_TRANSITION_TERM_ID_PASSIVE_CEIL],
        "grab" => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_CATCH, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_CATCH_DASH, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_CATCH_TURN],
        _ => vec![*FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ATTACK_DASH, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_CLIFF_ATTACK, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ITEM_SWING,
                  *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ITEM_SWING_3, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ITEM_SWING_4, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ITEM_SWING_BAT_4,
                  *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ITEM_SWING_DASH, *FIGHTER_STATUS_TRANSITION_TERM_ID_CONT_ITEM_SHOOT],
    }
}

/// Before a move the game reads one byte for it (0x4e4c90, 13.0.5): bit 0 or 1 lets it begin, and any of three others (0x38) holds it back
/// whatever the rest says. The last of the three (0x20, "forbid_indivi") has its own switch, so what the game allows and forbids stays its own.
unsafe fn forbid(kinds: u32, on: bool, boma: *mut app::BattleObjectModuleAccessor) {
    for term in (0..KINDS.len()).filter(|k| kinds >> k & 1 != 0).flat_map(|k| terms(k)).filter(|t| *t >= 0) {
        if on {
            WorkModule::enable_transition_term_forbid_indivi(boma, term);
        } else {
            WorkModule::unable_transition_term_forbid_indivi(boma, term);
        }
    }
}

/// Moves it can't start, and which way it faces as one starts. `kind` is the kind that began on this frame.
unsafe fn moves(entry: usize, weak: &Weak, s: &mut State, kind: u32, boma: *mut app::BattleObjectModuleAccessor) {
    if weak.pony > 0 && s.alive == 1 {
        if s.pony_random == 0 {
            s.pony_random = (weak.pony.rotate_left(23) ^ (entry as u32 + 1).wrapping_mul(0x1656_67B1)).max(1);
        }
        // Never the same one twice in a row.
        s.only = if s.only < 0 { next(&mut s.pony_random, 0, 3) as i32 } else { (s.only + next(&mut s.pony_random, 1, 3) as i32) % 4 };
        did(entry, "pony", &format!(",\"only\":\"{}\"", KINDS[s.only as usize]));
    }
    if weak.cant != 0 || weak.pony > 0 {
        let aloft = StatusModule::situation_kind(boma) == *SITUATION_KIND_AIR;
        let mut held = weak.cant | if weak.pony > 0 && s.only >= 0 { ATTACKS & !(1 << s.only) } else { 0 };
        if held & AIR_HI != 0 && !aloft {
            held &= !AIR_HI;
        }
        forbid(s.forbidden & !held, false, boma);
        // Every frame: the game takes such marks away as a move ends.
        forbid(held, true, boma);
        if held & 1 << 6 != 0 && WorkModule::get_int(boma, *FIGHTER_INSTANCE_WORK_ID_INT_CLIFF_NO_CATCH_FRAME) < 3 {
            WorkModule::set_int(boma, 3, *FIGHTER_INSTANCE_WORK_ID_INT_CLIFF_NO_CATCH_FRAME);
        }
        // Must never happen, so the log says when it does.
        if kind & held & s.forbidden != 0 {
            // One dodge in two matches got past the mark (December 23, 2026): it ends on its first frame.
            let status = StatusModule::status_kind(boma);
            let ground = StatusModule::situation_kind(boma) == *SITUATION_KIND_GROUND;
            if ground || aloft {
                StatusModule::change_status_request(boma, if ground { *FIGHTER_STATUS_KIND_WAIT } else { *FIGHTER_STATUS_KIND_FALL }, false);
            }
            did(entry, "broke", &format!(",\"kind\":\"{}\",\"status\":{status}", KINDS[(kind & held & s.forbidden).trailing_zeros() as usize]));
        }
        s.forbidden = held;
    }
    if weak.right && kind & SWINGS != 0 && PostureModule::lr(boma) < 0.0 {
        PostureModule::set_lr(boma, 1.0);
        PostureModule::update_rot_y_lr(boma);
        did(entry, "right", &format!(",\"kind\":\"{}\"", KINDS[kind.trailing_zeros() as usize]));
    }
}

/// Whose Pokémon and trophies belong to an opponent. Apart from the rest: a ball opens in the middle of what `frame` asks of the game.
static TRAINERS: [AtomicBool; 8] = [const { AtomicBool::new(false) }; 8];

/// Who gets what comes out of a ball this fighter opened, when it isn't the fighter: the first opponent still in.
pub fn trained_for(entry: i32) -> Option<usize> {
    if !(0..8).contains(&entry) || !TRAINERS[entry as usize].load(Relaxed) {
        return None;
    }
    let entry = entry as usize;
    let to = (0..8).find(|&e| e != entry && STOCKS[e].load(Relaxed) > 0 && !mates(entry).any(|m| m == e))?;
    did(entry, "trainer", &format!(",\"to\":{to}"));
    Some(to)
}

/// The opponent a fighter goes easy on, from the match's seed. Always the same in a battle: everyone in it is known from its first frame.
fn admires(entry: usize, seed: u32) -> i32 {
    let others: Vec<usize> = (0..8).filter(|&e| e != entry && STOCKS[e].load(Relaxed) >= 0 && !mates(entry).any(|m| m == e)).collect();
    if others.is_empty() {
        return -1;
    }
    let mut random = (seed.rotate_left(27) ^ (entry as u32 + 1).wrapping_mul(0x9E37_79B1)).max(1);
    next(&mut random, 0, 6);
    others[next(&mut random, 0, others.len() as u32 - 1) as usize] as i32
}

/// What the smell of teammates nearby leaves of a fighter's damage.
unsafe fn stench(entry: usize, all: &[Weak; 8], s: &State, boma: *mut app::BattleObjectModuleAccessor) -> f32 {
    let mut left = 1.0;
    for mate in mates(entry).filter(|&e| all[e].stink.0 > 0.0 && STOCKS[e].load(Relaxed) > 0) {
        let id = app::Fighter::get_id_from_entry_id(mate as i32);
        let other = if id == 0x50000000 { std::ptr::null_mut() } else { app::sv_battle_object::module_accessor(id) };
        if !other.is_null() && (PostureModule::pos_x(other) - PostureModule::pos_x(boma)).hypot(PostureModule::pos_y(other) - PostureModule::pos_y(boma)) < all[mate].stink.0 {
            left *= all[mate].stink.1;
        }
    }
    if (left != 1.0) != s.stunk {
        did(entry, "stink", &format!(",\"on\":{}", left != 1.0));
    }
    left
}

/// A computer that can't jump stood still for up to ten seconds with everyone far away (December 23, 2026). After a second of
/// that it goes to the nearest opponent on its level, while there is floor ahead.
unsafe fn approach(entry: usize, s: &mut State, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    s.idle = if status == *FIGHTER_STATUS_KIND_WAIT { s.idle + 1 } else if status == *FIGHTER_STATUS_KIND_DASH && s.going { s.idle } else { 0 };
    if s.idle < 60 {
        s.going = false;
        return;
    }
    if status != *FIGHTER_STATUS_KIND_WAIT {
        return;
    }
    let near = others(entry, boma).filter(|(dx, dy)| dx.abs() > 25.0 && dy.abs() < 15.0).min_by(|a, b| a.0.abs().total_cmp(&b.0.abs()));
    let Some((dx, _)) = near else { return };
    let (x, y, way) = (PostureModule::pos_x(boma), PostureModule::pos_y(boma), if dx < 0.0 { -1.0 } else { 1.0 });
    if GroundModule::ray_check(boma, &smash::phx::Vector2f { x: x + way * 20.0, y: y + 6.0 }, &smash::phx::Vector2f { x: 0.0, y: -16.0 }, true) == 0 {
        return;
    }
    if !s.going {
        did(entry, "goes", &format!(",\"after\":{},\"to\":{dx:.0}", s.idle));
    }
    s.going = true;
    PostureModule::set_lr(boma, way);
    PostureModule::update_rot_y_lr(boma);
    StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_DASH, false);
}

/// How near an opponent has to be for the one trick, and how long it waits in between.
const TRICK_REACH: (f32, f32) = (45.0, 25.0);
const TRICK_WAIT: (u32, u32) = (40, 100);

/// The computer hardly ever picks one certain special: with only that one left it didn't attack once in its first 57 seconds
/// (December 23, 2026). So the mod starts it, towards an opponent close by.
unsafe fn trick(entry: usize, s: &mut State, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    if s.trick_in > 0 {
        s.trick_in -= 1;
        return;
    }
    if s.only < 0 || !at_ease(status) || StatusModule::situation_kind(boma) != *SITUATION_KIND_GROUND {
        return;
    }
    let Some((dx, _)) = nearest(entry, boma).filter(|(dx, dy)| dx.abs() < TRICK_REACH.0 && dy.abs() < TRICK_REACH.1) else { return };
    PostureModule::set_lr(boma, if dx < 0.0 { -1.0 } else { 1.0 });
    PostureModule::update_rot_y_lr(boma);
    let special = [*FIGHTER_STATUS_KIND_SPECIAL_N, *FIGHTER_STATUS_KIND_SPECIAL_S, *FIGHTER_STATUS_KIND_SPECIAL_HI, *FIGHTER_STATUS_KIND_SPECIAL_LW][s.only as usize];
    StatusModule::change_status_request(boma, special, false);
    s.trick_in = next(&mut s.pony_random, TRICK_WAIT.0, TRICK_WAIT.1);
    did(entry, "trick", "");
}

unsafe fn hiccup(entry: usize, (seed, least, most): (u32, u32, u32), s: &mut State, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    if s.hiccup_random == 0 {
        s.hiccup_random = (seed.rotate_left(3) ^ (entry as u32 + 1).wrapping_mul(0xCC9E_2D51)).max(1);
        s.hiccup_in = next(&mut s.hiccup_random, least, most);
    }
    if s.hiccup_in > 0 {
        s.hiccup_in -= 1;
    } else if at_ease(status) && StatusModule::situation_kind(boma) == *SITUATION_KIND_GROUND {
        StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_JUMP_SQUAT, false);
        s.hiccup_in = next(&mut s.hiccup_random, least, most);
        did(entry, "hiccup", &format!(",\"next\":{}", s.hiccup_in));
    }
}

/// How a fighter played for ten seconds.
#[derive(Clone, Copy)]
struct Habit {
    sum: f32,
    frames: u32,
    did: [u32; KINDS.len()],
    left: u32, // attacks that faced left on their second frame
    swung: bool,
    still: u32, // frames it has stood there doing nothing, and the longest such time
    most: u32,
}
const HABIT: Habit = Habit { sum: 0.0, frames: 0, did: [0; KINDS.len()], left: 0, swung: false, still: 0, most: 0 };
static HABITS: Mutex<[Habit; 8]> = Mutex::new([HABIT; 8]);

/// How every fighter plays, for telling a computer player with a weakness from one without: `{"t":"habit","e":entry,"frames":..,"near":the
/// average distance to the nearest opponent,"attacks":started,"did":[how many of each of KINDS],"left":attacks to the left,"still":the most
/// frames it stood without doing anything}` for every ten seconds it was in.
unsafe fn habit(entry: usize, status: i32, kind: u32, boma: *mut app::BattleObjectModuleAccessor) {
    let Ok(mut all) = HABITS.lock() else { return };
    let h = &mut all[entry];
    if std::mem::replace(&mut h.swung, kind & SWINGS != 0) && PostureModule::lr(boma) < 0.0 {
        h.left += 1;
    }
    for (i, n) in h.did.iter_mut().enumerate() {
        *n += kind >> i & 1;
    }
    h.still = if status == *FIGHTER_STATUS_KIND_WAIT { h.still + 1 } else { 0 };
    h.most = h.most.max(h.still);
    if let Some((dx, dy)) = nearest(entry, boma) {
        h.sum += dx.hypot(dy);
        h.frames += 1;
    }
    if h.frames >= 600 {
        // An up special in the air counts as one attack, not two.
        let attacks: u32 = (0..KINDS.len()).filter(|i| ATTACKS >> i & 1 != 0).map(|i| h.did[i]).sum();
        emit(format!("{{\"t\":\"habit\",\"n\":{},\"e\":{entry},\"frames\":{},\"near\":{:.1},\"attacks\":{attacks},\"did\":{:?},\"left\":{},\"still\":{},{},\"meter\":{:.2}}}",
                     FRAME.load(Relaxed), h.frames, h.sum / h.frames as f32, h.did, h.left, h.most, crate::mind::tried(entry), gauge(entry).map_or(0.0, |g| *g)));
        *h = Habit { still: h.still, swung: h.swung, ..HABIT };
    }
}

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

/// The three taunts of every fighter, facing right and left, and the longest one may last.
const TAUNTS: [[&str; 2]; 3] = [["appeal_hi_r", "appeal_hi_l"], ["appeal_s_r", "appeal_s_l"], ["appeal_lw_r", "appeal_lw_l"]];
const TAUNT_MOST: u32 = 240;

/// The game's own computer that taunts did it 5 times in two minutes (December 23, 2026), so the mod starts the taunt.
unsafe fn show(entry: usize, (seed, least, most): (u32, u32, u32), s: &mut State, status: i32, boma: *mut app::BattleObjectModuleAccessor) {
    if s.show_random == 0 {
        s.show_random = (seed.rotate_left(19) ^ (entry as u32 + 1).wrapping_mul(0x27D4_EB2F)).max(1);
        s.show_in = next(&mut s.show_random, least, most);
    }
    if status == *FIGHTER_STATUS_KIND_APPEAL {
        s.taunting += 1;
        // The game picks the animation before a taunt. Without one it never ended until a hit (34 seconds once, December 23, 2026).
        let kind = if PostureModule::lr(boma) < 0.0 { TAUNTS[s.taunt][1] } else { TAUNTS[s.taunt][0] };
        if s.taunting == 1 && MotionModule::motion_kind(boma) != smash::hash40(kind) {
            MotionModule::change_motion(boma, smash::phx::Hash40::new(kind), 0.0, 1.0, false, 0.0, false, false);
        }
        if s.taunting >= TAUNT_MOST || (s.taunting > 5 && MotionModule::is_end(boma)) {
            StatusModule::change_status_request(boma, *FIGHTER_STATUS_KIND_WAIT, false);
        }
        return;
    }
    if s.taunting > 0 {
        did(entry, "taunted", &format!(",\"frames\":{},\"status\":{status}", s.taunting));
        s.taunting = 0;
    }
    if s.show_in > 0 {
        s.show_in -= 1;
    } else if at_ease(status) && StatusModule::situation_kind(boma) == *SITUATION_KIND_GROUND {
        s.taunt = next(&mut s.show_random, 0, 2) as usize;
        WorkModule::set_int64(boma, smash::hash40(TAUNTS[s.taunt][0]), *FIGHTER_STATUS_APPEAL_WORK_INT_MOTION_KIND_R);
        WorkModule::set_int64(boma, smash::hash40(TAUNTS[s.taunt][1]), *FIGHTER_STATUS_APPEAL_WORK_INT_MOTION_KIND_L);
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
