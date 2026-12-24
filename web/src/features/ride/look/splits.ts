// Trains that are divided on the way: asked once at "Start trip", also for a trip you switched to. Fills ride.split.

import type { Ride, Trip } from "../../../../../shared/contracts.ts";
import { api } from "../../../app/api.ts";
import { liveTrip } from "../../../app/stores/ride.ts";
import { isRide } from "../../../core/transport.ts";
import { put } from "./checks.ts";

const DIVIDED = /RAIL|LONG_DISTANCE|SUBURBAN/, MOST = 3; // rides looked up per trip
const keyOf = (ride: Ride) => `${ride.tripId}|${ride.depPlanned}|${ride.toStopId}`;
const asked = new Map<string, ReturnType<typeof api.split>>(); // for as long as the page is open

/** One after another. The live check makes new objects of the rides while we wait: the answer goes to the trip as it is by then. */
export async function loadSplits(trip: Trip, changed: () => void): Promise<void> {
  const rides = trip.legs.filter(isRide).filter((l) => !l.cancelled && !l.split && l.tripId && l.fromStopId && l.toStopId && DIVIDED.test(l.mode)).slice(0, MOST);
  for (const ride of rides) {
    const key = keyOf(ride);
    if (navigator.onLine === false && !asked.has(key)) return; // not known: ask at the next start
    if (!asked.has(key)) asked.set(key, api.split({ tripId: ride.tripId, fromStopId: ride.fromStopId, toStopId: ride.toStopId, toName: ride.to, depPlanned: ride.depPlanned, mode: ride.mode }));
    const split = await asked.get(key), live = liveTrip();
    if (!split || !live?.legs.some((l) => isRide(l) && !l.split && keyOf(l) === key)) continue;
    put(live, { ...live, legs: live.legs.map((l) => (isRide(l) && keyOf(l) === key ? { ...l, split } : l)) });
    changed();
  }
}
