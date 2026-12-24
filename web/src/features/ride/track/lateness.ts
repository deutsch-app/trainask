// Is your vehicle later than the timetable knows, or not yours at all? Only from good fixes on its line, while surely on board.

import type { Ride } from "../../../../../shared/contracts.ts";
import { isRoadMode, MIN, ms, SEC, timeAt, type Shape } from "./line.ts";
import type { OnTrack, RideMemory } from "./memory.ts";

/** How much later than its live times, in ms, and how far off that can be between two stops. */
function lateness(track: OnTrack[], sh: Shape): { by: number; blur: number } {
  const list = track.map((x) => x.t - timeAt(sh, x.along)).toSorted((a, b) => a - b), at = timeAt(sh, track.at(-1)!.along);
  // times are only known at the stops; in between, trains are faster and slower than the average
  return { by: list[list.length >> 1]!, blur: Math.min(...sh.marks.map((k) => Math.abs(k.t - at))) * 0.15 };
}

/** Rail: did it stop where it should? Driving through a planned stop means it may be another train. */
function judgeStops(r: RideMemory, sh: Shape, leg: Ride, along: number): void {
  for (const k of sh.marks) {
    const stop = k.i == null ? null : leg.stops[k.i];
    if (!stop?.pos || k.along <= r.judged || along < k.along + 250) continue;
    r.judged = k.along;
    const near = r.track.filter((x) => Math.abs(x.along - k.along) <= 260);          // a stop's point can be 200 m from your car
    if (near.length < 2 || !near.some((x) => x.along < k.along) || !near.some((x) => x.along >= k.along)) continue;
    if (near.some((x, i) => i > 0 && x.t - near[i - 1]!.t > 12 * SEC)) continue;     // a gap: it may have stopped there
    // over 3.5 s or more: from one second to the next, the spot on the line can stick at a corner of the drawn track
    const pace = near.flatMap((a) => { const b = near.find((x) => x.t - a.t >= 3.5 * SEC); return b ? [(b.along - a.along) / ((b.t - a.t) / SEC)] : []; });
    if (!pace.length) continue;
    const slowest = Math.min(...pace, ...near.map((x) => x.v ?? Infinity));
    if (slowest > 8 && !near.some((x) => x.acc > 50) && !r.doubted) { r.doubted = true; r.doubt = { why: "skipped", stop: stop.name }; }
    else if (slowest < 3 && r.doubt) r.doubt = null;                                 // it does stop where ours stops
  }
}

/** fix: null = no good fix now. */
export function measure(r: RideMemory, sh: Shape, leg: Ride, now: number, fix: OnTrack | null): void {
  if (r.aboard !== "sure" && r.aboard !== "user") { r.lag = null; r.track = []; return; }
  const arr = ms(leg.arr);
  if (r.lag != null && r.lagArr !== arr) {                                           // the live times caught up: don't count the delay twice
    const rest = Math.round(r.lag - (arr - r.lagArr) / MIN);
    r.lag = rest >= 1 ? rest : null; r.lagArr = arr;
  }
  if (!fix) return;                                                                  // no GPS (tunnel): what was measured last is still the best we know
  r.track = [...r.track, fix].filter((x) => now - x.t <= 3 * MIN);
  const rail = !isRoadMode(leg.mode) && leg.mode !== "FERRY", n = r.track.length;
  if (sh.real && rail) judgeStops(r, sh, leg, fix.along);
  if (n < 5 || r.track.at(-1)!.t - r.track[0]!.t < 2 * MIN) return;                  // not enough to judge anew
  const { by, blur } = lateness(r.track, sh);
  if (by < -2 * MIN - blur && !r.doubted && rail && r.track.every((x) => x.acc <= 50)) { r.doubted = true; r.doubt = { why: "early", stop: null }; }
  if (by < (r.lag == null ? 2 * MIN : 1.5 * MIN) + blur) r.lag = null;
  else if (r.lag == null || Math.abs(by - r.lag * MIN) >= 45 * SEC) { r.lag = Math.round(by / MIN); r.lagArr = arr; } // no flicker between two minutes
}
