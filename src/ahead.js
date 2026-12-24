// "Catch it ahead": you missed the 8, but bus H gets to Luisenplatz before the late 8 leaves there.  POST /api/ahead
// The planner only knows safe changes, so it never says this. What we hand out is always a SAFE trip (bus H, then the next ride
// that surely works) with the late vehicle as a chance on top. If waiting would be better, there is no answer.

import { routerGet, plan, isCancelled, rides, lineName, regional } from "./routing.js";
import { fetchTrip, stopsOf, findStop, parentStop } from "./status.js";
import { rideLeg } from "./switch.js";
import * as check from "./check.js";

const MIN = 60_000, KEEP = 20_000;
const REACH = 10;       // minutes: how soon the overtaking vehicle has to leave
const GAIN = 3, LOSS = 1; // minutes: what the chance has to bring, what the safe way may cost against waiting
const APART = 250;      // metres between the two platforms: further is a run through a big station
const ms = (iso) => Date.parse(iso);
const dep = (p) => ms(p.departure || p.scheduledDeparture), arr = (p) => ms(p.arrival || p.scheduledArrival);
const meters = (a, b) => Math.hypot((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 111_320;
const off = (s) => s.cancelled || s.tripCancelled || s.place.cancelled;
const canBoard = (p) => !p.cancelled && p.pickupType !== "NOT_ALLOWED" && dep(p) > 0;
const canLeave = (p) => !p.cancelled && p.dropoffType !== "NOT_ALLOWED" && arr(p) > 0;
const live = (s, p) => !!s.realTime && !["NO_RT_DATA", "INCONSISTENT_RT"].includes(p.departureTimestampReason);
const stopAt = (s, stopId, from = 0) => (s.nextStops || []).findIndex((x, i) => i >= from && parentStop(x.stopId) === parentStop(stopId));

/**
 * Pure: what the departures at your stop allow.
 * q: { now, walk (seconds to the stop), missed (tripId, or null: any that just left), goals: [{ stopId, rest }], end (arrival if you wait), skip: [tripId], slow }
 *    rest: minutes from getting off to the destination, null = not known (more rides follow)
 * -> { catches: [{ V, T, x, v, goal, spare, known, end }], here: [{ s, end }] }, best first. end: arrival at the destination with T (ms, null = not known)
 */
export function chances(stopTimes, { now, walk = 0, missed = null, goals, end, skip = [], slow = false }) {
  const seen = new Set();
  const all = stopTimes.filter((s) => s.tripId && s.place && !off(s) && dep(s.place) > 0 && !seen.has(s.tripId) && seen.add(s.tripId));
  const ready = now + walk * 1000;
  /** The first of your stops it calls at. */
  const goalOf = (s) => goals.map((g) => ({ g, i: stopAt(s, g.stopId) })).filter(({ i }) => i >= 0 && canLeave(s.nextStops[i])).sort((a, b) => a.i - b.i)[0];
  const arrival = (s, goal) => (goal.g.rest == null ? null : arr(s.nextStops[goal.i]) + goal.g.rest * MIN);
  const better = (at) => at == null || at <= end - GAIN * MIN;
  const catches = [], here = [];
  for (const T of all) {
    const goal = goalOf(T);
    if (!goal || (missed && T.tripId !== missed)) continue;
    const known = live(T, T.place), left = dep(T.place), there = arrival(T, goal);
    if (!better(there)) continue;
    // due or just gone at your own stop: look up, it may be standing there
    if (!missed && walk <= 120 && !skip.includes(T.tripId) && (known ? left >= now - MIN && left <= now + 2 * MIN : left >= now - 5 * MIN && left <= now)) here.push({ s: T, end: there });
    if (!missed && (left >= ready || !known)) continue; // it's still to come here; without live times only the one you say you missed counts
    if (missed && known && left >= ready + MIN) continue; // late: it comes to you
    for (const V of all) {
      if (V === T || dep(V.place) < ready + MIN / 2 || dep(V.place) > ready + REACH * MIN || goalOf(V)) continue;
      for (let i = 0; i < goal.i; i++) {
        const x = T.nextStops[i], v = V.nextStops?.[stopAt(V, x.stopId)];
        if (!v || !canBoard(x) || !canLeave(v)) continue;
        const spare = (dep(x) - arr(v)) / MIN, sure = live(T, x), far = meters(v, x);
        if (far > APART || (slow ? spare < 5 : spare < (sure ? 0 : -4) || (sure && far * 1.3 / 1.4 > spare * 60 + 60))) continue;
        catches.push({ V, T, x, v, goal: goal.g, spare: Math.round(spare), known: sure, end: there });
      }
    }
  }
  catches.sort((a, b) => b.known - a.known || Math.min(b.spare, 3) - Math.min(a.spare, 3) || arr(a.v) - arr(b.v));
  here.sort((a, b) => dep(b.s.place) - dep(a.s.place));
  return { catches, here };
}

const cache = new Map(); // stop -> { at, promise }
/** The departures of the last minutes and the next ones, each with its later stops. One look-up per stop and 20 s, for everybody. */
function board(stopId) {
  const now = Date.now(), hit = cache.get(stopId);
  if (hit && now - hit.at < KEEP) return hit.promise;
  for (const [k, v] of cache) if (now - v.at >= KEEP) cache.delete(k);
  const promise = routerGet(`/api/v5/stoptimes?stopId=${encodeURIComponent(stopId)}&n=60&fetchStops=true&time=${new Date(now - 8 * MIN).toISOString()}`).then((r) => r.stopTimes || []);
  cache.set(stopId, { at: now, promise });
  promise.catch(() => cache.delete(stopId));
  return promise;
}

const named = (s) => ({ tripId: s.tripId, ...lineName(s.displayName || s.routeShortName || s.mode), mode: s.mode, headsign: s.headsign || "" });
const iso = (t) => (t == null ? null : new Date(t).toISOString());

/** body: { stopId, missed?, goals: [{ stopId, rest }], end, skip, walk, to, prefer, dticket, moreTime } -> { way: trip with .chance, or null, here: [departure] } */
export async function handleAhead(body) {
  const stopId = check.text(body.stopId), to = check.place(body.to), end = ms(check.time(body.end)), now = Date.now();
  const goals = check.list(body.goals, 5).map((g) => ({ stopId: check.text(g?.stopId), rest: Number.isFinite(g?.rest) && g.rest >= 0 ? Math.min(g.rest, 600) : null })).filter((g) => g.stopId);
  const nothing = { way: null, here: [] };
  if (!stopId || !to || !goals.length || !(end > now)) return nothing;
  const q = { prefer: check.prefer(body.prefer), dticket: !!body.dticket, moreTime: body.moreTime === true };
  const only = q.dticket || q.prefer === "no_highspeed";
  try {
    const times = (await board(stopId)).filter((s) => !only || regional(s));
    const { catches, here } = chances(times, { now, end, goals, missed: check.text(body.missed), slow: q.moreTime, skip: check.list(body.skip, 20).map(String),
      walk: Number.isFinite(body.walk) ? Math.min(900, Math.max(0, body.walk)) : 0 });
    const tried = new Set();
    let way = null;
    for (const c of catches) {
      const key = `${c.V.tripId}|${parentStop(c.x.stopId)}`;
      if (tried.has(key)) continue;
      if (tried.size >= 2) break; // two look-ups are enough: the planner is a free service
      tried.add(key);
      way = await safeWay(c, stopId, to, end, q);
      if (way) break;
    }
    return { way, here: here.slice(0, 1).map(({ s, end: at }) => ({ ...named(s), dep: s.place.departure || s.place.scheduledDeparture, planned: s.place.scheduledDeparture || s.place.departure,
      realTime: live(s, s.place), track: s.place.track || "", stopId: s.place.stopId, stop: s.place.name, end: iso(at) })) };
  } catch { return nothing; } // it's an extra: the connections you already have stay
}

/** The overtaking ride and the next connection that surely works from there. null: waiting is better. */
async function safeWay({ V, T, x, v, goal, spare, known, end: with8 }, stopId, to, end, q) {
  const [raw, onward, rest] = await Promise.all([
    fetchTrip(V.tripId),
    plan(v.stopId, to.place, { ...q, time: iso(arr(v)) }),
    with8 == null ? plan(goal.stopId, to.place, { ...q, time: iso(arr(T.nextStops[stopAt(T, goal.stopId)])) }) : null, // more rides follow: when would you be there?
  ]);
  const there = with8 ?? Math.min(...[...(rest || []), rest?.onFoot].filter((t) => t && !isCancelled(t)).map((t) => ms(t.end)), Infinity);
  if (!(there <= end - GAIN * MIN)) return null;
  const next = onward.filter((t) => !isCancelled(t) && rides(t).length && rides(t).every((l) => l.tripId !== T.tripId) && ms(rides(t)[0].dep) >= arr(v) + ((q.moreTime ? 5 : 2) + t.legs.slice(0, t.legs.findIndex((l) => l.mode !== "WALK")).reduce((sum, l) => sum + l.minutes, 0)) * MIN).sort((a, b) => ms(a.end) - ms(b.end))[0];
  if (!next || ms(next.end) > end + LOSS * MIN || !raw) return null;
  const seq = stopsOf(raw), b = findStop(seq, stopId, 0, V.place.scheduledDeparture), e = b < 0 ? -1 : findStop(seq, v.stopId, b + 1);
  if (e < 0) return null;
  const first = rideLeg(raw, seq, b, e), legs = [first, ...next.legs];
  if (first.cancelled) return null;
  return {
    start: first.dep, end: next.end, minutes: Math.round((ms(next.end) - ms(first.dep)) / MIN), transfers: Math.max(0, rides({ legs }).length - 1), legs, cancelled: false,
    chance: { ...named(T), with: V.tripId, stop: x.name, stopId: x.stopId, goalId: goal.stopId, track: x.track || "", dep: x.departure || x.scheduledDeparture, depPlanned: x.scheduledDeparture || x.departure, live: known, spare, end: iso(there) },
  };
}
