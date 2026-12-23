//! Team-only items, how each knockout happened, downward hits and costumes: what the other games' runners also do.
//!
//! The runner says which team each port is on (`team <port 1-8> <0|1>`) and who owns an item (`owner <item kind> <0|1>`).
//! A fighter can then only take its own team's items and unowned ones, by hand, by catching or by touch, and a CPU no longer
//! picks the other team's items as the thing to go for. Reports:
//!   `{"t":"owners","teams":[..],"owners":[[kind,team],..],"knockback":[..]}` as the battle loads,
//!   `{"t":"pickup","n":frame,"e":entry,"kind":k,"how":"hand"|"use"|"attach"|"touch"}` for every item taken,
//!   `{"t":"refused",...}` the same, once an item and entry, when a take was stopped.
//! No marker ("CPU") or name is ever shown over a fighter, and no marker over an Assist Trophy's character.
//! Fixed offsets are 13.0.5's, found by reading the game's code (December 22, 2026).

use std::sync::atomic::{AtomicI32, AtomicU32, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

use skyline::hooks::InlineCtx;
use smash::app::{self, lua_bind::*};
use smash::lib::lua_const::*;

use crate::{emit, FRAME, KNOCKBACK};

/// (item module): looks for an item in reach, once a frame. The one found is at +0x40 (kind) and +0x48 (item).
const FIND_PICKABLE: usize = 0x4708b0;
/// (searcher, .., the fighter's module accessor, ..): takes the item the fighter reached for or caught.
const TAKE_ITEM: usize = 0x475530;
/// (item module, item, ..), how a take ends: held in hand, used at once (food), or worn.
const HAVE_ITEM: usize = 0x470b00;
const USE_ITEM: usize = 0x471740;
const ATTACH_ITEM: usize = 0x4737b0;
/// (fighter, message): a fighter touched an item that works on contact (mushrooms, stars, ..). The item is at +0x30 of the
/// message, and the handler sets +0x28 when it accepted it.
const TOUCH_ITEM: usize = 0x663c70;
/// Where a CPU's search for an item to go for adds up how much it wants one. x22 is the item in the CPUs' own list (its kind
/// at +4), x26 points at the CPU's state, whose first field is its fighter. The sum of w24 and w25 is compared with the
/// best so far, which fits in a signed byte.
const CPU_WANTS: usize = 0x2df014;

/// (fighter, show, ..): puts the marker over a fighter on or off, and the same for its name.
const SHOW_MARKER: usize = 0x62a960;
const SHOW_NAME: usize = 0x62ac30;
/// (out, has an owner, item): finds a free marker for an item, such as an Assist Trophy's character. `out` gets the display's
/// list at +0 and the marker's number at +8, or 0 and -1 when there is none, which every caller allows for.
const ITEM_MARKER: usize = 0x15b9df0;

const FREE: i32 = -1;

static TEAMS: [AtomicI32; 8] = [const { AtomicI32::new(FREE) }; 8];
static OWNERS: Mutex<Vec<(i32, i32)>> = Mutex::new(Vec::new());
/// The (entry, item kind) pairs spirits give, and the items given so far as (the item's ID, its team).
static GIFTS: Mutex<Vec<(i32, i32)>> = Mutex::new(Vec::new());
static GIVEN: Mutex<Vec<(u32, i32)>> = Mutex::new(Vec::new());
/// The module accessor of the fighter taking an item right now, or 0.
static CPU_SKIPS: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];
static TAKING: AtomicUsize = AtomicUsize::new(0);
/// The last refusal reported for each entry, as kind and frame.
static REFUSED: [AtomicU64; 8] = [const { AtomicU64::new(0) }; 8];
/// Per entry: how its last knockout happened (reason, mode, where it was from left to right), while it is out.
static DEATHS: Mutex<[(i32, i32, i32); 8]> = Mutex::new([(-1, 0, 0); 8]);

pub fn set_team(port: usize, team: i32) {
    if (1..=8).contains(&port) {
        TEAMS[port - 1].store(team, Relaxed);
    }
}

/// The item a port's spirit gives it (`gift <port> <item kind>`): only its own team may pick that one up.
pub fn set_gift(port: usize, kind: i32) {
    if let Ok(mut gifts) = GIFTS.lock() {
        gifts.push((port as i32 - 1, kind));
    }
}

/// A battle is loading: item IDs start over.
pub fn begin() {
    if let Ok(mut given) = GIVEN.lock() {
        given.clear();
    }
}

