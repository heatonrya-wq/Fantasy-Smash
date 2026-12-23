//! Teams' own Pokémon and Assist Trophies: whoever opens a Poké Ball or an Assist Trophy gets one of its own team's.
//!
//! The runner lists what each team has and what nobody has: `summon <assist|pokemon> <0|1|spare> <item kind>..`. A group
//! (assist or pokemon) with no list keeps the game's own behaviour, and with neither, nothing here changes anything.
//!
//! How the game does it (13.0.5, read from its code on December 22, 2026). It picks the character before the ball exists:
//! once a frame the lottery (LOTTERY_UPDATE) fills a short queue for each group and loads what is in it, a new ball takes
//! the first loaded one with it (item +0x268), and opening the ball (OPEN) creates exactly that. Memory holds two loaded
//! assists and four Pokémon. So here:
//!   - the queue holds one pick for each team, both loaded, and stays full when a ball takes one (`on_consume`);
//!   - balls only appear while both picks are loaded and could come out, with no ball or pick of the group out already, so
//!     the opener's own is always ready and never out twice;
//!   - the opener's team decides at the opening. Nobody's ball goes to a team at random.
//! A pick the game won't let out for SPARE_AFTER frames, or that the item switch has off, is replaced by a random spare.
//!
//! Reports: `{"t":"summons","assist":[[..],[..],[spares]],"pokemon":[..]}` as the battle loads,
//! `{"t":"summon","n":frame,"e":entry or -1,"ball":item kind,"out":item kind or -1}` for every opening, with or without lists
//! (-1: nothing came out), `{"t":"pick",..}` for each pick drawn and `{"t":"blocked",..}` for one replaced by a spare.

use std::sync::atomic::{AtomicBool, AtomicI32, AtomicI64, AtomicU64, Ordering::Relaxed};
use std::sync::Mutex;

use skyline::hooks::InlineCtx;

use crate::{emit, entry_behind, item_manager, parity, text_base, FRAME};

const LOTTERY_UPDATE: usize = 0x15d99b0; // (lottery): once a frame, queues and loads the next characters
const DRAW: usize = 0x15bae00; // (lottery, lot, item mask, ..): a random kind from a lot (0, 6 and 7 are the balls' own), -1 for none
const CAN_APPEAR: usize = 0x15bb2b0; // (lottery, kind, .., content, checks its group, ..): whether the kind may appear now
const CONSUME: usize = 0x160be80; // (loader, queue entry): takes an entry off its queue and lets go of its files
/// Inline in create_item_by_lot, as an item is opened: x21 the item, w9 its kind (the lot), w10 its content, w19 its owner.
const OPEN: usize = 0x15c0e7c;
/// Inline, just after the content was created: w0 = 3 when it was.
const OPENED: usize = 0x15c0eb8;
const LOT: usize = 0x15bf1c0; // (kind) -> what a ball draws from: kinds from +0x10 to +0x18, 0x14 bytes each
const LOADER: usize = 0x52c4498; // pointer to the item loader's slot
const ITEM_MASK: usize = 0x52c44a0; // pointer to one bit for each item kind the battle allows
const RESOURCES: usize = 0x52c50f8; // pointer to the slot of what tracks file requests
const QUEUES: usize = 0x19528; // in the loader: two vectors, assists then Pokémon
const ENTRY: usize = 0x18; // {group, ball kind, content kind, .., request (u16 at 0x10), state (at 0x14)}

const TROPHY: i32 = 0;
const POKE_BALL: i32 = 6;
const MASTER_BALL: i32 = 7;
const NONE: i32 = -1;
/// Not drawn yet.
const UNDRAWN: i32 = -2;
/// How long both picks may wait for one the game won't let out before a spare takes its place.
const SPARE_AFTER: u64 = 900;
const NOBODY: i32 = 2;
const EMPTY_LOT: u32 = 0x7FFF_FFFF;

struct Group {
    /// Team 0's, team 1's and the spares.
    lists: Mutex<[Vec<i32>; 3]>,
    on: AtomicBool,
    /// Each team's next one, loaded and waiting.
    picks: [AtomicI32; 2],
    /// Whether the team's pick came out, so the next one has to be drawn.
    used: [AtomicBool; 2],
    turn: [AtomicU64; 2],
    waited: AtomicU64,
}

