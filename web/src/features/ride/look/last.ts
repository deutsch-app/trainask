// In the evening: is this the last sensible connection for a long time? One look-up per trip, after 20:00 and in the small hours.

import type { Iso, Trip } from "../../../../../shared/contracts.ts";
import { api } from "../../../app/api.ts";
import { liveTrip, useRide } from "../../../app/stores/ride.ts";
import { now } from "../../../core/clock.ts";
import { berlinHour } from "../../../core/time.ts";
import { isRide } from "../../../core/transport.ts";
import { firstRide, isCancelled, tripKey } from "../../../core/trip.ts";

const FAR = 90;                                  // minutes to the next one that are worth a warning
let later: { key: string; at: Iso | null } = { key: "", at: null };
const depOf = (trip: Trip) => Date.parse(firstRide(trip).dep);

/** When the next connection leaves, if that is more than 90 minutes after yours. null: fine, or not known. */
export function lastConnection(): Iso | null {
  const trip = liveTrip();
  return trip && later.key === tripKey(trip) && depOf(trip) > now() ? later.at : null;
}
/** Look it up, while you haven't left yet. changed: there is something to say. */
export async function lookForLast(changed: () => void): Promise<void> {
  const trip = liveTrip(), run = useRide.getState().run, hour = berlinHour(now());
  if (!trip || !run?.query?.to || !isRide(firstRide(trip)) || (hour < 20 && hour >= 4) || depOf(trip) <= now()) return;
  const key = tripKey(trip), dep = depOf(trip), { from, to, prefer, dticket } = run.query;
  if (later.key === key) return;
  const job = (later = { key, at: null as Iso | null });
  const gap = (x: Trip) => Math.round((depOf(x) - dep) / 60_000);
  const works = (x: Trip) => !isCancelled(x) && tripKey(x) !== key && x.legs.some(isRide) && depOf(x) > dep;
  if (run.trips.some((x) => works(x) && gap(x) <= FAR)) return;
  try {
    const { trips } = await api.refresh({ from, to, prefer, dticket, time: new Date(dep + 60_000).toISOString(), arriveBy: false });
    const next = trips.filter(works).sort((a, b) => gap(a) - gap(b))[0];
    if (later === job && next && gap(next) > FAR) { job.at = firstRide(next).dep; changed(); }
  } catch { if (later === job) later = { key: "", at: null }; } // not known: say nothing, try again later
}