/// The entry's team, or -1.
pub fn team_of(entry: i32) -> i32 {
    if (0..8).contains(&entry) { TEAMS[entry as usize].load(Relaxed) } else { FREE }
}

pub fn set_owner(kind: i32, team: i32) {
    if let Ok(mut owners) = OWNERS.lock() {
        owners.retain(|(k, _)| *k != kind);
        owners.push((kind, team));
    }
}

pub fn clear() {
    for team in &TEAMS {
        team.store(FREE, Relaxed);
    }
    if let Ok(mut gifts) = GIFTS.lock() {
        gifts.clear();
    }
    if let Ok(mut owners) = OWNERS.lock() {
        owners.clear();
    }
    if let Ok(mut deaths) = DEATHS.lock() {
        *deaths = [(-1, 0, 0); 8];
    }
}

/// What the plugin holds for the battle that is loading, so the runner can check it.
pub fn report() {
    let teams: Vec<String> = TEAMS.iter().map(|t| t.load(Relaxed).to_string()).collect();
    let owners: Vec<String> = OWNERS.lock().map(|o| o.iter().map(|(k, t)| format!("[{k},{t}]")).collect()).unwrap_or_default();
    let knockback: Vec<String> = KNOCKBACK.iter().map(|k| format!("{:.4}", f32::from_bits(k.load(Relaxed)))).collect();
    emit(format!("{{\"t\":\"owners\",\"teams\":[{}],\"owners\":[{}],\"knockback\":[{}]}}", teams.join(","), owners.join(","), knockback.join(",")));
}

fn refuses(entry: i32, kind: i32) -> bool {
    if !(0..8).contains(&entry) {
        return false;
    }
    let team = TEAMS[entry as usize].load(Relaxed);
    let owner = OWNERS.lock().ok().and_then(|o| o.iter().find(|(k, _)| *k == kind).map(|(_, t)| *t)).unwrap_or(FREE);
    team != FREE && owner != FREE && owner != team
}

/// The same for one item, which may be the other team's because a spirit gave it.
unsafe fn refuses_item(entry: i32, item: usize) -> bool {
    if item == 0 || !(0..8).contains(&entry) {
        return false;
    }
    if crate::weak::leaves(entry as usize, kind_of(item)) {
        return true;
    }
    let (id, team) = (*((item + 8) as *const u32), TEAMS[entry as usize].load(Relaxed));
    let giver = GIVEN.lock().ok().and_then(|g| g.iter().find(|(i, _)| *i == id).map(|(_, t)| *t));
    match giver {
        Some(owner) => team != FREE && owner != team,
        None => refuses(entry, kind_of(item)),
    }
}

/// An item that came to a fighter without being taken: its spirit's, when it is the kind that spirit gives.
unsafe fn note_gift(module: usize, item: usize) {
    let boma = *((module + 8) as *const *mut app::BattleObjectModuleAccessor);
    let (entry, kind) = (entry_of(boma), kind_of(item));
    if !(0..8).contains(&entry) || kind < 0 || !GIFTS.lock().map(|g| g.contains(&(entry, kind))).unwrap_or(false) {
        return;
    }
    let id = *((item + 8) as *const u32);
    if let Ok(mut given) = GIVEN.lock() {
        if !given.iter().any(|(i, _)| *i == id) {
            given.push((id, TEAMS[entry as usize].load(Relaxed)));
            emit(format!("{{\"t\":\"gift\",\"n\":{},\"e\":{entry},\"kind\":{kind}}}", FRAME.load(Relaxed)));
        }
    }
}

unsafe fn entry_of(boma: *mut app::BattleObjectModuleAccessor) -> i32 {
    if boma.is_null() || app::utility::get_category(&mut *boma) != *BATTLE_OBJECT_CATEGORY_FIGHTER {
        return -1;
    }
    WorkModule::get_int(boma, *FIGHTER_INSTANCE_WORK_ID_INT_ENTRY_ID)
}

unsafe fn kind_of(item: usize) -> i32 {
    if item == 0 { -1 } else { *((item + 0xC) as *const i32) }
}

fn took(entry: i32, kind: i32, how: &str) {
    emit(format!("{{\"t\":\"pickup\",\"n\":{},\"e\":{entry},\"kind\":{kind},\"how\":\"{how}\"}}", FRAME.load(Relaxed)));
}

