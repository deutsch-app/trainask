// One clock for everything that changes by itself: a beat every second. Nobody else starts a timer for a countdown.
// In the background it stands still, unless someone asked for `always` (the engine: it has to wake you). Coming back beats at once.

import { onClockSet } from "../core/clock.ts";

const awake = new Set<() => void>(), always = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

const beat = () => {
  if (!document.hidden) for (const fn of [...awake]) fn();
  for (const fn of [...always]) fn();
};
/** Runs only while somebody listens and can see it. */
function arrange(): void {
  const wanted = always.size > 0 || (awake.size > 0 && !document.hidden);
  if (wanted && !timer) timer = setInterval(beat, 1000);
  if (!wanted && timer) { clearInterval(timer); timer = null; }
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { arrange(); if (!document.hidden) beat(); });
  onClockSet(beat);
}

/** Run `fn` every second. Returns a function that stops it. */
export function onTick(fn: () => void, { inBackground = false } = {}): () => void {
  const set = inBackground ? always : awake;
  set.add(fn);
  arrange();
  return () => { set.delete(fn); arrange(); };
}
