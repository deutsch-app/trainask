// "Catch it ahead": you missed the 8, but bus H reaches Luisenplatz before the late 8 leaves there (src/ahead.js finds it).
// The trip you get is always a safe one; the 8 is its `chance`: { tripId, line, mode, stop, dep, live, end, with, … }.
// Also here: the list of connections keeps its live times, and a vehicle that may still stand at your stop can be picked.

import { metersBetween, mins } from "./util.js";
import { isWalk, previousRide } from "./transport.js";
import { state, liveTrip } from "./state.js";
import { aheadServer, statusServer } from "./api.js";
import { isCancelled, firstRide } from "./results.js";
import { walkSpeed } from "./pace.js";
import { retime } from "./live.js";
import { now } from "./clock.js";
import { t } from "./i18n.js";

const MIN = 60_000, AGAIN = 60_000, MOST = 4; // look-ups per missed ride, and the time between them
const real = () => Math.abs(now() - Date.now()) < MIN; // the simulator (?demo) has its own clock, the timetable hasn't
const stopOnly = (id) => String(id || "").split(":").slice(0, 3).join(":");
const secondsTo = (pos) => (state.pos && pos ? Math.round((metersBetween([state.pos.lat, state.pos.lon], pos) * 1.3) / walkSpeed()) : 0);
/** Minutes on foot after the last ride. null: more rides follow, so an earlier arrival may not help. */
const restAfter = (legs, li) => (legs.slice(li + 1).every(isWalk) ? legs.slice(li + 1).reduce((sum, l) => sum + l.minutes, 0) : null);
const wishes = () => ({ prefer: state.lastQuery?.prefer, dticket: state.lastQuery?.dticket, moreTime: state.moreTime });

// ---- on the live screen: you missed it, or nobody knows whether it still comes ----
let asked = { key: "", n: 0, at: 0, way: null, busy: false };
/** The safe trip with a chance to catch your ride further on, while its first vehicle hasn't left yet. */
export const wayAhead = () => {
  const ride = state.live && state.where && ["missed", "boarding", "atStop"].includes(state.where.state) ? liveTrip()?.legs[state.where.li] : null;
  return ride && asked.way && asked.key === ride.tripId && Date.parse(asked.way.legs[0].dep) > now() + 15_000 ? asked.way : null;
};
/** Ask for it. end: when you'd arrive if you just wait for the next one. */
export async function lookAhead(ride, legs, li, end, changed) {
  if (!ride.tripId || !end || !real() || navigator.onLine === false) return;
  if (asked.key !== ride.tripId) asked = { key: ride.tripId, n: 0, at: 0, way: null, busy: false };
  const job = asked, walk = secondsTo(ride.fromPos);
  if (job.busy || job.n >= MOST || Date.now() - job.at < AGAIN || wayAhead() || walk > 400) return;
  Object.assign(job, { busy: true, n: job.n + 1, at: Date.now() });
  const { way } = await aheadServer({ stopId: ride.fromStopId, missed: ride.tripId, goals: [{ stopId: ride.toStopId, rest: restAfter(legs, li) }], end, walk, to: state.run?.lastQuery?.to, ...wishes() });
  job.busy = false;
  if (asked !== job || !way) return;
  job.way = way;
  changed();
}

// ---- during the trip ----
const lasts = (c) => (c.live ? 1.5 : 5) * MIN; // this long after its time it may still be worth a look
/** The chance of your trip while it lasts. li: the step you're at. where: "riding" there | "there" = look for it now (li: the safe ride if it's gone) | null */
export function chanceNow(trip, where) {
  const c = trip?.chance, li = where?.li ?? -1, ride = trip?.legs[li];
  if (!c || c.off || !ride || isWalk(ride)) return null;
  const late = now() - Date.parse(c.dep);
  if (ride.tripId === c.with) {
    if (!["onboard", "alight"].includes(where.state) || where.offRoute) return null;
    // no location (switched off, underground): nobody sees you get off, so half a minute after the arrival it asks anyway
    const blind = !state.lastFix || now() - state.lastFix.t > MIN, next = trip.legs.findIndex((l, i) => i > li && !isWalk(l));
    return blind && next > 0 && now() > Date.parse(ride.arr) + MIN / 2 ? (late < lasts(c) ? { ...c, where: "there", li: next } : null) : { ...c, where: "riding" };
  }
  const before = trip.legs[previousRide(trip.legs, li)];
  return before?.tripId === c.with && ["heading", "atStop", "boarding"].includes(where.state) && late < lasts(c) ? { ...c, where: "there", li } : null;
}
/** What the live check asks about it, and what the answer means: after two looks that say "gone" it's off the screen. */
export const chanceRide = (trip) => (trip?.chance && !trip.chance.off ? { tripId: trip.chance.tripId, fromStopId: trip.chance.stopId, toStopId: trip.chance.goalId, depPlanned: trip.chance.depPlanned } : null);
export function chanceChecked(trip, r) {
  const c = trip?.chance;
  if (!c || !r?.found) return false;
  const was = JSON.stringify(c), ride = trip.legs.find((l) => l.tripId === c.with);
  const moved = Date.parse(r.dep) - Date.parse(c.dep);
  Object.assign(c, { dep: r.dep, live: !!r.realTime, track: r.track || c.track, end: c.end && new Date(Date.parse(c.end) + moved).toISOString() });
  c.gone = r.cancelled || (c.live && ride && Date.parse(c.dep) < Date.parse(ride.arr) - 2 * MIN) ? (c.gone || 0) + 1 : 0;
  if (r.cancelled || c.gone >= 2) c.off = true;
  return JSON.stringify(c) !== was;
}
/** A change that just fails is still worth a look: the train may stand there. For the way round you take instead. */
export function hopeFor(trip, bad, keep) {
  const lost = trip.legs[bad], ride = trip.legs[keep];
  if (!lost?.tripId || lost.cancelled || !ride || previousRide(trip.legs, bad) !== keep) return null;
  const spare = mins(ride.arr, lost.dep) - trip.legs.slice(keep + 1, bad).reduce((sum, l) => sum + l.minutes, 0);
  return spare < -2 ? null : { tripId: lost.tripId, line: lost.line, mode: lost.mode, headsign: lost.headsign, with: ride.tripId, stop: lost.from, stopId: lost.fromStopId, goalId: lost.toStopId, track: lost.track, dep: lost.dep, depPlanned: lost.depPlanned, live: !!lost.realTime, spare, end: trip.end };
}
/** "Maybe you catch the 8 there" / "the 8 may still be there" as text. */
export const chanceText = (c) => t(c.live ? "ah.then" : "ah.maybe", { line: c.line, stop: c.stop });

