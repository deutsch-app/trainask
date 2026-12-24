// What a row of GPS readings proves: riding along the line, walking away, having left a stop.
// One reading never decides anything: evidence has to last. These functions write what they learn into the ride's memory.

import type { Pos, Ride } from "../../../../../shared/contracts.ts";
import type { Movement } from "../../../core/where.ts";
import type { Trail } from "./gps.ts";
import { apart, halfOf, isRoadMode, movement, SEC, type Shape, type Spot } from "./line.ts";
import type { Reading, RideMemory } from "./memory.ts";

/** Count fixes that show riding along the line, forwards, at a time that fits. */
export function countHits(r: RideMemory, pr: Spot, t: number, good: boolean): void {
  if (!good) return;
  if (!r.hits) { r.hits = 1; r.hitSince = t; r.hitAlong = pr.along; }
  else if (pr.along > (r.along ?? 0) + 15) r.hits++;
  else if (pr.along < (r.along ?? 0) - 150) r.hits = 0; // the other direction
}

/** Slow buses never get fast: has it moved steadily along the line, quicker than anyone walks? */
export function steadyRide(r: RideMemory, activity: Movement | null, acc: number): boolean {
  const b = r.steady.at(-1);
  if (!b || b.steps) return false;
  const need = activity === "vehicle" ? 2.3 : 3;
  return r.steady.some((a) => {
    const dt = (b.t - a.t) / SEC, d = b.along - a.along;
    if (dt < 30 || d < 200 + acc || d / dt < need) return false;
    const part = r.steady.filter((x) => x.t >= a.t);
    return part.filter((x) => x.steps).length <= part.length * 0.2;
  });
}

/**
 * Has the vehicle left the last stop before yours? It counts as "passed" on the display while the train still rolls in,
 * and in the next minute the doors open there: "get off now" would send you out one stop too early.
 * True: it stood there and drove on, went through without braking, or is far behind it. Null: GPS can't tell now.
 */
export function hasLeft(r: RideMemory, sh: Shape, leg: Ride, along: number, onLine: boolean, reported: number | null, now: number, trail: Trail): boolean | null {
  const mark = sh.marks.findLast((x) => x.i != null), name = mark && leg.stops[mark.i!]?.name;
  if (!mark || name == null || r.clear === name) return true;
  const last = trail.last(), hop = sh.total - mark.along, past = along - mark.along, road = isRoadMode(leg.mode), half = halfOf(leg.mode);
  const exact = reported != null && reported >= 0, before = exact ? undefined : trail.before(7 * SEC);
  let speed = exact ? reported : null;
  if (last && before && last.t - before.t <= 15 * SEC) { // the phone reports no speed: from the last 10 seconds, a stop is too short for trail.speed()
    const d = apart(before.p, last.p);
    speed = d <= Math.max(8, (before.acc + last.acc) * 0.35) ? 0 : d / ((last.t - before.t) / SEC);
  }
  if (!onLine || !last || now - last.t > ((speed ?? 0) < 1 ? 45 : 12) * SEC) return null; // a phone that lies still sends nothing new
  if (speed != null && speed < 1 && Math.abs(past) <= half + 60) r.stood = Math.min(r.stood ?? along, along);
  const v = speed ?? 0, start = Math.min(road ? 15 : 60, hop * 0.3);
  // it stood well before the stop: held at a signal, it still has to call there. A bus also waits at the red light just before its stop
  const held = r.stood != null && r.stood < mark.along - half * 0.6;
  const drove = r.stood != null && along > r.stood + (v > 2 ? 30 : 60) && past > (held ? Math.min(half + 20, hop * 0.45) : road ? start : 0);
  const through = past > start && past + (v * v) / 2.4 > half + 30 + (exact ? 0 : v * 8); // too fast to stop at this platform (not exact: that was its speed a few seconds ago)
  if (drove || through || past > Math.min(half * 1.6 + 60, hop * 0.5)) { r.clear = name; r.stood = null; return true; }
  return false;
}

/**
 * Did you really walk away? Steps alone don't count (you may walk to the door), nor does creeping forwards (the train may).
 * Needs GPS to show a walk: with steps in any direction, without them sideways or backwards, or a long one.
 * gpsSpeed: the phone reports speeds. Returns how far, or null.
 */
export function walkedOff(foot: RideMemory["foot"], last: Reading | undefined, acc: number, dir: Pos, gpsSpeed: boolean, activity: Movement | null, { min: off, along }: Spot): { fwd: number; side: number; dist: number } | null {
  if (!foot || !last) return null;
  const time = (last.t - foot.t) / SEC, way = movement(foot.p, last.p, dir), pace = way.dist / Math.max(1, time);
  if (foot.steps >= foot.n * 0.5) {
    return time >= 10 && foot.n >= 3 && !foot.gap && pace > 0.4 && pace < (activity === "run" ? 5 : 2.4) && way.dist >= (gpsSpeed ? Math.max(20, 15 + acc * 0.35) : 25 + acc * 0.7) ? way : null;
  }
  if (activity === "vehicle" || pace > 2) return null;             // a train creeping into the station
  const on = foot.along == null ? way.fwd : along - foot.along;    // metres along the line, also round a corner
  const across = Math.max(Math.min(way.side, off), -on);           // where the track bends, the train goes sideways too, but stays on it
  return (time >= 15 && across >= Math.max(30, 10 + acc)) || (time >= 75 && way.dist >= 120 + acc && (off > 30 + acc * 0.3 || on < way.dist * 0.5)) ? way : null;
}
