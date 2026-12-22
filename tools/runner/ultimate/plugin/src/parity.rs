//! Team-only items, how each knockout happened, downward hits and costumes: what the other games' runners also do.
//!
//! The runner says which team each port is on (`team <port 1-8> <0|1>`) and who owns an item (`owner <item kind> <0|1>`).
//! A fighter can then only take its own team's items and unowned ones, by hand, by catching or by touch, and a CPU no longer
//! picks the other team's items as the thing to go for. Reports:
//!   `{"t":"owners","teams":[..],"owners":[[kind,team],..],"knockback":[..]}` as the battle loads,
//!   `{"t":"pickup","n":frame,"e":entry,"kind":k,"how":"hand"|"use"|"attach"|"touch"}` for every item taken,
//!   `{"t":"refused",...}` the same, once an item and entry, when a take was stopped.
//! Fixed offsets are 13.0.5's, found by reading the game's code (December 22, 2026).

use std::sync::atomic::{AtomicI32, AtomicU32, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

use smash::app::{self, lua_bind::*};
use smash::lib::lua_const::*;

use crate::{emit, readable, FRAME, KNOCKBACK};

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
/// (the CPUs' list of items to go for, position, distance out, what): the nearest one, or null.
const NEAREST_ITEM: usize = 0x2fa770;
const LIST_LEN: usize = 10;
const LIST_STRIDE: usize = 0x50;
const LIST_COUNT: usize = 0x320;
const LIST_SIZE: usize = 0x340;

const NONE: u32 = 0x50000000;
const FREE: i32 = -1;

static TEAMS: [AtomicI32; 8] = [const { AtomicI32::new(FREE) }; 8];
static OWNERS: Mutex<Vec<(i32, i32)>> = Mutex::new(Vec::new());
/// The module accessor of the fighter taking an item right now, or 0.
static TAKING: AtomicUsize = AtomicUsize::new(0);
/// The last refusal reported for each entry, as kind and frame.
static REFUSED: [AtomicU64; 8] = [const { AtomicU64::new(0) }; 8];
static CPU_SKIPS: AtomicU32 = AtomicU32::new(0);
/// Per entry: how its last knockout happened (reason, mode, where it was from left to right), while it is out.
static DEATHS: Mutex<[(i32, i32, i32); 8]> = Mutex::new([(-1, 0, 0); 8]);

pub fn set_team(port: usize, team: i32) {
    if (1..=8).contains(&port) {
        TEAMS[port - 1].store(team, Relaxed);
    }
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
    if let Ok(mut owners) = OWNERS.lock() {
        owners.clear();
    }
    if let Ok(mut deaths) = DEATHS.lock() {
        *deaths = [(-1, 0, 0); 8];
    }
    CPU_SKIPS.store(0, Relaxed);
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
        if refuses(entry, *((module + 0x40) as *const i32)) {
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
        return take();
    }
    if refuses(entry, kind) {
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
    let kind = kind_of(*((message + 0x30) as *const usize));
    let entry = entry_of(app::sv_battle_object::module_accessor(*((fighter + 8) as *const u32)));
    if refuses(entry, kind) {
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

// ---------- what CPUs go for ----------

/// The entry of the CPU asking: the position handed over sits in its own state (+0x80 or +0x90), whose +0x10 is the fighter.
unsafe fn asker(position: usize) -> i32 {
    for back in [0x80, 0x90] {
        let state = position - back;
        if !readable(state, 0x18) {
            continue;
        }
        let object = *((state + 0x10) as *const usize);
        if object == 0 || object & 7 != 0 || !readable(object, 0x10) {
            continue;
        }
        let id = *((object + 8) as *const u32);
        for entry in 0..8 {
            if TEAMS[entry as usize].load(Relaxed) != FREE && id != NONE && app::Fighter::get_id_from_entry_id(entry) == id {
                return entry;
            }
        }
    }
    -1
}

#[skyline::hook(offset = NEAREST_ITEM)]
unsafe fn on_nearest(list: usize, position: usize, distance: usize, what: u64) -> usize {
    let entry = if OWNERS.lock().map(|o| o.is_empty()).unwrap_or(true) { -1 } else { asker(position) };
    if entry < 0 {
        return call_original!(list, position, distance, what);
    }
    let mut copy = [0u64; LIST_SIZE / 8];
    let own = copy.as_mut_ptr() as usize;
    std::ptr::copy_nonoverlapping(list as *const u8, own as *mut u8, LIST_SIZE);
    let mut hidden = 0;
    for i in 0..LIST_LEN {
        let slot = own + i * LIST_STRIDE;
        if *((slot + 0xC) as *const u16) == 0 {
            continue;
        }
        let boma = app::sv_battle_object::module_accessor(*(slot as *const u32));
        if !boma.is_null() && refuses(entry, app::utility::get_kind(&mut *boma)) {
            *((slot + 0xC) as *mut u16) = 0;
            hidden += 1;
        }
    }
    if hidden > 0 {
        *((own + LIST_COUNT) as *mut i32) -= hidden;
        let skips = CPU_SKIPS.fetch_add(1, Relaxed);
        if skips % 600 == 0 {
            emit(format!("{{\"t\":\"cpuskip\",\"n\":{},\"e\":{entry},\"hidden\":{hidden},\"times\":{}}}", FRAME.load(Relaxed), skips + 1));
        }
    }
    let found = call_original!(own, position, distance, what);
    if (own..own + LIST_COUNT).contains(&found) { list + (found - own) } else { found }
}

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
    skyline::install_hooks!(on_find_pickable, on_take, on_have, on_use, on_attach, on_touch, on_nearest);
}
