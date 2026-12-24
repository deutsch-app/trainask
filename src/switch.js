// "I took another one": you got on a different bus / tram / train than planned.
//   POST /api/departures  what just left or is about to leave your stop -> you pick the one you're on
//   POST /api/switch      plan the rest of the trip from that vehicle: find the best stop to get off, then onwards

import { routerGet, plan, toLeg, lineName, tripKey, cancelState, isCancelled, rides } from "./routing.js";
import { fetchTrip, stopsOf, findStop } from "./status.js";
import * as check from "./check.js";
import { msg, pickLang, UserError } from "./i18n.js";
import { summarize } from "./summary.js";

const MIN = 60000;
const ms = (iso) => Date.parse(iso);
const km = (a, b) => {
  const r = Math.PI / 180;
  return Math.hypot((b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), (b[0] - a[0]) * r) * 6371;
};

/**
 * The most useful stop nearby: a big station a few steps further beats a lonely entry of a foreign timetable.
 * German stops exist in several data sources; "de-DELFI_de:06411:4734" is the whole station with all its lines.
 * Returns the ids to try, best first (a few stations aren't in the "de-DELFI" source).
 */
export function bestStops(found) {
  const german = found.map((p) => ({ p, id: p.id?.match(/_(de:\d+:\d+)/)?.[1] })).filter((x) => x.id);
  if (!german.length) return found[0]?.id ? [found[0].id] : [];
  const cost = ({ p }) => (p.score ?? 0) - 40 * (p.modes?.length || 0); // score = metres away
  const best = german.sort((a, b) => cost(a) - cost(b))[0];
  return [`de-DELFI_${best.id}`, best.p.id];
}

async function nearestStopIds(lat, lon) {
  const r = await routerGet(`/api/v1/reverse-geocode?place=${lat},${lon}&type=STOP`);
  return bestStops(Array.isArray(r) ? r : []);
}

/** Departure time at this stop (a cancelled one may only have the planned time). */
const leaves = (s) => s.place?.departure || s.place?.scheduledDeparture;

/** Departures from the last 10 and the next 20 minutes at a stop (the planned one, or the one nearest you). */
export async function handleDepartures(body) {
  const lang = pickLang(body.lang);
  const stopId = check.text(body.stopId), here = check.position(body);
  const ids = stopId ? [stopId] : here ? await nearestStopIds(here.lat, here.lon) : [];
  for (const id of ids) {
    const departures = await departuresAt(id);
    if (departures.length) return { stop: departures[0].stop, departures };
  }
  throw new UserError(msg(lang, "noDepartures"));
}

async function departuresAt(stopId) {
  // two windows, so a busy stop still shows both what just left and what's coming
  const now = Date.now();
  const page = (from) => routerGet(`/api/v5/stoptimes?stopId=${encodeURIComponent(stopId)}&n=40&time=${new Date(from).toISOString()}`)
    .then((r) => r.stopTimes || []).catch(() => []);
  const all = (await Promise.all([page(now - 10 * MIN), page(now)])).flat();
  const seen = new Set();
  return all
    .filter((s) => s.tripId && leaves(s))
    .filter((s) => ms(leaves(s)) >= now - 10 * MIN && ms(leaves(s)) <= now + 20 * MIN)
    .filter((s) => !seen.has(s.tripId) && seen.add(s.tripId))
    .sort((x, y) => ms(leaves(x)) - ms(leaves(y)))
    .map((s) => ({
      tripId: s.tripId, ...lineName(s.displayName || s.routeShortName || s.mode), mode: s.mode, headsign: s.headsign || "",
      dep: leaves(s), planned: s.place.scheduledDeparture || leaves(s), realTime: !!s.realTime,
      cancelled: !!(s.cancelled || s.tripCancelled || s.place.cancelled), // shown as cancelled, not hidden
      track: s.place.track || "", stopId: s.place.stopId, stop: s.place.name,
    }));
}

