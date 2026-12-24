// Which trip the trip screen shows. The one you're on is taken from the ride store: only there it gets new times.

import type { Query, Trip } from "../../../../shared/contracts.ts";
import { isMine, liveTrip, useRide } from "../../app/stores/ride.ts";
import { currentTrip, search, useSearch } from "../../app/stores/search.ts";
import { sameTrip } from "../../core/trip.ts";

export interface Shown { trip: Trip | undefined; query: Query | null; mine: boolean }
const pick = (trip: Trip | undefined, live: Trip | null, query: Query | null, running: Query | undefined): Shown =>
  (live && sameTrip(trip, live) ? { trip: live, query: running ?? query, mine: true } : { trip, query, mine: false });

export const shown = (): Shown => pick(currentTrip(), liveTrip(), useSearch.getState().query, useRide.getState().run?.query);
export const useShown = (): Shown => pick(useSearch(currentTrip), useRide(liveTrip), useSearch((s) => s.query), useRide((s) => s.run?.query));

/** What a trip was asked with: yours may run while you search for something else. */
export function useQueryOf(trip: Trip): Query | null {
  const asked = useSearch((s) => s.query), running = useRide((s) => (isMine(trip, s) ? s.run?.query : undefined));
  return running ?? asked;
}

/** Back from a running trip: its plan as it is now (another train and all), not the one you started with. */
export function takeRunningPlan(): void {
  const { run } = useRide.getState();
  if (!run) return;
  search.setTrips(run.trips, { query: run.query });
  search.select(run.sel);
}
