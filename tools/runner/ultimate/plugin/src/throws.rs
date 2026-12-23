//! Where the game throws a C++ exception. Only for finding a crash: on when `sd:/fantasy/throws` exists at boot, so no
//! normal match has these hooks. They sit on the game's import stubs (13.0.5), found by reading its code December 23, 2026.
use crate::{emit, flush, query_memory, readable, text_base};
use skyline::hooks::InlineCtx;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};

const CODE: usize = 0x39c8000; // the end of the import stubs: anything past it is no return address
const MOST: u32 = 40;
static SEEN: AtomicU32 = AtomicU32::new(0);

/// Every address of the game's code from the saved registers and the stack above them, as offsets: the first ones after the
/// registers are the callers.
unsafe fn told(what: &str, ctx: *const u64) {
    if SEEN.fetch_add(1, Relaxed) >= MOST {
        return;
    }
    let (at, base) = (ctx as usize, text_base());
    let end = query_memory(at).map_or(at, |(_, end, ok)| if ok { end.min(at + 0x1400) } else { at });
    let mut found = Vec::new();
    for n in 0..(end - at) / 8 {
        let value = *ctx.add(n) as usize;
        if value >= base && value < base + CODE && value & 3 == 0 && found.len() < 90 {
            found.push(format!("[{n},\"{:x}\"]", value - base));
        }
    }
    // The type of what was thrown: x1 of __cxa_throw, whose name is the second word there.
    let kind = *ctx.add(1) as usize;
    let mut name = String::new();
    if what == "throw" && readable(kind, 16) {
        let text = *((kind + 8) as *const usize);
        for i in 0..60 {
            if !readable(text + i, 1) { break; }
            let c = *((text + i) as *const u8);
            if !(c.is_ascii_alphanumeric() || c == b'_') { break; }
            name.push(c as char);
        }
    }
    emit(format!("{{\"t\":\"thrown\",\"by\":\"{what}\",\"kind\":\"{name}\",\"code\":[{}]}}", found.join(",")));
    flush(); // the game may be gone before the next frame
}

#[skyline::hook(offset = 0x39c6c50, inline)]
unsafe fn on_throw(ctx: &mut InlineCtx) { told("throw", ctx as *const InlineCtx as *const u64) }
#[skyline::hook(offset = 0x39c1330, inline)]
unsafe fn on_vector_range(ctx: &mut InlineCtx) { told("vector range", ctx as *const InlineCtx as *const u64) }
#[skyline::hook(offset = 0x39c0c00, inline)]
unsafe fn on_vector_length(ctx: &mut InlineCtx) { told("vector length", ctx as *const InlineCtx as *const u64) }
#[skyline::hook(offset = 0x39c6e60, inline)]
unsafe fn on_string_range(ctx: &mut InlineCtx) { told("string range", ctx as *const InlineCtx as *const u64) }
#[skyline::hook(offset = 0x39c1a00, inline)]
unsafe fn on_string_length(ctx: &mut InlineCtx) { told("string length", ctx as *const InlineCtx as *const u64) }

pub fn install() {
    if std::fs::metadata("sd:/fantasy/throws").is_ok() {
        skyline::install_hooks!(on_throw, on_vector_range, on_vector_length, on_string_range, on_string_length);
        emit("{\"t\":\"throws\"}".to_string());
    }
}
