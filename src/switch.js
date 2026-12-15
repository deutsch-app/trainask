// "I took another one": you got on a different bus / tram / train than planned.
//   POST /api/departures  what just left or is about to leave your stop -> you pick the one you're on
//   POST /api/switch      plan the rest of the trip from that vehicle: find the best stop to get off, then onwards

import { routerGet, plan, toLeg, isRide, tripKey } from "./routing.js";
import { msg, pickLang } from "./i18n.js";
import { summarize } from "./summary.js";

const MIN = 60000;
const ms = (iso) => Date.parse(iso);
const km = (a, b) => {
  const r = Math.PI / 180;
  return Math.hypot((b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), (b[0] - a[0]) * r) * 6371;
};
/** "de-DELFI_de:06411:4736:2:2" (platform 2) -> "de-DELFI_de:06411:4736" (the whole stop). */
const parentStop = (id) => String(id || "").split(":").slice(0, 3).join(":");

async function nearestStopId(lat, lon) {
  const r = await routerGet(`/api/v1/reverse-geocode?place=${lat},${lon}&type=STOP`);
  return (Array.isArray(r) && r[0]?.id) || null;
}

/** Departures from the last 15 and the next 20 minutes at a stop (the planned one, or the one nearest you). */
export async function handleDepartures(body) {
  const lang = pickLang(body.lang);
  const stopId = body.stopId || (body.lat != null ? await nearestStopId(body.lat, body.lon) : null);
  if (!stopId) throw new Error(msg(lang, "noDepartures"));

  // two windows, so a busy stop still shows both what just left and what's coming
  const now = Date.now();
  const page = (from) => routerGet(`/api/v5/stoptimes?stopId=${encodeURIComponent(stopId)}&n=40&time=${new Date(from).toISOString()}`)
    .then((r) => r.stopTimes || []).catch(() => []);
  const all = (await Promise.all([page(now - 10 * MIN), page(now)])).flat();
  const seen = new Set();
  const departures = all
    .filter((s) => !s.cancelled && !s.tripCancelled && s.place?.departure && s.tripId)
    .filter((s) => ms(s.place.departure) >= now - 10 * MIN && ms(s.place.departure) <= now + 20 * MIN)
    .filter((s) => !seen.has(s.tripId) && seen.add(s.tripId))
    .sort((x, y) => ms(x.place.departure) - ms(y.place.departure))
    .map((s) => ({
      tripId: s.tripId, line: s.displayName || s.routeShortName || s.mode, mode: s.mode, headsign: s.headsign || "",
      dep: s.place.departure, track: s.place.track || "", stopId: s.place.stopId, stop: s.place.name,
    }));
  if (!departures.length) throw new Error(msg(lang, "noDepartures"));
  return { stop: departures[0].stop, departures };
}

/** The part of the vehicle's run you're on: from stop `b` to stop `e` of `seq`. */
function rideLeg(raw, seq, b, e) {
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
 * body: { tripId, stopId (where you got on), to: { name, place }, prefer, dticket, lang }
 */
export async function handleSwitch(body) {
  const lang = pickLang(body.lang);
  const fail = () => new Error(msg(lang, "switchFailed"));
  if (!body.tripId || !body.to?.place) throw fail();

  const it = await routerGet(`/api/v5/trip?tripId=${encodeURIComponent(body.tripId)}`);
  const raw = (it.legs || []).find(isRide);
  if (!raw) throw fail();

  const seq = [raw.from, ...(raw.intermediateStops || []), raw.to];
  let b = seq.findIndex((s) => s.stopId === body.stopId);
  if (b < 0) b = seq.findIndex((s) => parentStop(s.stopId) === parentStop(body.stopId));
  if (b < 0 || b >= seq.length - 1) throw fail();

  // Where to get off? Try the 3 stops closest to your destination, the next stop (wrong direction? get off
  // right away) and the last stop, and plan on from each.
  const dest = body.to.place.split(",").map(Number);
  const rest = seq.slice(b + 1).map((s, i) => ({ s, e: b + 1 + i, d: km([s.lat, s.lon], dest) }));
  const candidates = [...rest].sort((x, y) => x.d - y.d).slice(0, 3);
  for (const c of [rest[0], rest[rest.length - 1]]) if (!candidates.includes(c)) candidates.push(c);

  const q = { prefer: body.prefer || null, dticket: !!body.dticket };
  const tried = await Promise.all(candidates.map(async (c) => {
    const arrive = c.s.arrival || c.s.departure;
    const from = c.s.stopId || `${c.s.lat},${c.s.lon}`;
    const trips = await plan(from, body.to.place, { ...q, time: arrive }).catch(() => []);
    const onward = trips.filter((t) => ms(t.start) >= ms(arrive) - MIN).sort((x, y) => ms(x.end) - ms(y.end));
    return { c, arrive, from, onward };
  }));
  const best = tried.filter((x) => x.onward.length)
    .sort((x, y) => ms(x.onward[0].end) - ms(y.onward[0].end) || x.onward[0].transfers - y.onward[0].transfers)[0];
  if (!best) throw fail();

  const ride = rideLeg(raw, seq, b, best.c.e);
  const trips = best.onward.slice(0, 3).map((t) => {
    const legs = [ride, ...t.legs];
    return {
      start: ride.dep, end: t.end, legs,
      minutes: Math.round((ms(t.end) - ms(ride.dep)) / MIN),
      transfers: Math.max(0, legs.filter(isRide).length - 1),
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
      from: { name: seq[best.c.e].name, place: best.from }, to: body.to,
      time: best.arrive, arriveBy: false, prefer: q.prefer, dticket: q.dticket, head: [ride],
    },
  };
}
