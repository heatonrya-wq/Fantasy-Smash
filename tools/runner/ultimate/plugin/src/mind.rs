//! What a computer player knows it can't do, so it never picks a move that is held back (Ryan, December 23, 2026). All of it only touches the
//! game's own computer: a person's fighter keeps every button, and the move itself is held back elsewhere (weak.rs, lib.rs).
//!
//! The game's computer (13.0.5) chooses in one place and starts in one place:
//! - USABLE is asked about each move before it is weighed against the rest. Saying no there leaves the choice among the others.
//! - RESOLVE turns what a script asked for into the move that starts. 0 is the game's own "none of them", for a script that names a move itself.
//! - MARKS works out, each frame, what the computer believes about a fighter. The game has "can't attack, use specials, jump, shield, hold the
//!   ledge" there for rules of its own, and the computer's moving, shielding and coming back already go by them.
//! - UP asks whether an up special is left to come back with.
//! - THINK is one computer's whole frame: it empties its stick and buttons, runs its script and leaves them for the controls. Its moving and
//!   dodging press buttons without choosing a move, and those presses are taken back there.
use crate::weak::KINDS;
use smash::app::{self, lua_bind::*};
use smash::lib::lua_const::*;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};

const USABLE: usize = 0x2f12a0;
const RESOLVE: usize = 0x2ef000;
const MARKS: usize = 0x34b310;
const UP: usize = 0x358c20;
const THINK: usize = 0x2da180;
const OWN_NAME: usize = 0x2f14e0; // (fighter kind, move): the number a fighter with special inputs has for it

const N: u32 = 1;
const S: u32 = 1 << 1;
const HI: u32 = 1 << 2;
pub const LW: u32 = 1 << 3;
const AIR_HI: u32 = 1 << 4;
pub const JUMP: u32 = 1 << 5;
const LEDGE: u32 = 1 << 6;
const AIR: u32 = 1 << 7;
const SMASH: u32 = 1 << 8;
const DODGE: u32 = 1 << 10;
const TILT: u32 = 1 << 11;
const GRAB: u32 = 1 << 13;
const OTHER: u32 = 1 << 14;
/// Not one of KINDS: shields are held back in a way of their own.
pub const SHIELD: u32 = 1 << 15;
const SPECIALS: u32 = N | S | HI | LW;

/// The kinds of moves each fighter's computer leaves alone.
static HELD: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];
/// Only for tests: a computer that doesn't know, as they all were before, to compare with in the same battle.
static NAIVE: [AtomicBool; 8] = [const { AtomicBool::new(false) }; 8];
/// How often RESOLVE had to say no, which means a script named the move itself.
static REFUSED: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];
/// What each pressed for though it is held back, by kind, and what it pressed the frame before.
static TRIED: [[AtomicU32; 16]; 8] = [const { [const { AtomicU32::new(0) }; 16] }; 8];
static PRESSED: [AtomicU32; 8] = [const { AtomicU32::new(0) }; 8];

pub fn install() {
    skyline::install_hooks!(on_usable, on_resolve, on_marks, on_up, on_think);
}

pub fn clear() {
    for e in 0..8 {
        NAIVE[e].store(false, Relaxed);
    }
    begin();
}

pub fn begin() {
    for e in 0..8 {
        HELD[e].store(0, Relaxed);
        PRESSED[e].store(0, Relaxed);
        REFUSED[e].store(0, Relaxed);
        for n in &TRIED[e] {
            n.store(0, Relaxed);
        }
    }
}

pub fn naive(entry: usize) {
    NAIVE[entry].store(true, Relaxed);
}

pub fn hold(entry: usize, kinds: u32) {
    HELD[entry].store(if NAIVE[entry].load(Relaxed) { 0 } else { kinds }, Relaxed);
}

/// Which kinds of moves a number of the computer's stands for, and how many of them have to be held back for it to be.
unsafe fn meant(command: u32, fighter: i32) -> (u32, u32) {
    match command {
        0x6031..=0x6034 | 0x6091 => (TILT, 1),
        0x6035..=0x6037 => (SMASH, 1),
        0x6038 | 0x6046 => (N, 1),
        0x6039 | 0x6047 => (S, 1),
        0x603a => (HI, 1),
        0x6048 => (HI | AIR_HI, 1),
        0x603b | 0x6049 => (LW, 1),
        0x603c | 0x6092 => (OTHER, 1), // the dash attack
        0x603d => (GRAB, 1),
        0x6041..=0x6045 => (AIR, 1),
        // A Mii's other specials: four on the ground and the same four in the air, over and over.
        0x6051..=0x6068 if (0x48..=0x4a).contains(&fighter) => match (command - 0x6051) & 7 {
            6 => (HI | AIR_HI, 1),
            i => (1 << (i & 3), 1),
        },
        0x6051..=0x6068 => {
            let own: extern "C" fn(i32, u32) -> u32 = std::mem::transmute(crate::text_base() + OWN_NAME);
            let own = own(fighter, command);
            if own == command { (SPECIALS, 3) } else { meant(own, fighter) }
        }
        // Moves with an input of their own (Ryu, Ken, Terry, Kazuya): light and strong attacks, and specials that go when most specials do.
        0x6071..=0x6074 | 0x6201..=0x620e => (TILT, 1),
        0x6075..=0x6083 | 0x6101..=0x6191 | 0x620f..=0x6210 => (SPECIALS, 3),
        _ => (0, 1),
    }
}