// ---- in the list of connections ----
/** What to ask for this list, or null: only for "now", and from the stop most of the connections start at. */
export function listQuestion(trips, query, at = now()) {
  const open = trips.filter((x) => !isCancelled(x) && !x.chance && !isWalk(firstRide(x)));
  if (!query?.to?.place || query.arriveBy || !open.length || Date.parse(query.time || at) > at + 2 * MIN) return null;
  const walkTo = (x) => x.legs.slice(0, x.legs.indexOf(firstRide(x))).reduce((sum, l) => sum + l.minutes, 0);
  const near = [...open].sort((a, b) => walkTo(a) - walkTo(b))[0], stop = firstRide(near).fromStopId;
  if (!stop || walkTo(near) > 10) return null;
  const goals = new Map();
  for (const x of open) {
    const ride = firstRide(x), id = stopOnly(ride.toStopId);
    if (stopOnly(ride.fromStopId) === stopOnly(stop) && id && !goals.has(id)) goals.set(id, { stopId: ride.toStopId, rest: restAfter(x.legs, x.legs.indexOf(ride)) });
  }
  return { stopId: stop, goals: [...goals.values()], walk: walkTo(near) * 60, end: open.map((x) => x.end).sort()[0], skip: open.map((x) => firstRide(x).tripId), to: query.to };
}
/** Look once per list. changed(): state.trips has one more, or state.here is known. */
export async function loadChances(changed) {
  const { trips, lastQuery: query } = state;
  state.here = null;
  const body = real() && navigator.onLine !== false && listQuestion(trips, query);
  if (!body) return;
  const { way, here } = await aheadServer({ ...body, ...wishes() });
  if (state.lastQuery !== query || state.trips.some((x) => x.chance) || (!way && !here?.length)) return; // you asked something else meanwhile
  state.here = here?.[0] || null;
  if (way) {
    const i = state.trips.findIndex((x) => isCancelled(x) || Date.parse(firstRide(x).dep) > Date.parse(firstRide(way).dep));
    const mine = state.trips[state.sel];
    state.trips = i < 0 ? [...state.trips, way] : [...state.trips.slice(0, i), way, ...state.trips.slice(i)];
    state.sel = Math.max(0, state.trips.indexOf(mine));
  }
  changed();
}

/** Fresh times for the first rides on the list that leave within the hour. True: something moved. */
export async function freshen() {
  const list = state.trips, soon = [];
  for (const x of list) {
    const ride = firstRide(x), left = Date.parse(ride.dep) - now();
    if (!isWalk(ride) && ride.tripId && left > -2 * MIN && left < 60 * MIN && !soon.some((l) => l.tripId === ride.tripId && l.toStopId === ride.toStopId && l.depPlanned === ride.depPlanned)) soon.push(ride);
  }
  if (!soon.length || !real()) return false;
  const { rides } = await statusServer(soon.slice(0, 6).map((l) => ({ tripId: l.tripId, fromStopId: l.fromStopId, toStopId: l.toStopId, depPlanned: l.depPlanned })));
  if (state.trips !== list) return false;
  let moved = false;
  const fresh = list.map((x) => {
    const ride = firstRide(x), i = soon.findIndex((l) => l.tripId === ride.tripId && l.toStopId === ride.toStopId && l.depPlanned === ride.depPlanned), r = i < 0 ? null : rides[i];
    if (!r?.found || (r.dep === ride.dep && r.arr === ride.arr && !!r.cancelled === !!ride.cancelled && (r.track || ride.track) === ride.track && !!r.realTime === !!ride.realTime)) return x;
    moved = true;
    const { dep, arr, cancelled, cancelReason, realTime } = r, next = { ...retime(x, x.legs.map((l) => (l === ride ? { ...l, dep, arr, cancelled, cancelReason, realTime, track: r.track || l.track } : l))), checked: true };
    if (x.vsTarget != null) next.vsTarget = x.vsTarget + mins(x.end, next.end);
    return next;
  });
  if (!moved) return false;
  if (state.live && state.run?.trips === list) return false; // on a trip the live check does it
  state.trips = fresh;
  return true;
}
