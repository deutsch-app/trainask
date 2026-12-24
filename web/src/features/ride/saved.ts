// The running trip survives a reload: kept in storage "liveTrip", with everything the tracker and the alarms know.

import type { Iso } from "../../../../shared/contracts.ts";
import { liveTrip, useRide } from "../../app/stores/ride.ts";
import { now } from "../../core/clock.ts";
import { storage, type SavedRide } from "../../core/storage.ts";
import type { AlertsSaved, TrackerSaved } from "../../core/where.ts";
import { nextOne } from "./look/ways.ts";
import { practice } from "./look/you.ts";
import { readMemory } from "./track/memory.ts";

const MIN = 60_000;
/** reached: the arrival measured by GPS, for a reload on the last screen */
type Kept = SavedRide & { reached?: Iso | null; arrived?: boolean };

export function saveRide(tracker: TrackerSaved, alarms: AlertsSaved): void {
  const { run, alt, promise, norun, reached, arrived } = useRide.getState(), trip = liveTrip();
  if (!run || !trip || practice()) return;       // a practice ride is never kept
  const backup = nextOne()?.trip;                // the way out if you miss it survives a reload too
  const kept: Kept = { trip, ...(backup && { backup }), alt: alt && "trips" in alt ? { ...alt, trips: alt.trips.slice(0, 1) } : null, query: run.query, tracker, alarms, promise, norun, reached, arrived };
  storage.set("liveTrip", kept);
}
/** The practice ride leaves the real one alone. */
export function forgetRide(): void { if (!practice()) storage.remove("liveTrip"); }

/**
 * What was saved, if it can still be under way: half an hour after its end, two hours once you were in a vehicle (it may be very
 * late, and the saved arrival knows nothing of it). Otherwise it is over and forgotten: nobody may take it for a running trip.
 */
export function savedRide(): Kept | null {
  if (practice()) return null;
  const kept: Kept | null = storage.get("liveTrip"), end = Date.parse(kept?.trip.end ?? "");
  const { m, prev, finished } = readMemory(kept?.tracker), most = (m?.aboard || prev) && !finished ? 120 : 30;
  if (kept?.query?.to && end >= now() - most * MIN) return kept; // no date at all: false as well
  forgetRide();
  return null;
}