unsafe fn leaves(act: usize, command: u32) -> bool {
    let ai = *(act as *const usize);
    if ai == 0 {
        return false;
    }
    let (entry, fighter) = (*((ai + 0x160) as *const i32), *((ai + 0xc04) as *const i32));
    if !(0..8).contains(&entry) {
        return false;
    }
    let held = HELD[entry as usize].load(Relaxed);
    if held == 0 {
        return false;
    }
    let (kinds, enough) = meant(command & 0xffff, fighter);
    (kinds & held).count_ones() >= enough
}

#[skyline::hook(offset = USABLE)]
unsafe fn on_usable(act: usize, command: u32) -> u32 {
    if leaves(act, command) { 0 } else { call_original!(act, command) }
}

#[skyline::hook(offset = RESOLVE)]
unsafe fn on_resolve(act: usize, command: u32, a2: usize, a3: usize) -> u32 {
    let real = call_original!(act, command, a2, a3);
    if real & 0xffff == 0 || !leaves(act, real) {
        return real;
    }
    REFUSED[*((*(act as *const usize) + 0x160) as *const i32) as usize].fetch_add(1, Relaxed);
    0
}

/// The fighter a set of beliefs is about: sixteen of them, the second eight for whoever fights beside the first (Nana).
unsafe fn about(marks: usize) -> Option<usize> {
    let i = *(marks as *const u32);
    (i < 16).then_some(i as usize & 7)
}

#[skyline::hook(offset = MARKS)]
unsafe fn on_marks(marks: usize, how: u32) {
    call_original!(marks, how);
    let Some(entry) = about(marks) else { return };
    let held = HELD[entry].load(Relaxed);
    if held == 0 {
        return;
    }
    let all = |kinds: u32| held & kinds == kinds;
    let word = (marks + 0x58) as *mut u32;
    *word |= (all(LEDGE) as u32) << 4 | (all(DODGE) as u32) << 10 | (all(TILT | SMASH | AIR) as u32) << 11 | (all(SPECIALS) as u32) << 12
        | (all(JUMP) as u32) << 13 | (all(SHIELD) as u32) << 14;
}

#[skyline::hook(offset = UP)]
unsafe fn on_up(marks: usize, weakened: u32) -> u32 {
    match about(marks) {
        Some(entry) if HELD[entry].load(Relaxed) & (HI | AIR_HI) != 0 => 0,
        _ => call_original!(marks, weakened),
    }
}

// The computer's buttons, as the controls read them: a bit for each of CONTROL_PAD_BUTTON (table at 0x4539fec).
const ATTACKING: u32 = 0x1 | 0x200;
const SPECIAL: u32 = 0x2 | 0x800;
const JUMPING: u32 = 0x4 | 0x40 | 0x8000; // the button, a short hop, and that the stick jumps too
const GUARDING: u32 = 0x8 | 0x10000;
const GRABBING: u32 = 0x10;
/// How far a stick is tilted to count for a direction.
const TILTED: f32 = 0.5;

/// Whether a fighter is flying from a hit: the shield button then only catches its fall (a tech), which is no dodge.
static REELING: [AtomicBool; 8] = [const { AtomicBool::new(false) }; 8];
pub fn reels(entry: usize, is: bool) {
    REELING[entry].store(is, Relaxed);
}

