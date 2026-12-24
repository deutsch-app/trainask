// What the tracker remembers about the ride it is looking at. Plain data: it is saved with the trip and survives a reload.

import type { Leg, Pos } from "../../../../../shared/contracts.ts";
import type { TrackerSaved } from "../../../core/where.ts";
import { legKey } from "../../../core/trip.ts";

/** One believed GPS reading. */
export interface Reading { p: Pos; t: number; acc: number }
/** Riding along the line, while surely on board. v: the phone's own speed */
export interface OnTrack { t: number; along: number; v: number | null; acc: number }

export interface RideMemory {
  li: number; key: string;
  aboard: null | "guess" | "likely" | "sure" | "user";
  missed: null | "seen" | "user";
  /** you said "I'm not on it" at the stop, and nobody knows whether it has left: you wait on */
  waits: boolean;
  /** you were in the station zone */
  wasNear: boolean;
  /** where you reached the boarding area */
  there: Pos | null;
  /** since when you aren't taking steps */
  quietSince: number;
  /** good GPS fixes seen for this ride */
  fixes: number;
  // fixes that show you riding along the line
  hits: number; hitSince: number; hitAlong: number;
  // last known spot on the line
  along: number | null; alongT: number;
  // evidence that it left without you
  missFixes: number; missSince: number;
  // evidence that you left its line
  offFixes: number; offSince: number;
  /** the walk you're on */
  foot: { t: number; p: Pos; along: number | null; n: number; steps: number; gap: number } | null;
  /** the stay we asked about */
  stuckAt: number;
  /** where you've been staying put */
  stay: { p: Pos; t: number } | null;
  /** spots along the line over the last 2 min, for slow buses */
  steady: { t: number; along: number; steps: boolean }[];
  /** since when the sensor feels steps */
  stepSince: number;
  /** steps felt at your exit */
  exitSteps: number;
  reachedExit: boolean; halted: boolean; pastExit: boolean; pastSince: number;
  /** since when you're off the line, not riding */
  awaySince: number;
  /** you got off before your stop */
  left: boolean;
  /** fixes along the line in the last 3 min, while surely on board */
  track: OnTrack[];
  /** the arrival time that `lag` was measured against */
  lagArr: number;
  /** minutes later than the live times, once that is sure */
  lag: number | null;
  // the last stop before yours: where it stood there, and which one it has left
  stood: number | null; clear: string;
  /** up to where (metres) planned stops were looked at */
  judged: number;
  // may be another train, once per ride
  doubt: { why: "skipped" | "early"; stop: string | null } | null; doubted: boolean;
  /** you said "I got off": counts with the next look */
  over?: number | true | null;
}
export const freshRide = (li: number, key: string): RideMemory => ({
  li, key, aboard: null, missed: null, waits: false, wasNear: false, there: null, quietSince: 0, fixes: 0, hits: 0, hitSince: 0, hitAlong: 0,
  along: null, alongT: 0, missFixes: 0, missSince: 0, offFixes: 0, offSince: 0, foot: null, stuckAt: 0, stay: null, steady: [], stepSince: 0, exitSteps: 0,
  reachedExit: false, halted: false, pastExit: false, pastSince: 0, awaySince: 0, left: false, track: [], lagArr: 0, lag: null, stood: null, clear: "", judged: 0, doubt: null, doubted: false,
});
/** The ride that ended last, in case that was wrong. user: you said so yourself. */
export interface Ended { m: RideMemory; at: number; user?: boolean }

export const keyOf = (leg: Leg | undefined): string => (leg ? legKey(leg) : "");

export interface Memory { m: RideMemory | null; prev: Ended | null; everGps: boolean; finished: boolean }
/** Saved data from an older version may lack fields: they get their first value. */
export function readMemory(saved: TrackerSaved | null | undefined): Memory {
  const none: Memory = { m: null, prev: null, everGps: false, finished: false };
  if (!saved || typeof saved !== "object") return none;
  const x = saved as Partial<Memory>;
  const whole = (m: RideMemory) => ({ ...freshRide(m.li, m.key), ...m });
  return { m: x.m ? whole(x.m) : null, prev: x.prev?.m ? { ...x.prev, m: whole(x.prev.m) } : null, everGps: !!x.everGps, finished: !!x.finished };
}
