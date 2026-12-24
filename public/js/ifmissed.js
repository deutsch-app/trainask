// "Missed it? Go on at …": what happens if a tight change doesn't work, looked up before you leave. A tight change with a
// train ten minutes later is no problem, the same change with the last train of the day is. Only the trip screen asks.

import { dur, hm, mins, short } from "./util.js";
import { isWalk, previousRide } from "./transport.js";
import { state } from "./state.js";
import { refreshServer } from "./api.js";
import { spareMinutes } from "./journey.js";
import { t } from "./i18n.js";
import { now } from "./clock.js";

const TIGHT = 15, MOST = 2; // minutes to spare; changes looked up per trip
const LONG = 180;           // minutes until the next way on: then that is what matters
const known = new Map();    // missed ride and destination -> { dep, line, end } or null (nothing found)

const rideOf = (trip) => trip.legs.find((l) => !isWalk(l));
const keyOf = (ride) => `${ride.tripId || ride.line}|${ride.depPlanned || ride.dep}|${state.lastQuery?.to?.place || ""}`;

/** The tightest changes that still work, tightest first: indexes of the rides you could miss. */
export function tightChanges(legs) {
  return legs.map((l, li) => ({ li, spare: isWalk(l) || l.cancelled || legs[previousRide(legs, li)]?.cancelled ? null : spareMinutes(legs, li) }))
    .filter((x) => x.spare != null && x.spare >= 0 && x.spare < TIGHT)
    .sort((a, b) => a.spare - b.spare).slice(0, MOST).map((x) => x.li);
}

/** The way on without the missed ride: the first trip that runs, has a ride and leaves later. */
export function wayOn(trips, missed) {
  const same = (l) => (!!missed.tripId && l.tripId === missed.tripId) || (l.line === missed.line && Math.abs(mins(missed.depPlanned || missed.dep, l.depPlanned || l.dep)) <= 1);
  const next = trips.find((x) => {
    const ride = rideOf(x);
    return ride && !x.cancelled && !x.legs.some((l) => !isWalk(l) && (l.cancelled || same(l))) && Date.parse(ride.dep) > Date.parse(missed.dep);
  });
  return next ? { dep: rideOf(next).dep, line: rideOf(next).line, end: next.end } : null;
}

/** What to say about it: [text, is it bad?] */
export function missedText(next, missed, end) {
  const n = mins(end, next.end), at = { time: hm(next.dep), line: next.line };
  if (mins(missed.depPlanned || missed.dep, next.dep) > LONG) return [t("im.long", at), true];
  return n <= 0 ? [t("im.same", at), false] : [t("im.next", { ...at, n: dur(n) }), n >= 60];
}

/** The line for the change before ride `li`, or null if nothing is known. */
export function missedLine(legs, li) {
  const next = known.get(keyOf(legs[li]));
  return next && tightChanges(legs).includes(li) ? missedText(next, legs[li], legs.at(-1).arr) : null;
}

/** Look up the tight changes of a trip, one after another, once each. go(): still on the trip screen? changed(): something was found. */
export async function loadIfMissed(trip, go = () => true, changed = () => {}) {
  const { legs } = trip, to = state.lastQuery?.to, { prefer, dticket } = state.lastQuery || {};
  for (const li of to?.place ? tightChanges(legs) : []) {
    const missed = legs[li], arriving = legs[previousRide(legs, li)], key = keyOf(missed);
    if (known.has(key) || !arriving.toPos || Date.parse(missed.dep) < now()) continue;
    if (!go() || navigator.onLine === false) return;
    known.set(key, null); // asked: never twice at the same time
    try {
      const { trips } = await refreshServer({ from: { name: short(missed.from), place: arriving.toPos.join(",") }, to, prefer, dticket, arriveBy: false, show: 2, gone: false,
        time: new Date(Date.parse(missed.depPlanned || missed.dep) + 60000).toISOString() });
      known.set(key, wayOn(trips, missed));
      if (known.get(key)) changed();
    } catch { known.delete(key); } // offline, or too many questions: say nothing, try again at the next opening
  }
}