/** The part of the vehicle's run you're on: from stop `b` to stop `e` of `seq`. */
export function rideLeg(raw, seq, b, e) {
  const full = toLeg(raw), from = seq[b], to = seq[e];
  const pos = (s) => [s.lat, s.lon];
  // cut the drawn line to the stretch you ride
  const nearest = (p, start = 0) => {
    let best = start, d = Infinity;
    for (let i = start; i < full.path.length; i++) { const x = km(full.path[i], p); if (x < d) { d = x; best = i; } }
    return best;
  };
  const i0 = nearest(pos(from)), i1 = nearest(pos(to), i0);
  return {
    ...full,
    ...cancelState(raw, from, to),
    from: from.name, to: to.name, fromPos: pos(from), toPos: pos(to),
    fromStopId: from.stopId || "", toStopId: to.stopId || "",
    fromLevel: from.level ?? null, toLevel: to.level ?? null,
    dep: from.departure || from.arrival, depPlanned: from.scheduledDeparture || from.scheduledArrival,
    arr: to.arrival || to.departure, arrPlanned: to.scheduledArrival || to.scheduledDeparture,
    track: from.track || "", trackPlanned: from.scheduledTrack || "", toTrack: to.track || "",
    stops: full.stops.slice(b, e - 1),          // full.stops are seq[1 … n-2]
    minutes: Math.round((ms(to.arrival || to.departure) - ms(from.departure || from.arrival)) / MIN),
    meters: 0,
    path: full.path.length > 1 ? full.path.slice(i0, i1 + 1) : [],
    steps: [],
  };
}

/**
 * Plan from the vehicle you're on.
 * body: { tripId, stopId (where you got on), dep (its time there, for loop lines), to: { name, place }, prefer, dticket, lang }
 */
export async function handleSwitch(body) {
  const lang = pickLang(body.lang);
  const fail = () => new UserError(msg(lang, "switchFailed"));
  const tripId = check.text(body.tripId), to = check.place(body.to);
  if (!tripId || !to || !/^-?[\d.]+,-?[\d.]+$/.test(to.place)) throw fail();

  const raw = await fetchTrip(tripId);
  if (!raw) throw fail();

  const seq = stopsOf(raw), b = findStop(seq, check.text(body.stopId), 0, check.time(body.dep));
  if (b < 0 || b >= seq.length - 1) throw fail();

  // Where to get off? Try the 3 stops closest to your destination, the next stop (wrong direction? get off
  // right away) and the last stop, and plan on from each.
  const dest = to.place.split(",").map(Number);
  const rest = seq.slice(b + 1).map((s, i) => ({ s, e: b + 1 + i, d: km([s.lat, s.lon], dest) }))
    .filter((x) => !x.s.cancelled); // it doesn't stop there today
  if (!rest.length) throw fail();
  const candidates = [...rest].sort((x, y) => x.d - y.d).slice(0, 3);
  for (const c of [rest[0], rest[rest.length - 1]]) if (!candidates.includes(c)) candidates.push(c);

  const q = { prefer: check.prefer(body.prefer), dticket: !!body.dticket, moreTime: body.moreTime === true };
  // Arrival, and a long walk has to pay off: 10 minutes more on foot must save 4 ("More time": 8)
  const cost = (t) => ms(t.end) + t.legs.reduce((sum, l) => sum + (l.mode === "WALK" ? l.minutes : 0), 0) * (q.moreTime ? 0.8 : 0.4) * MIN;
  const tried = await Promise.all(candidates.map(async (c) => {
    const arrive = c.s.arrival || c.s.departure;
    const from = c.s.stopId || `${c.s.lat},${c.s.lon}`;
    const trips = await plan(from, to.place, { ...q, time: arrive }).catch(() => []);
    const onward = [...trips, trips.onFoot].filter(Boolean).filter((t) => !isCancelled(t) && ms(t.start) >= ms(arrive) - MIN).sort((x, y) => cost(x) - cost(y));
    return { c, arrive, from, onward };
  }));
  const best = tried.filter((x) => x.onward.length)
    .sort((x, y) => cost(x.onward[0]) - cost(y.onward[0]) || x.onward[0].transfers - y.onward[0].transfers)[0];
  if (!best) throw fail();

  const ride = rideLeg(raw, seq, b, best.c.e);
  const trips = best.onward.slice(0, 3).map((t) => {
    const legs = [ride, ...t.legs];
    return {
      start: ride.dep, end: t.end, legs,
      minutes: Math.round((ms(t.end) - ms(ride.dep)) / MIN),
      transfers: Math.max(0, rides({ legs }).length - 1),
    };
  });
  const seen = new Set();
  const unique = trips.filter((t) => !seen.has(tripKey(t)) && seen.add(tripKey(t)));

  const said = (l) => msg(l, "switchedTo", { line: ride.line, to: raw.headsign || raw.to.name });
  const answers = {
    de: said("de") + summarize(unique, { dticket: q.dticket, lang: "de" }),
    en: said("en") + summarize(unique, { dticket: q.dticket, lang: "en" }),
  };
  return {
    trips: unique,
    answer: answers[lang],
    answers,
    // for live updates: plan again from where you get off, and keep the ride you're on in front
    query: {
      from: { name: seq[best.c.e].name, place: best.from }, to: { name: to.name, place: to.place },
      time: best.arrive, arriveBy: false, prefer: q.prefer, dticket: q.dticket, head: [ride],
    },
  };
}