/// Reports a refusal, but not again for the same item within a second.
fn refused(entry: i32, kind: i32, how: &str) {
    let now = FRAME.load(Relaxed);
    let last = REFUSED[entry as usize].load(Relaxed);
    if last >> 48 != kind as u64 || now > (last & 0xFFFF_FFFF_FFFF) + 60 {
        emit(format!("{{\"t\":\"refused\",\"n\":{now},\"e\":{entry},\"kind\":{kind},\"how\":\"{how}\"}}"));
    }
    REFUSED[entry as usize].store((kind as u64) << 48 | now, Relaxed);
}

// ---------- items ----------

#[skyline::hook(offset = FIND_PICKABLE)]
unsafe fn on_find_pickable(module: usize) -> u64 {
    let ret = call_original!(module);
    let item = *((module + 0x48) as *const usize);
    if item != 0 {
        let entry = entry_of(*((module + 8) as *const *mut app::BattleObjectModuleAccessor));
        if refuses_item(entry, item) {
            // As when nothing is in reach, so the fighter attacks instead of bending down.
            *((module + 0x40) as *mut i32) = -1;
            *((module + 0x48) as *mut usize) = 0;
        }
    }
    ret
}

#[skyline::hook(offset = TAKE_ITEM)]
unsafe fn on_take(a0: u64, a1: u64, boma: usize, a3: u64, a4: u64, a5: u64, a6: u64, a7: u64, a8: u64) -> u64 {
    TAKING.store(boma, Relaxed);
    let ret = call_original!(a0, a1, boma, a3, a4, a5, a6, a7, a8);
    TAKING.store(0, Relaxed);
    ret
}

/// The entry taking an item through this module right now, or -1 for a fighter's own item (turnips, bombs, ..).
unsafe fn taker(module: usize) -> i32 {
    let boma = *((module + 8) as *const usize);
    if boma == 0 || TAKING.load(Relaxed) != boma {
        return -1;
    }
    entry_of(boma as *mut app::BattleObjectModuleAccessor)
}

unsafe fn gate(module: usize, item: usize, how: &str, take: impl FnOnce() -> u64) -> u64 {
    let (entry, kind) = (taker(module), kind_of(item));
    if entry < 0 {
        note_gift(module, item);
        return take();
    }
    if refuses_item(entry, item) {
        refused(entry, kind, how);
        return 0;
    }
    let ret = take();
    if ret & 1 != 0 {
        took(entry, kind, how);
    }
    ret
}

#[skyline::hook(offset = HAVE_ITEM)]
unsafe fn on_have(module: usize, item: usize, a2: u64, a3: u64, a4: u64, a5: u64, a6: u64) -> u64 {
    gate(module, item, "hand", || call_original!(module, item, a2, a3, a4, a5, a6))
}

#[skyline::hook(offset = USE_ITEM)]
unsafe fn on_use(module: usize, item: usize, a2: u64) -> u64 {
    gate(module, item, "use", || call_original!(module, item, a2))
}

#[skyline::hook(offset = ATTACH_ITEM)]
unsafe fn on_attach(module: usize, item: usize, a2: u64) -> u64 {
    gate(module, item, "attach", || call_original!(module, item, a2))
}

#[skyline::hook(offset = TOUCH_ITEM)]
unsafe fn on_touch(fighter: usize, message: usize) {
    let item = *((message + 0x30) as *const usize);
    let kind = kind_of(item);
    let entry = entry_of(app::sv_battle_object::module_accessor(*((fighter + 8) as *const u32)));
    if refuses_item(entry, item) {
        refused(entry, kind, "touch");
        return; // not accepted, so the item stays
    }
    let accepted = (message + 0x28) as *const u8;
    let before = *accepted;
    call_original!(fighter, message);
    if entry >= 0 && before == 0 && *accepted != 0 {
        took(entry, kind, "touch");
    }
}

// ---------- no markers over fighters and Assist Trophies ----------

#[skyline::hook(offset = SHOW_MARKER)]
unsafe fn on_show_marker(fighter: usize, _show: bool, how: bool) {
    call_original!(fighter, false, how)
}

#[skyline::hook(offset = SHOW_NAME)]
unsafe fn on_show_name(fighter: usize, _show: bool, how: bool) {
    call_original!(fighter, false, how)
}

#[skyline::hook(offset = ITEM_MARKER)]
unsafe fn on_item_marker(out: usize, _owned: bool, _item: usize) {
    *(out as *mut u64) = 0;
    *((out + 8) as *mut i32) = -1;
}

