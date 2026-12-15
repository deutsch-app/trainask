// Route planning with Transitous / MOTIS (open timetable data + live delays), and the trip shape the page uses.

import { config } from "./config.js";

/** GET from the route planner. */
export async function routerGet(pathAndQuery) {
  const res = await fetch(config.routing.url + pathAndQuery, {
    headers: { "User-Agent": config.routing.userAgent, Accept: "application/json" },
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
const coveredByDticket = (trip) =>
  trip.legs.every((l) => !isRide(l) || (!LONG_DISTANCE_MODES.includes(l.mode) && !LONG_DISTANCE_LINES.test(l.line)));

/** A key that identifies a connection (same trains = same key), used to match a refreshed trip to the one on screen. */
export const tripKey = (trip) => trip.legs.filter(isRide).map((l) => l.tripId || `${l.line}@${l.depPlanned}`).join("|");

/**
 * Plan connections between two "lat,lon" points.
 * @param {object} q { time, arriveBy, prefer, dticket }
 */
export async function plan(fromPlace, toPlace, q = {}) {
  const params = new URLSearchParams({ fromPlace, toPlace, numItineraries: "5" });
  if (q.time) params.set("time", new Date(q.time).toISOString());
  if (q.arriveBy) params.set("arriveBy", "true");
  if (q.dticket || q.prefer === "no_highspeed") params.set("transitModes", DTICKET_MODES);
  if (q.prefer === "fewest_changes") params.set("maxTransfers", "1");

  const data = await routerGet(`/api/v5/plan?${params}`);
  const trips = (data.itineraries || []).map(toTrip);
  return q.dticket ? trips.filter(coveredByDticket) : trips; // double-check: no long-distance trains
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

/** One leg of a trip: a ride (train, bus …) or a walk. */
export function toLeg(l) {
  return {
    mode: l.mode,                                   // WALK, BUS, SUBWAY, REGIONAL_RAIL …
    tripId: l.tripId || "",
    line: l.displayName || l.routeShortName || l.mode,
    headsign: l.headsign || "",                     // "towards …"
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
    cancelled: !!l.cancelled,
    minutes: Math.round((l.duration || 0) / 60),
    meters: Math.round(l.distance || 0),
    path: l.legGeometry?.points ? decodePolyline(l.legGeometry.points, l.legGeometry.precision ?? 6) : [],
    stops: (l.intermediateStops || []).map((s) => ({
      name: s.name,
      time: s.departure || s.arrival,
      planned: s.scheduledDeparture || s.scheduledArrival,
      pos: latLon(s),
      track: s.track || "",
    })),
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
  };
}
