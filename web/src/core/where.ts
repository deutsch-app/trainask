// The words the engine (features/ride), the screens and the storage share about a running trip. Types only.

import type { Fix, Iso, Pos, Query, RideMode, Trip } from "../../../shared/contracts.ts";

export type RideState = "heading" | "atStop" | "boarding" | "onboard" | "alight" | "missed" | "done";
export type Movement = "walk" | "run" | "still" | "vehicle";

/** Where you are in your trip (tracker). li: index of the leg you're at. */
export interface Where {
  state: RideState;
  li: number;
  sure: boolean;                       // false: only by the timetable
  ask: "aboard" | null;                // the board asks "are you on it?"
  waits?: boolean;                     // your ride stands there and waits
  clear?: boolean | null;              // GPS clearly says yes / no / nothing
  progress?: number | null;            // 0..1 of this ride
  next?: { name: string; time: Iso } | null;
  stopsLeft?: number;
  offRoute?: boolean;
  movedAs?: Movement | null;
  lag?: number | null;                 // minutes later than the live times, measured
  doubt?: { why: "skipped" | "early"; stop: string | null } | null;
  far?: boolean;
  // added by the engine:
  stage?: "" | "ready" | "off";        // getting off: soon / now
  moved?: { li: number; from: string; to: string } | null; // platform changed, not seen yet
  ringing?: boolean;
  risk?: boolean;
}

/** One reading for the tracker, every second. */
export interface Sample { pos: Pos | null; accuracy: number | null; speed: number | null; fixAt: number | null; activity: Movement | null; now: number }

/** The trip as you started it: what "3 min later than planned" and the claim are measured against. */
export interface Promised {
  start: Iso; planned: Iso; to: string;
  rides: { mode: RideMode; line: string; from: string; to: string; dep: Iso; arr: Iso }[];
}

/** Another way, already loaded. keep: how many of its first legs you're already on. */
export interface AltFound { trips: Trip[]; query: Query; keep: number }
export type Alt = AltFound | { loading: true } | { error: string; errorKey?: "live.noOther" | "err.offline" };

/** Written by tracker.serialize() / alerts.serialize(). Only they know what is inside. */
export type TrackerSaved = Record<string, unknown>;
export type AlertsSaved = Record<string, unknown>;

export type { Fix };
