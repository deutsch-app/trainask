// Once you really look at a trip: does a train split, and what if you miss a tight change? One question after another.

import { isCancelled, tripKey } from "../../core/trip.ts";
import { loadIfMissed } from "./ifMissed.ts";
import { shown } from "./shown.ts";
import { loadSplits } from "./splits.ts";

const WAIT = 1200; // only leafing through: nothing is asked

/** While the trip screen is there. Returns a function that stops. */
export function lookAhead(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined, stopped = false;
  async function look() {
    const { trip } = shown();
    if (!trip || document.hidden || isCancelled(trip)) return;
    const key = tripKey(trip), here = () => { const { trip: x } = shown(); return !stopped && !document.hidden && !!x && tripKey(x) === key; };
    await loadSplits(trip, here);
    const later = shown(); // it may have newer times by now
    if (here() && later.trip) await loadIfMissed(later.trip, later.query, here);
  }
  const soon = () => { clearTimeout(timer); if (!document.hidden) timer = setTimeout(() => void look(), WAIT); };
  soon();
  document.addEventListener("visibilitychange", soon);
  return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", soon); };
}