#[skyline::hook(offset = THINK)]
unsafe fn on_think(ai: usize) {
    call_original!(ai);
    let entry = *((ai + 0x160) as *const i32);
    let held = if (0..8).contains(&entry) { HELD[entry as usize].load(Relaxed) } else { 0 };
    let (pad, marks) = (*((ai + 8) as *const usize), *((ai + 0x168) as *const usize));
    if held == 0 || pad == 0 || marks == 0 {
        return;
    }
    let aloft = *((marks + 0x54) as *const u32) & 1 != 0;
    let buttons = (pad + 0xc) as *mut u32;
    let (x, y) = ((pad + 0x10) as *mut f32, (pad + 0x14) as *mut f32);
    let mut drop = 0;
    if held & JUMP != 0 {
        drop |= JUMPING;
    }
    if held & GRAB != 0 {
        drop |= GRABBING;
        if *buttons & GUARDING != 0 {
            drop |= ATTACKING; // out of a shield it grabs
        }
    }
    let tilted = (*x).abs() > TILTED || *y < -TILTED;
    if held & SHIELD != 0 && !aloft && !tilted {
        drop |= GUARDING; // with the stick tilted it is a roll or a sidestep, which it may
    }
    if held & DODGE != 0 && *buttons & GUARDING != 0 {
        if !aloft {
            // It shields without tilting the stick, so nothing comes of the roll.
            (*x, *y) = (0.0, (*y).max(0.0));
        } else if !REELING[entry as usize].load(Relaxed) {
            drop |= GUARDING;
        }
    }
    if *buttons & SPECIAL != 0 {
        let kind = if (*y).abs() >= (*x).abs() && *y > TILTED { if aloft { HI | AIR_HI } else { HI } } else if (*y).abs() >= (*x).abs() && *y < -TILTED { LW }
            else if (*x).abs() > TILTED { S } else { N };
        if kind & held != 0 {
            drop |= SPECIAL;
        }
    }
    *buttons &= !drop;
}

/// What a fighter presses for now though `held` holds it back, once for each press. The same count for a computer that knows and one that doesn't.
pub unsafe fn watch(entry: usize, held: u32, aloft: bool, boma: *mut app::BattleObjectModuleAccessor) {
    let flags = ControlModule::get_command_flag_cat(boma, 0);
    let on = |flag: i32| flags & flag != 0;
    let button = |b: i32| ControlModule::check_button_on(boma, b);
    let guard = button(*CONTROL_PAD_BUTTON_GUARD);
    // A flick of the stick alone also sets the flags of a jump and a roll, and only jumps while the stick may.
    let striking = button(*CONTROL_PAD_BUTTON_ATTACK) || button(*CONTROL_PAD_BUTTON_SPECIAL);
    let rolls = on(*FIGHTER_PAD_CMD_CAT1_FLAG_ESCAPE) || on(*FIGHTER_PAD_CMD_CAT1_FLAG_ESCAPE_F) || on(*FIGHTER_PAD_CMD_CAT1_FLAG_ESCAPE_B);
    let mut now = 0;
    for (kind, is) in [
        (N, on(*FIGHTER_PAD_CMD_CAT1_FLAG_SPECIAL_N)), (S, on(*FIGHTER_PAD_CMD_CAT1_FLAG_SPECIAL_S)),
        (HI, on(*FIGHTER_PAD_CMD_CAT1_FLAG_SPECIAL_HI)), (LW, on(*FIGHTER_PAD_CMD_CAT1_FLAG_SPECIAL_LW)),
        (AIR_HI, aloft && on(*FIGHTER_PAD_CMD_CAT1_FLAG_SPECIAL_HI)),
        (JUMP, on(*FIGHTER_PAD_CMD_CAT1_FLAG_JUMP_BUTTON) || !striking && button(*CONTROL_PAD_BUTTON_FLICK_JUMP) && on(*FIGHTER_PAD_CMD_CAT1_FLAG_JUMP)),
        (AIR, aloft && on(0xf80)), (SMASH, !aloft && on(0x70)), (TILT, !aloft && on(0xf)),
        (DODGE, guard && if aloft { !REELING[entry].load(Relaxed) && on(*FIGHTER_PAD_CMD_CAT1_FLAG_AIR_ESCAPE) } else { rolls }),
        (GRAB, !aloft && on(*FIGHTER_PAD_CMD_CAT1_FLAG_CATCH)),
        (SHIELD, !aloft && guard && !rolls),
    ] {
        if is {
            now |= kind;
        }
    }
    let fresh = now & !PRESSED[entry].swap(now, Relaxed) & held;
    for (i, n) in TRIED[entry].iter().enumerate() {
        n.fetch_add(fresh >> i & 1, Relaxed);
    }
}

/// `"tried":[presses for each of KINDS, then for a shield],"refused":..` since the last time.
pub fn tried(entry: usize) -> String {
    let n: Vec<u32> = TRIED[entry].iter().map(|n| n.swap(0, Relaxed)).collect();
    debug_assert!(n.len() == KINDS.len() + 1);
    format!("\"tried\":{n:?},\"refused\":{}", REFUSED[entry].swap(0, Relaxed))
}
