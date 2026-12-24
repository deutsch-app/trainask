// When a train is where on its rail. A rail is a time line: its left end is the platform (now), its right end is 15 or 20 minutes away.

import type { Iso, RideMode } from "../../../../../shared/contracts.ts";
import { now } from "../../../core/clock.ts";
import { isPhone } from "../../../ui/useMedia.ts";

/** What a rail needs to know of a train: a train of the station, a leg and a departure all fit. */
export interface RailRide {
  tripId: string; line: string; mode: RideMode; dep: Iso;
  planned?: Iso; arr?: Iso | null; cancelled?: boolean;
  /** starts here: stands a while before it leaves */
  starts?: boolean;
  /** ends here: stands a while before it is moved away */
  ends?: boolean;
}
export interface RailTimes { arr: number; dep: number }
export type Phase = "coming" | "in" | "out" | "gone";

const SEC = 1000, MIN = 60_000;
/** How long pulling out takes. */
export const LEAVE = 25 * SEC;

/** How many minutes one rail shows. */
export const railSpan = (): number => (isPhone() ? 15 : 20);
/** Minutes until arrival -> 0 (platform) .. 1 (far end). The last minutes get more room, so arriving is easy to see. */
export const along = (min: number, all = railSpan()): number => Math.max(0, min / all) ** 0.8;

/** When a train comes in and pulls out (ms). */
export function times(ride: RailRide): RailTimes {
  const dep = Date.parse(ride.dep) + (ride.ends ? 3 * MIN : 0);
  const arr = ride.starts ? dep - 5 * MIN : ride.ends ? dep - 3 * MIN : ride.arr ? Math.min(Date.parse(ride.arr), dep) : dep;
  return { arr: Math.min(arr, dep - 40 * SEC), dep };
}
export function phase({ arr, dep }: RailTimes, at = now()): Phase {
  return at < arr ? "coming" : at < dep ? "in" : at < dep + LEAVE ? "out" : "gone";
}