// ---------- what CPUs go for ----------

/// A CPU never wants an item it can't have: the other team's, one the other team was given, or one its weakness leaves alone. It goes on
/// as if the item weren't there. Reports the first one passed over by each fighter and every 600th: `{"t":"cpuskip",..}`.
#[skyline::hook(offset = CPU_WANTS, inline)]
unsafe fn on_cpu_wants(ctx: &mut InlineCtx) {
    let item = ctx.registers[22].x() as usize;
    let kind = *((item + 4) as *const i32);
    let entry = *((ctx.registers[19].x() as usize + 0x160) as *const i32); // the computer player's own number
    if !(0..8).contains(&entry) {
        return;
    }
    if crate::weak::leaves(entry as usize, kind) || refuses(entry, kind) || given_to_others(entry, item, kind) {
        ctx.registers[24].set_w(-200i32 as u32);
        ctx.registers[25].set_w(0);
        let times = CPU_SKIPS[entry as usize].fetch_add(1, Relaxed);
        if times % 600 == 0 {
            emit(format!("{{\"t\":\"cpuskip\",\"n\":{},\"e\":{entry},\"kind\":{kind},\"times\":{}}}", FRAME.load(Relaxed), times + 1));
        }
        return;
    }
    let more = crate::weak::hoards(entry as usize);
    let (one, two) = (ctx.registers[24].w() as i32, ctx.registers[25].w() as i32);
    if more > 0 && one + two > 0 {
        ctx.registers[24].set_w((one + more).min(100 - two) as u32); // the best so far is kept in a signed byte
    }
}

/// Whether this one item in the CPUs' list was given to somebody of the other team. Its number has to be somewhere in the first
/// words of the list's entry: until a battle has shown where, the first entry of such a kind is written down.
unsafe fn given_to_others(entry: i32, item: usize, kind: i32) -> bool {
    if !GIFTS.lock().map(|g| g.iter().any(|(_, k)| *k == kind)).unwrap_or(false) {
        return false;
    }
    let words: Vec<u32> = (0..6).map(|i| *((item + i * 4) as *const u32)).collect();
    let Ok(given) = GIVEN.lock() else { return false };
    let found = given.iter().find(|(id, _)| words.contains(id));
    if !GIVEN_SEEN.swap(true, Relaxed) {
        emit(format!("{{\"t\":\"cpugift\",\"kind\":{kind},\"found\":{},\"words\":{words:?},\"given\":{:?}}}", found.is_some(), given.iter().map(|g| g.0).collect::<Vec<_>>()));
    }
    let team = TEAMS[entry as usize].load(Relaxed);
    found.map(|(_, owner)| team != FREE && *owner != team).unwrap_or(false)
}
static GIVEN_SEEN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

// ---------- each frame ----------

/// What a fighter's row adds after its hit: costume, how it was knocked out (reason, mode and x; -1 while it is in), and
/// the upward speed of the launch it is in, in hundredths (0 when it isn't launched).
pub unsafe fn row(entry: usize, boma: *mut app::BattleObjectModuleAccessor) -> String {
    let (mut costume, mut speed) = (-1, 0);
    let mut deaths = DEATHS.lock().unwrap();
    if !boma.is_null() {
        costume = WorkModule::get_int(boma, *FIGHTER_INSTANCE_WORK_ID_INT_COLOR);
        if StatusModule::status_kind(boma) == *FIGHTER_STATUS_KIND_DEAD {
            deaths[entry] = (WorkModule::get_int(boma, *FIGHTER_INSTANCE_WORK_ID_INT_DEAD_REASON),
                             WorkModule::get_int(boma, *FIGHTER_INSTANCE_WORK_ID_INT_DEAD_MODE), PostureModule::pos_x(boma) as i32);
        } else {
            deaths[entry] = (-1, 0, 0);
        }
        speed = (KineticModule::get_sum_speed_y(boma, *KINETIC_ENERGY_RESERVE_ATTRIBUTE_DAMAGE) * 100.0) as i32;
    }
    let (reason, mode, x) = deaths[entry];
    format!("{costume},{reason},{mode},{x},{speed}")
}

pub fn install() {
    skyline::install_hooks!(on_find_pickable, on_take, on_have, on_use, on_attach, on_touch, on_cpu_wants, on_show_marker, on_show_name, on_item_marker);
}