const fn group() -> Group {
    Group { lists: Mutex::new([Vec::new(), Vec::new(), Vec::new()]), on: AtomicBool::new(false),
            picks: [AtomicI32::new(UNDRAWN), AtomicI32::new(UNDRAWN)], used: [AtomicBool::new(false), AtomicBool::new(false)],
            turn: [AtomicU64::new(0), AtomicU64::new(0)], waited: AtomicU64::new(0) }
}

/// Assists, then Pokémon: the loader's order.
static GROUPS: [Group; 2] = [group(), group()];
static CONSUMING: AtomicBool = AtomicBool::new(false);
/// Test scripts only (`summon test`): draw each list in order, to see every character, and report every hit by one.
static TESTING: AtomicBool = AtomicBool::new(false);
/// Whether `report_lots` ran this battle (tests).
static REPORTED: AtomicU64 = AtomicU64::new(0);
/// The opening going on: entry and ball kind in the upper half, what should come out in the lower. -1 for none.
static OPENING: AtomicI64 = AtomicI64::new(-1);

/// The group a ball belongs to.
fn group_of(ball: i32) -> Option<usize> {
    match ball {
        TROPHY => Some(0),
        POKE_BALL | MASTER_BALL => Some(1),
        _ => None,
    }
}

fn on(ball: i32) -> Option<usize> {
    group_of(ball).filter(|g| GROUPS[*g].on.load(Relaxed))
}

/// `summon <assist|pokemon> <0|1|spare> <kind>..`, or `summon test`.
pub fn command(args: &[&str]) {
    if args.first() == Some(&"test") {
        TESTING.store(true, Relaxed);
        return;
    }
    let group = match args.first() {
        Some(&"assist") => &GROUPS[0],
        Some(&"pokemon") => &GROUPS[1],
        _ => return,
    };
    let list = match args.get(1) {
        Some(&"0") => 0,
        Some(&"1") => 1,
        Some(&"spare") => 2,
        _ => return,
    };
    if let Ok(mut lists) = group.lists.lock() {
        lists[list] = args[2..].iter().filter_map(|x| x.parse().ok()).filter(|k| (0..0x1B0).contains(k)).collect();
        group.on.store(lists.iter().any(|l| !l.is_empty()), Relaxed);
    }
}

pub fn clear() {
    for group in &GROUPS {
        if let Ok(mut lists) = group.lists.lock() {
            *lists = [Vec::new(), Vec::new(), Vec::new()];
        }
        group.on.store(false, Relaxed);
    }
    TESTING.store(false, Relaxed);
    restart();
}

fn restart() {
    REPORTED.store(0, Relaxed);
    for group in &GROUPS {
        for team in 0..2 {
            group.picks[team].store(UNDRAWN, Relaxed);
            group.used[team].store(false, Relaxed);
            group.turn[team].store(0, Relaxed);
        }
        group.waited.store(0, Relaxed);
    }
}

/// A battle loads: says what the plugin holds, and draws afresh.
pub fn report() {
    restart();
    let text = |g: usize| {
        let lists = GROUPS[g].lists.lock().map(|l| l.clone()).unwrap_or_default();
        lists.iter().map(|l| format!("[{}]", l.iter().map(|k| k.to_string()).collect::<Vec<_>>().join(","))).collect::<Vec<_>>().join(",")
    };
    emit(format!("{{\"t\":\"summons\",\"assist\":[{}],\"pokemon\":[{}]}}", text(0), text(1)));
}

// ---------- what the game holds ----------

unsafe fn read<T: Copy>(addr: usize) -> T {
    *(addr as *const T)
}

/// The object a singleton's slot holds, given where the game keeps the pointer to the slot. 0 when there is none.
unsafe fn singleton(pointer: usize) -> usize {
    let slot: usize = read(text_base() + pointer);
    if slot == 0 { 0 } else { read(slot) }
}

unsafe fn queue(loader: usize, group: usize) -> (usize, usize) {
    let at = loader + QUEUES + group * 0x18;
    let (first, end): (usize, usize) = (read(at), read(at + 8));
    (first, if first == 0 { 0 } else { (end - first) / ENTRY })
}

