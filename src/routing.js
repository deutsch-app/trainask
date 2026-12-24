// Route planning with Transitous / MOTIS (open timetable data + live delays), and the trip shape the page uses.

import { config } from "./config.js";

const PATIENCE = 12_000; // ms to wait for the route planner

/** GET from the route planner. */
export async function routerGet(pathAndQuery) {
  const res = await fetch(config.routing.url + pathAndQuery, {
    headers: { "User-Agent": config.routing.userAgent, Accept: "application/json" },
    signal: AbortSignal.timeout(PATIENCE),
  });
  if (!res.ok) throw new Error(`Route planner error ${res.status}`);
  return res.json();
}

// ---- Deutschlandticket: regional transport only (no ICE, IC, EC, Flixtrain, night trains, long-distance buses) ----
export const DTICKET_WORDS = /deutschland\s*-?ticket|d-?ticket|\b(49|58|63)\s*(€|euro)/i;
const DTICKET_MODES = "REGIONAL_FAST_RAIL,REGIONAL_RAIL,SUBURBAN,SUBWAY,TRAM,BUS";
const LONG_DISTANCE_MODES = ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL", "COACH", "AIRPLANE"];
const LONG_DISTANCE_LINES = /^(ICE|IC|EC|ECE|RJ|RJX|TGV|FLX|NJ|EN)\b/i;

export const isRide = (leg) => leg.mode !== "WALK";
export const rides = (trip) => trip.legs.filter(isRide);
/** A trip can't be made if one of its rides is cancelled, or skips the stop where you get on or off. */
export const isCancelled = (trip) => rides(trip).some((l) => l.cancelled);
/** Working connections first, cancelled ones at the end (shown, so you know they don't run). */
export const cancelledLast = (trips) => [...trips.filter((t) => !isCancelled(t)), ...trips.filter(isCancelled)];
const coveredByDticket = (trip) =>
  trip.legs.every((l) => !isRide(l) || (!l.noDticket && !LONG_DISTANCE_MODES.includes(l.mode) && !LONG_DISTANCE_LINES.test(l.line)));
// Buses with their own fares. The planner calls them "BUS" like any other, so only the name tells. An ordinary airport bus stays.
const OWN_FARE = /lufthansa|flix\s*(bus|train)|blablacar|nicht in .* integriert/i;
const ownFare = (l) => ["BUS", "COACH"].includes(l.mode) && [l.displayName, l.routeShortName, l.agencyName].some((x) => OWN_FARE.test(x || ""));

/** The same for a departure as the planner sends it. */
export const regional = (s) => !LONG_DISTANCE_MODES.includes(s.mode) && !LONG_DISTANCE_LINES.test(s.displayName || s.routeShortName || "") && !ownFare(s);

/** A key that identifies a connection (same trains = same key), used to match a refreshed trip to the one on screen. */
export const tripKey = (trip) => trip.legs.filter(isRide).map((l) => l.tripId || `${l.line}@${l.depPlanned}`).join("|");

/**
 * Plan connections between two "lat,lon" points.
 * @param {object} q { time, arriveBy, prefer, dticket, moreTime } – moreTime: 10 more minutes for every change
 */
export async function plan(fromPlace, toPlace, q = {}) {
  const params = new URLSearchParams({ fromPlace, toPlace, numItineraries: "5" });
  if (q.time) params.set("time", new Date(q.time).toISOString());
  if (q.arriveBy) params.set("arriveBy", "true");
  if (q.farWalk) for (const end of ["Pre", "Post"]) params.set(`max${end}TransitTime`, "2700"); // up to 45 minutes on foot (a castle on a hill)
  if (q.moreTime) params.set("additionalTransferTime", "10");
  if (q.dticket || q.prefer === "no_highspeed") params.set("transitModes", DTICKET_MODES);

  const ask = async () => {
    const r = await routerGet(`/api/v5/plan?${params}`);
    const all = (r.itineraries || []).map(toTrip), trips = q.dticket ? all.filter(coveredByDticket) : all; // double-check: no long-distance trains
    const foot = r.direct?.find((d) => d.legs?.length && d.legs.every((l) => l.mode === "WALK")), direct = Math.round((foot?.duration || 0) / 60), walk = trips.length ? 0 : direct;
    if (direct) Object.defineProperty(trips, "direct", { value: direct }); // the whole way on foot, in minutes
    if (direct && direct <= 30) Object.defineProperty(trips, "onFoot", { value: toTrip(foot) }); // the same as a trip: from a stop near the goal you don't wait for a bus
    if (walk && walk <= 30) Object.defineProperty(trips, "walk", { value: walk }); // so close that no bus is worth it
    return trips;
  };
  if (q.prefer !== "fewest_changes") return ask();

  params.set("maxTransfers", "1");
  const direct = await ask();
  if (direct.length) return direct;
  params.delete("maxTransfers"); // this trip needs more changes: show the ones with the fewest
  return (await ask()).sort((a, b) => a.transfers - b.transfers);
}

// ---- turning the planner's answer into a small, tidy shape for the page ----

