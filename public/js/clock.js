// The page's clock. Normally the real time; the demo (?demo) can start it anywhere and run it faster.

let start = null; // { at: fake ms, real: real ms, rate }

/** The time now, in ms. All page code uses this instead of Date.now(). */
export const now = () => (start ? start.at + (Date.now() - start.real) * start.rate : Date.now());

/** Run the clock from `at` (ms), `rate` times as fast as real time. */
export function setClock({ at = now(), rate = 1 } = {}) { start = { at, rate, real: Date.now() }; }

/** Back to real time. */
export function resetClock() { start = null; }

/** How fast the clock runs (1 = real time). */
export const clockRate = () => (start ? start.rate : 1);
