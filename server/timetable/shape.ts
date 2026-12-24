// The timetable's answers in the small, tidy shape the page uses (shared/contracts.ts).

import type { Alert, CancelReason, Leg, Pos, Ride, Stop, Trip } from "../../shared/contracts.ts";
import type { RawLeg, RawLine, RawStop, RawTrip } from "./planner.ts";

export const isRide = (leg: Leg): leg is Ride => leg.mode !== "WALK";
export const rides = (trip: Pick<Trip, "legs">): Ride[] => trip.legs.filter(isRide);
/** A trip can't be made if one of its rides is cancelled, or skips the stop where you get on or off. */
export const isCancelled = (trip: Pick<Trip, "legs">): boolean => rides(trip).some((l) => l.cancelled);
/** Working connections first, cancelled ones at the end (shown, so you know they don't run). */
export const cancelledLast = (trips: Trip[]): Trip[] => [...trips.filter((t) => !isCancelled(t)), ...trips.filter(isCancelled)];
/** A key that identifies a connection (same trains = same key), used to match a refreshed trip to the one on screen. */
export const tripKey = (trip: Pick<Trip, "legs">): string => rides(trip).map((l) => l.tripId || `${l.line}@${l.depPlanned}`).join("|");

// Buses with their own fares. The timetable calls them "BUS" like any other, so only the name tells. An ordinary airport bus stays.
const OWN_FARE = /lufthansa|flix\s*(bus|train)|blablacar|nicht in .* integriert/i;
export const ownFare = (l: RawLine): boolean => ["BUS", "COACH"].includes(l.mode) && [l.displayName, l.routeShortName, l.agencyName].some((x) => OWN_FARE.test(x || ""));

/** The timetable sends each path as an "encoded polyline". This turns it into [[lat, lon], ...]. */
export function decodePolyline(str: string, precision = 6): Pos[] {
  const factor = 10 ** precision;
  const points: Pos[] = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const axis of [0, 1]) {
      let shift = 0, result = 0, byte: number;
      do { byte = str.charCodeAt(i++) - 63; result |= (byte & 31) << shift; shift += 5; } while (byte >= 32);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta; else lon += delta;
    }
    points.push([lat / factor, lon / factor]);
  }
  return points;
}

const latLon = (p: RawStop | undefined): Pos | null => (p?.lat != null ? [p.lat, p.lon] : null);

/** Doesn't it run at all, or does it only skip the stop where you get on ("from") or off ("to")? */
export function cancelState(leg: RawLeg, from: RawStop | undefined = leg.from, to: RawStop | undefined = leg.to): { cancelled: boolean; cancelReason: CancelReason } {
  const cancelReason = leg.cancelled ? "trip" : from?.cancelled ? "from" : to?.cancelled ? "to" : null;
  return { cancelled: !!cancelReason, cancelReason };
}

/** "RB75 (24521)" -> line "RB75", train number "24521" (the number is also on the platform display). */
export function lineName(displayName: string | undefined): { line: string; number: string } {
  const m = String(displayName || "").match(/^(.+?)\s*\((\d+)\)$/);
  return m ? { line: m[1], number: m[2] } : { line: String(displayName || ""), number: "" };
}

/** A stop on the way. */
export const toStop = (s: RawStop): Stop => ({
  name: s.name!,
  time: (s.departure || s.arrival)!,
  planned: s.scheduledDeparture || s.scheduledArrival,
  pos: latLon(s),
  track: s.track || "",
  cancelled: !!s.cancelled, // the vehicle doesn't stop here today
});

/** Notices come with HTML in them. Plain text with line breaks; the page still escapes it. */
export function plainText(html: string | null | undefined): string {
  const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", ndash: "–", mdash: "–", euro: "€", bull: "•", hellip: "…" };
  const code = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "");
  return String(html || "")
    .replace(/<(script|style)\b[\s\S]*?(<\/\1\s*>|$)/gi, "")
    .replace(/<br\s*\/?>|<\/(p|li|div|tr|h\d)\s*>/gi, "\n").replace(/<li\b[^>]*>/gi, "• ").replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, dec: string, hex: string, name: string) => (dec ? code(+dec) : hex ? code(parseInt(hex, 16)) : NAMED[name] ?? all))
    .replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Official notices ("building work …") for this ride and its two stops, without repeats. */
function toAlerts(l: RawLeg): Alert[] {
  const all = [...(l.alerts || []), ...(l.from?.alerts || []), ...(l.to?.alerts || [])];
  const seen = new Set<string>();
  return all.map((a) => ({ title: plainText(a.headerText).replace(/\n+/g, " "), text: plainText(a.descriptionText).slice(0, 500).trim() }))
    .filter((a) => (a.title || a.text) && !seen.has(a.title + a.text) && seen.add(a.title + a.text)).slice(0, 5);
}

/** One leg of a trip: a ride (train, bus …) or a walk. */
export function toLeg(l: RawLeg): Leg {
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
  } as Leg;                                         // the timetable's word: it always sends names and times
}

export function toTrip(it: RawTrip): Trip {
  const legs = (it.legs || []).map(toLeg);
  return {
    start: it.startTime,
    end: it.endTime,
    minutes: Math.round((it.duration || 0) / 60),
    transfers: it.transfers ?? Math.max(0, rides({ legs }).length - 1),
    legs,
    cancelled: isCancelled({ legs }),
  };
}
