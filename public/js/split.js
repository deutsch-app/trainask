// Trains that are divided on the way. Fills leg.split = { at, to, others: [] }; nothing found: the leg stays as it is.
// Asked before you leave (trip screen) and once more at "Start trip", for a trip you switched to.

import { isWalk } from "./transport.js";
import { splitServer } from "./api.js";
import { state } from "./state.js";

const DIVIDED = /RAIL|LONG_DISTANCE|SUBURBAN/, MOST = 3; // rides looked up per trip
const known = new Map(); // ride -> its answer, for as long as the page is open
const keyOf = (leg) => `${leg.tripId}|${leg.depPlanned}|${leg.toStopId}`;

/** The live check makes new objects of the rides while we wait: every copy of this ride gets the answer. */
function fill(trip, key, split) {
  let found = false;
  for (const x of new Set([trip, ...state.trips, ...(state.run?.trips || [])])) for (const leg of x?.legs || []) {
    if (leg.tripId && !leg.split && keyOf(leg) === key) { leg.split = split; found = true; }
  }
  return found;
}

/** Look up the rides of a trip, one after another and once each. changed(): something was found. */
export async function loadSplits(trip, changed = () => {}) {
  const rides = (trip?.legs || []).filter((l) => !isWalk(l) && !l.cancelled && l.tripId && l.fromStopId && l.toStopId && DIVIDED.test(l.mode)).slice(0, MOST);
  for (const ride of rides) {
    const key = keyOf(ride);
    if (!known.has(key)) {
      if (navigator.onLine === false) return; // not known: ask at the next opening
      known.set(key, splitServer({ tripId: ride.tripId, fromStopId: ride.fromStopId, toStopId: ride.toStopId, toName: ride.to, depPlanned: ride.depPlanned, mode: ride.mode }));
    }
    const split = await known.get(key);
    if (split && fill(trip, key, split)) changed();
  }
}