/** The planner sends each path as an "encoded polyline". This turns it into [[lat, lon], ...]. */
export function decodePolyline(str, precision = 6) {
  const factor = 10 ** precision;
  const points = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const axis of [0, 1]) {
      let shift = 0, result = 0, byte;
      do { byte = str.charCodeAt(i++) - 63; result |= (byte & 31) << shift; shift += 5; } while (byte >= 32);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta; else lon += delta;
    }
    points.push([lat / factor, lon / factor]);
  }
  return points;
}

const latLon = (p) => (p && p.lat != null ? [p.lat, p.lon] : null);

/** Doesn't it run at all, or does it only skip the stop where you get on ("from") or off ("to")? */
export function cancelState(leg, from = leg.from, to = leg.to) {
  const cancelReason = leg.cancelled ? "trip" : from?.cancelled ? "from" : to?.cancelled ? "to" : null;
  return { cancelled: !!cancelReason, cancelReason };
}

/** "RB75 (24521)" -> line "RB75", train number "24521" (the number is also on the platform display). */
export function lineName(displayName) {
  const m = String(displayName || "").match(/^(.+?)\s*\((\d+)\)$/);
  return m ? { line: m[1], number: m[2] } : { line: String(displayName || ""), number: "" };
}

/** A stop on the way. */
export const toStop = (s) => ({
  name: s.name,
  time: s.departure || s.arrival,
  planned: s.scheduledDeparture || s.scheduledArrival,
  pos: latLon(s),
  track: s.track || "",
  cancelled: !!s.cancelled, // the vehicle doesn't stop here today
});

/** Notices come with HTML in them. Plain text with line breaks; the page still escapes it. */
export function plainText(html) {
  const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", ndash: "–", mdash: "–", euro: "€", bull: "•", hellip: "…" };
  const code = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");
  return String(html || "")
    .replace(/<(script|style)\b[\s\S]*?(<\/\1\s*>|$)/gi, "")
    .replace(/<br\s*\/?>|<\/(p|li|div|tr|h\d)\s*>/gi, "\n").replace(/<li\b[^>]*>/gi, "• ").replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, dec, hex, name) => (dec ? code(+dec) : hex ? code(parseInt(hex, 16)) : NAMED[name] ?? all))
    .replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Official notices ("building work …") for this ride and its two stops, without repeats. */
function toAlerts(l) {
  const all = [...(l.alerts || []), ...(l.from?.alerts || []), ...(l.to?.alerts || [])];
  const seen = new Set();
  return all.map((a) => ({ title: plainText(a.headerText).replace(/\n+/g, " "), text: plainText(a.descriptionText).slice(0, 500).trim() }))
    .filter((a) => (a.title || a.text) && !seen.has(a.title + a.text) && seen.add(a.title + a.text)).slice(0, 5);
}

/** One leg of a trip: a ride (train, bus …) or a walk. */
export function toLeg(l) {
  return {
    mode: l.mode,                                   // WALK, BUS, SUBWAY, REGIONAL_RAIL …
    tripId: l.tripId || "",
    ...lineName(l.displayName || l.routeShortName || l.mode),
    headsign: l.headsign || "",                     // "towards …"
    direction: l.routeId ? `${l.routeId}|${l.directionId ?? ""}` : "", // same line, same way (to match other departures)
    from: l.from?.name,
    to: l.to?.name,
    fromStopId: l.from?.stopId || "",                // for "I took another one" (departures at this stop)
    toStopId: l.to?.stopId || "",
    fromPos: latLon(l.from),                        // exact boarding point (each side of a street is its own stop)
    toPos: latLon(l.to),
    fromLevel: l.from?.level ?? null,               // floor inside a station: 0 street, -1/-2 underground
    toLevel: l.to?.level ?? null,
    dep: l.from?.departure || l.startTime,          // live times …
    depPlanned: l.from?.scheduledDeparture || l.scheduledStartTime, // … and the timetable times
    arr: l.to?.arrival || l.endTime,
    arrPlanned: l.to?.scheduledArrival || l.scheduledEndTime,
    track: l.from?.track || "",                     // platform / stop letter
    trackPlanned: l.from?.scheduledTrack || "",
    toTrack: l.to?.track || "",
    realTime: !!l.realTime,
    ...cancelState(l),
    ...(ownFare(l) ? { noDticket: true } : {}),     // the Deutschlandticket isn't valid here, although it's a bus
    alerts: toAlerts(l),
    minutes: Math.round((l.duration || 0) / 60),
    meters: Math.round(l.distance || 0),
    path: l.legGeometry?.points ? decodePolyline(l.legGeometry.points, l.legGeometry.precision ?? 6) : [],
    stops: (l.intermediateStops || []).map(toStop),
    steps: (l.steps || []).map((s) => ({            // walking directions
      dir: s.relativeDirection || "",
      street: s.streetName || "",
      meters: Math.round(s.distance || 0),
      fromLevel: s.fromLevel ?? null,
      toLevel: s.toLevel ?? null,
    })),
  };
}

export function toTrip(it) {
  const legs = (it.legs || []).map(toLeg);
  return {
    start: it.startTime,
    end: it.endTime,
    minutes: Math.round((it.duration || 0) / 60),
    transfers: it.transfers ?? Math.max(0, legs.filter(isRide).length - 1),
    legs,
    cancelled: isCancelled({ legs }),
  };
}
