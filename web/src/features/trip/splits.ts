// Trains that are divided on the way, asked before you leave. The answers stay here and not in the trip: a trip replaced
// in the middle of a live check would lose the check's newer times. (The ride engine asks for itself at "Start trip".)

import { create } from "zustand";
import type { Leg, Ride, Split, Trip } from "../../../../shared/contracts.ts";
import { api } from "../../app/api.ts";
import { isRide } from "../../core/transport.ts";

const DIVIDED = /RAIL|LONG_DISTANCE|SUBURBAN/, MOST = 3; // rides looked up per trip
type Known = Record<string, Split>;
export const useSplits = create<{ known: Known }>()(() => ({ known: {} }));
const keyOf = (leg: Leg) => `${leg.tripId}|${leg.depPlanned}|${leg.toStopId}`;
const asked = new Map<string, Promise<void>>();

export const splitOf = (known: Known, ride: Ride): Split | null => ride.split ?? known[keyOf(ride)] ?? null;

async function ask(ride: Ride): Promise<void> {
  const { tripId, fromStopId, toStopId, to: toName, depPlanned, mode } = ride, key = keyOf(ride);
  const split = await api.split({ tripId, fromStopId, toStopId, toName, depPlanned, mode });
  if (split) useSplits.setState((s) => ({ known: { ...s.known, [key]: split } }));
}
/** Look up the rides of a trip, one after another and once each. go(): still on the trip screen? */
export async function loadSplits(trip: Trip, go: () => boolean): Promise<void> {
  const rides = trip.legs.filter(isRide).filter((l) => !l.cancelled && !l.split && l.tripId && l.fromStopId && l.toStopId && DIVIDED.test(l.mode)).slice(0, MOST);
  for (const ride of rides) {
    const key = keyOf(ride);
    if (!asked.has(key)) {
      if (!go() || navigator.onLine === false) return; // not known: ask at the next opening
      asked.set(key, ask(ride));
    }
    await asked.get(key);
  }
}