/// The queue entry that holds a kind, or 0.
unsafe fn entry_of(loader: usize, group: usize, kind: i32) -> usize {
    let (first, count) = queue(loader, group);
    (0..count).map(|i| first + i * ENTRY).find(|e| read::<i32>(e + 8) == kind).unwrap_or(0)
}

/// Whether an entry's files are in memory, as the game itself tells.
unsafe fn loaded(entry: usize) -> bool {
    match read::<i32>(entry + 0x14) {
        1 => false,
        2 => {
            let files = singleton(RESOURCES);
            let (count, size): (u64, u64) = (read::<u64>(files + 0x450) & 0xFFFF_FFFF, read(files + 0x448));
            let (start, data): (u64, usize) = (read(files + 0x458), read(files + 0x468));
            let request: u16 = read(entry + 0x10);
            size == 0 || !(0..count).any(|i| {
                let at = data + ((start + i) % size) as usize * 0x10;
                read::<i32>(at + 4) == 0 && read::<u16>(at + 8) == request
            })
        }
        _ => true,
    }
}

unsafe fn allowed(kind: i32) -> bool {
    let mask: usize = read(text_base() + ITEM_MASK);
    mask != 0 && (0..0x1B0).contains(&kind) && read::<u32>(mask + kind as usize / 32 * 4) >> (kind % 32) & 1 != 0
}

/// How many of a kind are out.
unsafe fn out(kind: i32) -> u64 {
    let counts: usize = read(item_manager() as usize + 0x58);
    if kind < 0 || counts == 0 { 0 } else { read(counts + kind as usize * 8) }
}

unsafe fn ball_out(group: usize) -> bool {
    if group == 0 { out(TROPHY) > 0 } else { out(POKE_BALL) + out(MASTER_BALL) > 0 }
}

unsafe fn can_appear(lottery: usize, kind: i32) -> bool {
    let check: extern "C" fn(usize, i32, i32, i32, u32, u32) -> u32 = std::mem::transmute(text_base() + CAN_APPEAR);
    check(lottery, kind, -1, -1, 1, 0) & 1 != 0
}

/// Whether everything is in place for a new ball: both teams' picks loaded, and nothing of the group out.
unsafe fn waiting(group: usize) -> bool {
    let loader = singleton(LOADER);
    loader != 0 && !item_manager().is_null() && !ball_out(group) && (0..2).all(|t| {
        let pick = GROUPS[group].picks[t].load(Relaxed);
        let entry = if pick >= 0 { entry_of(loader, group, pick) } else { 0 };
        !GROUPS[group].used[t].load(Relaxed) && out(pick) == 0 && (pick == NONE || entry != 0 && loaded(entry))
    })
}

// ---------- drawing ----------

fn random(below: usize) -> usize {
    static STATE: AtomicU64 = AtomicU64::new(0);
    let ticks: u64;
    unsafe { core::arch::asm!("mrs {}, cntpct_el0", out(reg) ticks, options(nomem, nostack)) };
    let mut z = STATE.fetch_add(0x9E37_79B9_7F4A_7C15, Relaxed) ^ ticks.rotate_left(32);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    ((z ^ (z >> 31)) % below as u64) as usize
}

/// Draws a team's next one. A pick the battle doesn't have, or one that was `refused`, gives way to a spare.
unsafe fn draw(group: usize, team: usize, refused: i32) {
    let held = &GROUPS[group];
    let Ok(lists) = held.lists.lock() else { return };
    let own = &lists[team];
    let turn = held.turn[team].fetch_add(1, Relaxed) as usize;
    let mut pick = match own.len() {
        0 => NONE,
        n if TESTING.load(Relaxed) => own[turn % n],
        n => own[random(n)],
    };
    if refused != NONE || !allowed(pick) {
        let why = if refused != NONE { "refused" } else { "off" };
        let blocked = if refused != NONE { refused } else { pick };
        let other = held.picks[1 - team].load(Relaxed);
        let spares: Vec<i32> = lists[NOBODY as usize].iter().copied().filter(|k| *k != refused && *k != other && allowed(*k)).collect();
        pick = if spares.is_empty() { NONE } else { spares[random(spares.len())] };
        if blocked != NONE {
            emit(format!("{{\"t\":\"blocked\",\"n\":{},\"team\":{team},\"kind\":{blocked},\"why\":\"{why}\",\"spare\":{pick}}}", FRAME.load(Relaxed)));
        }
    }
    held.picks[team].store(pick, Relaxed);
    held.used[team].store(false, Relaxed);
    emit(format!("{{\"t\":\"pick\",\"n\":{},\"team\":{team},\"kind\":{pick}}}", FRAME.load(Relaxed)));
}

