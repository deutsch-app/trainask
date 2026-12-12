// The short recommendation shown above the results. Written by the app from the trip data – no AI tokens.

import { clockTime as at, dayName, minutesBetween } from "./dates.js";
import { isRide } from "./routing.js";

const changesText = (n) => (n === 0 ? "no changes" : `${n} change${n === 1 ? "" : "s"}`);

/** "Take the S3 at 18:52 from Darmstadt Hbf, platform 9, then change to … You arrive at 19:55 – 70 min, 2 changes." */
function describeTrip(trip, dticket) {
  const rides = trip.legs.filter(isRide);
  if (!rides.length) return `Walk ${trip.minutes} min – no train needed.`;

  const late = (l) => {
    const d = l.depPlanned ? minutesBetween(l.depPlanned, l.dep) : 0;
    return d > 0 ? ` (${d} min late)` : "";
  };
  const [first, ...rest] = rides;
  let s = `Take the ${first.line} at ${at(first.dep)}${late(first)} from ${first.from}${first.track ? `, platform ${first.track}` : ""}`;
  for (const l of rest) s += `, then change to the ${l.line} at ${l.from}${l.track ? ` (${l.track})` : ""}${late(l)}`;
  s += `. You arrive at ${at(trip.end)} – ${trip.minutes} min, ${changesText(trip.transfers)}.`;
  if (rides.some((l) => l.cancelled)) s += " Warning: part of this trip is cancelled.";
  if (dticket) s += " All covered by the Deutschlandticket.";
  return s;
}

/**
 * @param {Array}  trips    ordered connections (best first)
 * @param {object} options  { dticket, arriveBy: ISO time or null }
 */
export function summarize(trips, { dticket = false, arriveBy = null } = {}) {
  const best = trips[0];
  if (!best) return null;
  if (!arriveBy) return describeTrip(best, dticket);

  const by = `${at(arriveBy)} ${dayName(arriveBy)}`;
  if (best.vsTarget > 0) {
    return `No connection gets you there by ${by}. Earliest: leave ${at(best.start)}, arrive ${at(best.end)} (${best.vsTarget} min late). ` +
      describeTrip(best, dticket);
  }
  let s = `To be there by ${by}: leave at ${at(best.start)}, you arrive ${at(best.end)}` +
    (best.vsTarget < 0 ? ` (${-best.vsTarget} min early).` : " (right on time).");
  const aBitLate = trips.find((t) => t.vsTarget > 0);
  if (aBitLate) s += ` If you can be a bit late: leave ${at(aBitLate.start)}, arrive ${at(aBitLate.end)} (${aBitLate.vsTarget} min late).`;
  return s + " " + describeTrip(best, dticket);
}
