// The page's clock. Normally the real time; the demo (?demo) can start it anywhere and run it faster.
// For something that happens every second use app/ticker.ts, never your own timer.

let start: { at: number; real: number; rate: number } | null = null;
const listeners = new Set<() => void>();

/** The time now, in ms. All page code uses this instead of Date.now(). */
export const now = (): number => (start ? start.at + (Date.now() - start.real) * start.rate : Date.now());

/** Run the clock from `at` (ms), `rate` times as fast as real time. */
export function setClock({ at = now(), rate = 1 }: { at?: number; rate?: number } = {}): void {
  start = { at, rate, real: Date.now() };
  listeners.forEach((fn) => fn());
}

/** Back to real time. */
export function resetClock(): void {
  start = null;
  listeners.forEach((fn) => fn());
}

/** How fast the clock runs (1 = real time). */
export const clockRate = (): number => (start ? start.rate : 1);

/** Is this the real time? The simulator has its own clock, the timetable hasn't: then live look-ups make no sense. */
export const isRealTime = (): boolean => Math.abs(now() - Date.now()) < 60_000;

/** Run `fn` when the clock is set. Returns a function that stops it. */
export function onClockSet(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
