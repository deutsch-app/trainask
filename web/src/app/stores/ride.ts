// The trip you're on. Only the engine (features/ride) writes here; the screens read, and give it commands.
// Searching for something else doesn't touch it.

import { create } from "zustand";
import type { Iso, Query, Trip } from "../../../../shared/contracts.ts";
import type { Alt, Promised, Where } from "../../core/where.ts";
import { sameTrip, tidyTrip } from "../../core/trip.ts";

export interface Run { trips: Trip[]; sel: number; query: Query }
export interface RideStore {
  /** null: no trip is running */
  run: Run | null;
  /** you reached the destination (the last board stays until you close it) */
  arrived: boolean;
  where: Where | null;
  promise: Promised | null;
  /** arrival at your last stop, measured by GPS */
  reached: Iso | null;
  /** "I can't run", for this trip only */
  norun: boolean;
  /** tripId of the ride you want to run for although it looks impossible */
  tryRun: string | null;
  /** tripId of the ride whose boarding place you've reached */
  spot: string | null;
  /** another way, already loaded */
  alt: Alt | null;
}
const NONE: RideStore = { run: null, arrived: false, where: null, promise: null, reached: null, norun: false, tryRun: null, spot: null, alt: null };
export const useRide = create<RideStore>()(() => NONE);
const { setState: set, getState: get } = useRide;

export const isLive = (s: RideStore = get()): boolean => s.run !== null;
/** The trip you're on (it may differ from the one on screen). */
export const liveTrip = (s: RideStore = get()): Trip | null => s.run?.trips[s.run.sel] ?? null;
/** Is this the trip you're on? */
export const isMine = (trip: Trip | null | undefined, s: RideStore = get()): boolean => sameTrip(trip, liveTrip(s));

const tidied = (run: Run): Run => ({ ...run, trips: run.trips.map((x) => tidyTrip(x, run.query.to.name)) });
export const rideStore = {
  begin: (run: Run, part: Partial<Omit<RideStore, "run">> = {}) => set({ ...NONE, ...part, run: tidied(run) }),
  /** Another trip in place of this one: what was measured for the old one is gone. */
  change: (run: Run) => set({ run: tidied(run), where: null, alt: null, tryRun: null, spot: null }),
  /** Newer times for one of its trips. */
  replaceTrip: (old: Trip, fresh: Trip) => set((s) => (s.run ? { run: { ...s.run, trips: s.run.trips.map((x) => (x === old ? tidyTrip(fresh, s.run?.query.to.name) : x)) } } : s)),
  patch: (part: Partial<Omit<RideStore, "run">>) => set(part),
  end: () => set(NONE),
};
