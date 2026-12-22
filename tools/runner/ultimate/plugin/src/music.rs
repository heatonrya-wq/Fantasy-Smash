//! Which song a battle plays. The menus draw a song for the stage they picked at random, before the runner swaps the
//! stage, so left alone a battle plays another stage's music. The runner's `song <ui_bgm_id hex>` command puts the wanted
//! one in the battle's stage info, and on the calls that load and play that battle's song in case they come first.
//! Reports: `{"t":"song","at":"info","had":id,"set":id}`, and `"at":"load"` or `"play"` for every song the game loads or plays.

use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

use crate::emit;

const PLAY: usize = 0x3313500; // (player, ui_bgm_id, ..): found from its caller in the battle scene
const LOAD: usize = 0x33145d0; // (player, ui_bgm_id, ..): called before a scene plays its song
const INFO_SONG: usize = 0x28; // in the battle's stage info: ui_bgm_id in the low 40 bits
const ID: u64 = 0xFF_FFFF_FFFF;

/// The song this battle should play, and the one the menus drew. 0 for none.
static SONG: AtomicU64 = AtomicU64::new(0);
static DRAWN: AtomicU64 = AtomicU64::new(0);

pub fn set(song: u64) {
    SONG.store(song & ID, Relaxed);
    DRAWN.store(0, Relaxed);
}

/// Puts the song in the battle's stage info. The caller has checked that the info can be read.
pub unsafe fn in_stage_info(info: *mut u16) {
    let place = (info as usize + INFO_SONG) as *mut u64;
    let (had, asked) = (*place & ID, SONG.load(Relaxed));
    if had == 0 {
        return; // menus only: no song yet
    }
    if asked != 0 && had != asked {
        DRAWN.store(had, Relaxed);
        *place = (*place & !ID) | asked;
    }
    emit(format!("{{\"t\":\"song\",\"at\":\"info\",\"had\":{had},\"set\":{}}}", *place & ID));
}

fn swap(id: u64, at: &str) -> u64 {
    let (asked, drawn) = (SONG.load(Relaxed), DRAWN.load(Relaxed));
    let song = if asked != 0 && drawn != 0 && id & ID == drawn { (id & !ID) | asked } else { id };
    emit(format!("{{\"t\":\"song\",\"at\":\"{at}\",\"had\":{},\"set\":{}}}", id & ID, song & ID));
    song
}

#[skyline::hook(offset = PLAY)]
unsafe fn on_play(player: u64, id: u64, a2: u64, a3: u64, a4: u64, a5: u64) -> u64 {
    call_original!(player, swap(id, "play"), a2, a3, a4, a5)
}

#[skyline::hook(offset = LOAD)]
unsafe fn on_load(player: u64, id: u64, a2: u64, a3: u64, a4: u64, a5: u64) -> u64 {
    call_original!(player, swap(id, "load"), a2, a3, a4, a5)
}

pub fn install() {
    skyline::install_hooks!(on_play, on_load);
}