unsafe fn drop_entry(loader: usize, entry: usize) {
    let consume: extern "C" fn(usize, usize) = std::mem::transmute(text_base() + CONSUME);
    CONSUMING.store(true, Relaxed);
    consume(loader, entry);
    CONSUMING.store(false, Relaxed);
}

/// For test scripts, once a battle: every kind the game's own balls draw from, and those of them this battle can't have.
unsafe fn report_lots() {
    let table: extern "C" fn(i32) -> usize = std::mem::transmute(text_base() + LOT);
    for ball in [TROPHY, POKE_BALL] {
        let lot = table(ball);
        if lot == 0 {
            continue;
        }
        let (first, end): (usize, usize) = (read(lot + 0x10), read(lot + 0x18));
        let kinds: Vec<i32> = (0..(end - first) / 0x14).map(|i| read(first + i * 0x14)).collect();
        let off: Vec<i32> = kinds.iter().copied().filter(|k| !allowed(*k)).collect();
        emit(format!("{{\"t\":\"lot\",\"ball\":{ball},\"kinds\":{kinds:?},\"off\":{off:?}}}"));
    }
}

/// Once a frame, before the game fills its queues: draws the picks that are due and clears the queue of anything else.
unsafe fn tick(lottery: usize) {
    let loader = singleton(LOADER);
    if loader == 0 || item_manager().is_null() {
        return;
    }
    if TESTING.load(Relaxed) && REPORTED.swap(FRAME.load(Relaxed) + 1, Relaxed) == 0 {
        report_lots();
    }
    for (g, group) in GROUPS.iter().enumerate() {
        if !group.on.load(Relaxed) {
            continue;
        }
        for team in 0..2 {
            let pick = group.picks[team].load(Relaxed);
            if pick == UNDRAWN || group.used[team].load(Relaxed) && out(pick) == 0 && !ball_out(g) {
                draw(g, team, NONE);
            }
        }
        // One team's pick that is also waiting for the other (a spare drawn twice) can't happen: `draw` skips it.
        let (first, count) = queue(loader, g);
        if let Some(entry) = (0..count).map(|i| first + i * ENTRY).find(|e| {
            let kind = read::<i32>(e + 8);
            loaded(*e) && (0..2).all(|t| group.picks[t].load(Relaxed) != kind)
        }) {
            drop_entry(loader, entry);
        }
        // Both wait: either could come out, or one is held back. What holds it back usually passes (a Smash Ball, a Final
        // Smash); a spare takes over from one that stays held back.
        let blocked = if waiting(g) {
            (0..2).find(|t| { let k = group.picks[*t].load(Relaxed); k >= 0 && !can_appear(lottery, k) })
        } else {
            None
        };
        match blocked {
            Some(team) if group.waited.fetch_add(1, Relaxed) >= SPARE_AFTER => {
                group.waited.store(0, Relaxed);
                draw(g, team, group.picks[team].load(Relaxed));
            }
            Some(_) => {}
            None => group.waited.store(0, Relaxed),
        }
    }
}

/// For test scripts: a Pokémon, an assist or a part of one hit a fighter.
pub fn note_hit(kind: i32, by: i32, victim: i32) {
    if TESTING.load(Relaxed) && (0xA6..0x160).contains(&kind) {
        emit(format!("{{\"t\":\"summonhit\",\"n\":{},\"kind\":{kind},\"by\":{by},\"victim\":{victim}}}", FRAME.load(Relaxed)));
    }
}

// ---------- hooks ----------

#[skyline::hook(offset = LOTTERY_UPDATE)]
unsafe fn on_lottery_update(lottery: usize) -> u64 {
    tick(lottery);
    call_original!(lottery)
}

