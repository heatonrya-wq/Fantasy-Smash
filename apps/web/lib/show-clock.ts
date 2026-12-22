/** Further off than this, the clock really moved. Less is only the time an answer took to get here. */
const SLACK_MS = 3000;
/** A clock nobody has confirmed for this long stops. The PC has gone quiet or a game is on. */
const TRUST_MS = 8000;

/** A clock that is told the time now and then, at uneven moments, and runs evenly in between. `at` is a steady local time in milliseconds. */
export function steadyClock() {
  let start = 0, last = 0, known = false; // start: what the clock said at local time 0
  return {
    hear(time: number, at: number) {
      if (!known || Math.abs(start + at - time) > SLACK_MS) start = time - at;
      last = time;
      known = true;
    },
    now: (at: number) => Math.min(start + at, last + TRUST_MS),
  };
}

/** How long until just after a clock's next whole second, so a countdown changes once a second and never skips one. */
export const untilNextSecond = (now: number) => 1000 - (((now % 1000) + 1000) % 1000) + 5;
