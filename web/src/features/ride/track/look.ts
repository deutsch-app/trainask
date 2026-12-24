// One look at a ride: everything measured now, before anything is decided.

import type { Leg, Pos, Ride } from "../../../../../shared/contracts.ts";
import type { Movement, RideState, Sample, Where } from "../../../core/where.ts";
import type { Trail } from "./gps.ts";
import { alongAt, apart, isRoadMode, MIN, ms, pointAt, project, SEC, shapeOf, timeAt, toSegment, zoneOf, type Shape, type Spot } from "./line.ts";
import type { Reading, RideMemory } from "./memory.ts";

/** You: where, how fast, on foot or not. */
export interface You {
  s: Sample; now: number; trail: Trail; last: Reading | undefined;
  /** null: no fresh GPS */
  here: Pos | null; acc: number; speed: number | null;
  /** a new fix came in with this look */
  isNew: boolean;
  inVehicle: boolean; steps: boolean; onFoot: boolean; movedAs: Movement | null;
}
/** What the tracker says when nothing special is known. */
export const say = (you: You, state: RideState, li: number, extra: Partial<Where> = {}): Where =>
  ({ state, li, sure: false, ask: null, waits: false, clear: null, progress: 0, next: null, stopsLeft: 0, offRoute: false, movedAs: you.movedAs, lag: null, doubt: null, ...extra });

export function lookAtYou(legs: Leg[], s: Sample, trail: Trail, accepted: boolean, m: RideMemory | null): You {
  const now = s.now, last = trail.last(), fresh = !!last && now - last.t < 45 * SEC, here = fresh ? last.p : null;
  const speed = fresh ? trail.speed(s) : null, v = speed ?? 0, inVehicle = v > 6.5;
  const steps = s.activity === "walk" || s.activity === "run";
  const onFoot = !inVehicle && (steps || (s.activity == null && speed != null && speed > 0.7 && speed < 2.6));
  // Rail joints feel like steps. In a tunnel nothing contradicts them, so believe them only when your exit is due.
  const mine = m ? legs[m.li] : undefined, due = !!m && !!mine && now > ms(mine.arr) - MIN && !!m.stepSince && now - m.stepSince >= 20 * SEC;
  const joltsOnly = steps && !here && !!m?.aboard && !due;
  const movedAs: Movement | null = inVehicle || joltsOnly ? "vehicle" : steps ? (v > 2.4 ? "run" : s.activity)
    : v > 2.4 ? "run" : v > 0.6 && s.activity !== "still" ? "walk"
    : m?.aboard && m.aboard !== "guess" ? "vehicle" : s.activity === "vehicle" ? "still" : s.activity ?? (speed != null ? "still" : null);
  return { s, now, trail, last, here, acc: Math.min(150, last?.acc ?? 30), speed, isNew: accepted && fresh, inVehicle, steps, onFoot, movedAs };
}

/** You compared to a ride: its line, its stops, its times. */
export interface Place {
  leg: Ride; li: number; sh: Shape; zone: number; dep: number; arr: number;
  /** null without GPS */
  pr: Spot | null; corridor: number; onLine: boolean;
  /** metres along the line where the vehicle should be now */
  expected: number;
  /** how late the vehicle would be if you're on it, ms */
  lag: number; plausible: boolean;
  toStop: number; toExit: number; alongTrack: number; inZone: boolean;
  /** metres between you and where the vehicle should be */
  vehicleAway: number;
}
export function lookAtRide({ now, here, acc }: You, leg: Ride, m: RideMemory): Place {
  const sh = shapeOf(leg), zone = zoneOf(leg.mode), dep = ms(leg.dep), arr = ms(leg.arr), expected = alongAt(sh, now);
  const pr = here ? project(sh, here, m.along ?? expected) : null;
  const corridor = (isRoadMode(leg.mode) ? 60 : 80) + acc + (pr?.slack || 0);
  const lag = pr ? now - timeAt(sh, pr.along) : 0;
  const toStop = here && leg.fromPos ? apart(here, leg.fromPos) : Infinity, toExit = here && leg.toPos ? apart(here, leg.toPos) : Infinity;
  const alongTrack = here && pr && sh.before ? Math.min(pr.off, toSegment(here, sh.before, sh.line[0]!).off) : Infinity;
  return {
    leg, li: m.li, sh, zone, dep, arr, pr, corridor, onLine: !!pr && pr.off <= corridor, expected, lag, plausible: now >= dep - 90 * SEC && lag > -4 * MIN && lag < 30 * MIN,
    toStop, toExit, alongTrack, inZone: toStop <= Math.min(zone, 180) + acc || (toStop <= zone + acc && alongTrack <= 60 + acc),
    vehicleAway: here && sh.line.length ? apart(here, pointAt(sh, expected)) : Infinity,
  };
}
