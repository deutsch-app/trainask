// On computers the station next to the list lights up the train you're pointing at (features/station listens).

import type { Trip } from "../../../../shared/contracts.ts";
import { firstRide } from "../../core/trip.ts";

let told: Trip | null = null;
export function tellStation(trip: Trip | null): void {
  if (trip === told) return;
  told = trip;
  const ride = trip && firstRide(trip);
  document.dispatchEvent(new CustomEvent("result-focus", { detail: ride ? { tripId: ride.tripId, line: ride.line, dep: ride.dep } : null }));
}
