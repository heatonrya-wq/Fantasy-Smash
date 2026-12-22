//! Which song a battle plays. The menus draw a song for the stage they picked at random, before the runner swaps the
//! stage, so left alone a battle plays another stage's music. The runner's `song <ui_bgm_id hex>` command puts the wanted
//! one in the battle's stage info.
//! Reports: `{"t":"song","had":id,"set":id}` when it does, and `{"t":"stream","hash":h}` for every sound or video file the game
//! looks up to stream, by the hash of its path. That is how the runner knows which song the battle really played.

use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering::Relaxed};

use crate::{emit, log};
use skyline::hooks::{getRegionAddress, InlineCtx, Region};

const INFO_SONG: usize = 0x28; // in the battle's stage info: ui_bgm_id in the low 40 bits
const ID: u64 = 0xFF_FFFF_FFFF;
/// The start of the game's stream file lookup (out path, archive, out size, out offset, path hash), from ARCropolis's offsets.rs.
const LOOKUP_CODE: [u32; 6] = [0xF9405829, 0xF9406028, 0xB940052A, 0x8B0A0D09, 0x340001AA, 0xF100015F];

/// The song this battle should play. 0 for the menus' own.
static SONG: AtomicU64 = AtomicU64::new(0);
static LOOKUP: AtomicUsize = AtomicUsize::new(0);

pub fn set(song: u64) {
    SONG.store(song & ID, Relaxed);
}

/// Puts the song in the battle's stage info. The caller has checked that the info can be read.
pub unsafe fn in_stage_info(info: *mut u16) {
    let place = (info as usize + INFO_SONG) as *mut u64;
    let (had, asked) = (*place & ID, SONG.load(Relaxed));
    if had == 0 {
        return; // menus only: no song yet
    }
    if asked != 0 {
        *place = (*place & !ID) | asked;
    }
    emit(format!("{{\"t\":\"song\",\"had\":{had},\"set\":{}}}", *place & ID));
}

#[skyline::hook(offset = LOOKUP.load(Relaxed), inline)]
unsafe fn on_stream(ctx: &InlineCtx) {
    emit(format!("{{\"t\":\"stream\",\"hash\":{}}}", ctx.registers[4].x() & ID));
}

pub fn install() {
    let code = unsafe {
        let (start, end) = (getRegionAddress(Region::Text) as usize, getRegionAddress(Region::Rodata) as usize);
        std::slice::from_raw_parts(start as *const u32, (end - start) / 4)
    };
    match code.windows(LOOKUP_CODE.len()).position(|w| w == LOOKUP_CODE) {
        Some(at) => {
            LOOKUP.store(at * 4, Relaxed);
            skyline::install_hooks!(on_stream);
        }
        None => log("the stream file lookup was not found: the song played cannot be reported"),
    }
}