#[skyline::hook(offset = DRAW)]
unsafe fn on_draw(lottery: usize, lot: i32, mask: usize, a3: u64) -> u64 {
    let Some(g) = on(lot) else { return call_original!(lottery, lot, mask, a3) };
    let loader = singleton(LOADER);
    if lot == MASTER_BALL || loader == 0 {
        return u64::MAX;
    }
    (0..2).map(|t| GROUPS[g].picks[t].load(Relaxed)).find(|k| *k >= 0 && entry_of(loader, g, *k) == 0).map_or(u64::MAX, |k| k as u64)
}

#[skyline::hook(offset = CAN_APPEAR)]
unsafe fn on_can_appear(lottery: usize, kind: i32, a2: u64, content: u64, a4: u64, a5: u64) -> u64 {
    if let Some(g) = on(kind) {
        if kind == MASTER_BALL || !waiting(g) || (0..2).any(|t| { let k = GROUPS[g].picks[t].load(Relaxed); k >= 0 && !can_appear(lottery, k) }) {
            return 0;
        }
    }
    call_original!(lottery, kind, a2, content, a4, a5)
}

/// A new ball would take its content off the queue. With teams' picks both stay, loaded for whoever opens it.
#[skyline::hook(offset = CONSUME)]
unsafe fn on_consume(loader: usize, entry: usize) {
    if entry != 0 && !CONSUMING.load(Relaxed) {
        let group: i32 = read(entry);
        if (0..2).contains(&group) && GROUPS[group as usize].on.load(Relaxed) {
            return;
        }
    }
    call_original!(loader, entry)
}

#[skyline::hook(offset = OPEN, inline)]
unsafe fn on_open(ctx: &mut InlineCtx) {
    let (ball, mut content) = (ctx.registers[9].w() as i32, ctx.registers[10].w() as i32);
    let Some(g) = group_of(ball) else { return };
    let entry = entry_behind(ctx.registers[19].w());
    if GROUPS[g].on.load(Relaxed) {
        let team = match parity::team_of(entry) {
            t @ 0..=1 => t as usize,
            _ => random(2),
        };
        let pick = GROUPS[g].picks[team].load(Relaxed);
        let loader = singleton(LOADER);
        let ready = pick >= 0 && loader != 0 && out(pick) == 0 && !GROUPS[g].used[team].load(Relaxed) && {
            let queued = entry_of(loader, g, pick);
            queued != 0 && loaded(queued)
        };
        // Not ready can only be a ball from outside the usual way (out of a crate, kept in a pocket): nothing comes out.
        content = if ready { pick } else { NONE };
        ctx.registers[10].set_w(content as u32);
        if ready {
            GROUPS[g].used[team].store(true, Relaxed);
        } else {
            ctx.registers[9].set_w(EMPTY_LOT);
        }
    }
    // A bad trainer's Pokémon is an opponent's from its first frame, as if that one had opened the ball.
    if let Some(to) = if content == NONE { None } else { crate::weak::trained_for(entry) } {
        let id = smash::app::Fighter::get_id_from_entry_id(to as i32);
        if id != 0x50000000 {
            ctx.registers[19].set_w(id);
        }
    }
    OPENING.store((entry as i64 & 0xFFFF) << 48 | (ball as i64) << 32 | content as u32 as i64, Relaxed);
}

#[skyline::hook(offset = OPENED, inline)]
unsafe fn on_opened(ctx: &mut InlineCtx) {
    let opening = OPENING.swap(-1, Relaxed);
    if opening == -1 {
        return;
    }
    let (entry, ball, content) = ((opening >> 48) as i16, (opening >> 32) as u16, opening as i32);
    // The game's own count says what is out, so this isn't only what was asked for.
    let came = if ctx.registers[0].w() == 3 && out(content) > 0 { content } else { NONE };
    emit(format!("{{\"t\":\"summon\",\"n\":{},\"e\":{entry},\"ball\":{ball},\"out\":{came},\"asked\":{content}}}", FRAME.load(Relaxed)));
}

pub fn install() {
    skyline::install_hooks!(on_lottery_update, on_draw, on_can_appear, on_consume, on_open, on_opened);
}
