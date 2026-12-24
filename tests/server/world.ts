// A small made-up Germany that answers like the timetable service and the AI: always the same answer to the same question.

import type { RawDeparture, RawLeg, RawPlace, RawStop, RawTrip } from "../../server/timetable/planner.ts";

const MIN = 60_000;
interface Town { name: string; id: string; lat: number; lon: number; city: string; rail: boolean }
const T = (name: string, id: string, lat: number, lon: number, city: string, rail = true): Town => ({ name, id: `de-DELFI_de:${id}`, lat, lon, city, rail });
const STOPS = [
  T("Darmstadt Hauptbahnhof", "06411:4734", 49.8728, 8.6303, "Darmstadt"), T("Darmstadt Luisenplatz", "06411:4000", 49.8727, 8.6516, "Darmstadt", false), T("Darmstadt Nord", "06411:4740", 49.8911, 8.6553, "Darmstadt"),
  T("Frankfurt (Main) Hauptbahnhof", "06412:10", 50.1071, 8.6638, "Frankfurt am Main"), T("Frankfurt Dom/Römer", "06412:20", 50.1109, 8.6837, "Frankfurt am Main", false), T("Mainz Hauptbahnhof", "07315:1", 50.0013, 8.2589, "Mainz"),
  T("Köln Hbf", "05315:11", 50.943, 6.959, "Köln"), T("München Hbf", "09162:1", 48.1402, 11.5583, "München"), T("Ulm Hauptbahnhof", "08421:1", 48.3994, 9.9829, "Ulm"), T("Berlin Hauptbahnhof", "11000:1", 52.5251, 13.3694, "Berlin"),
  T("Hamburg Hbf", "02000:1", 53.5528, 10.0067, "Hamburg"), T("Heidelberg Hauptbahnhof", "08221:1", 49.4036, 8.6755, "Heidelberg"),
];
const TOWNS = [...new Map(STOPS.map((s) => [s.city, s])).values()];
const PLACES = [{ name: "McFit", lat: 49.8715, lon: 8.6402, city: "Darmstadt" }, { name: "McFit", lat: 50.1099, lon: 8.6701, city: "Frankfurt am Main" }, { name: "Schloss Neuschwanstein", lat: 47.5576, lon: 10.7498, city: "Schwangau" }];

/** The same number for the same text, 0 to 1. */
export function dice(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}
const iso = (at: number) => new Date(at).toISOString();
const plain = (x: string) => x.toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").split(/[^a-z]+/).filter((w) => w.length > 2 && w !== "hbf");
const areas = (city: string) => [{ name: city, adminLevel: 6, default: true }];

function geocode(text: string, type: string | null): RawPlace[] {
  const want = plain(text), fits = (name: string) => want.some((w) => plain(name).some((n) => n.startsWith(w) || (w.length > 4 && w.startsWith(n))));
  return [
    ...(type === "STOP" ? [] : TOWNS.filter((t) => fits(t.city)).map((t) => ({ type: "PLACE", category: "place_4", name: t.city, id: `town-${t.city}`, lat: t.lat + 0.001, lon: t.lon, country: "DE", areas: areas(t.city), importance: 0.4 }))),
    ...STOPS.filter((s) => fits(`${s.name} ${s.city}`)).map((s) => ({ type: "STOP", name: s.name, id: s.id, lat: s.lat, lon: s.lon, country: "DE", areas: areas(s.city), importance: s.rail ? 0.07 : 0.01, modes: s.rail ? ["REGIONAL_RAIL", "BUS"] : ["BUS", "TRAM"] })),
    ...(type === "STOP" ? [] : PLACES.filter((p) => fits(p.name)).map((p) => ({ type: "PLACE", category: "gym", id: `p-${p.name}-${p.city}`, ...p, country: "DE", areas: areas(p.city), importance: 0.01 }))),
  ] as unknown as RawPlace[];
}

const near = (lat: number, lon: number) => STOPS.map((s) => ({ s, d: Math.hypot(s.lat - lat, (s.lon - lon) * 0.64) * 111_320 })).sort((a, b) => a.d - b.d);
const LINES = [["RE 60 (4567)", "REGIONAL_RAIL"], ["S3", "SUBURBAN"], ["ICE 123", "HIGHSPEED_RAIL"], ["K", "BUS"], ["RB 82", "REGIONAL_RAIL"], ["9", "TRAM"], ["IC 2024", "LONG_DISTANCE"]] as const;

/** One vehicle: everything about it is in its id, "4~50.1~8.6~48.1~11.5~minute". */
function vehicle(id: string): RawLeg {
  const [line, aLat, aLon, bLat, bLon, minute] = id.split("~").map(Number), at = minute * MIN, [displayName, mode] = LINES[line % LINES.length];
  const start = near(aLat, aLon)[0].s, end = near(bLat, bLon)[0].s, long = 20 + Math.floor(dice(id) * 60);
  const late = dice(`${id}late`) < 0.4 ? Math.floor(dice(`${id}l`) * 12) : 0, cancelled = dice(`${id}gone`) < 0.12, live = dice(`${id}live`) < 0.8;
  const stop = (name: string, stopId: string, lat: number, lon: number, m: number, o: Partial<RawStop> = {}): RawStop => {
    const planned = iso(at + m * MIN), real = iso(at + (m + (live ? late : 0)) * MIN), track = String(1 + Math.floor(dice(id + name) * 12));
    return { name, stopId, lat, lon, arrival: real, departure: real, scheduledArrival: planned, scheduledDeparture: planned, track, scheduledTrack: dice(`${id}${name}t`) < 0.1 ? "99" : track, ...o } as RawStop;
  };
  const between = [0.3, 0.6, 0.85].map((f, i) => stop(`Halt ${i + 1} ${displayName}`, `de-DELFI_de:9${line}:${i}:1:1`, aLat + (bLat - aLat) * f, aLon + (bLon - aLon) * f, Math.round(long * f), dice(`${id}${i}`) < 0.06 ? { cancelled: true } : {}));
  return {
    mode, tripId: id, displayName, headsign: end.name, routeId: `r${line}`, directionId: "0", agencyName: "DB", realTime: live, ...(cancelled ? { cancelled: true } : {}), duration: long * 60, distance: 1000,
    from: stop(start.name, `${start.id}:1:1`, start.lat, start.lon, 0), to: stop(end.name, `${end.id}:2:2`, end.lat, end.lon, long), intermediateStops: between,
    startTime: iso(at + (live ? late : 0) * MIN), endTime: iso(at + (long + (live ? late : 0)) * MIN), scheduledStartTime: iso(at), scheduledEndTime: iso(at + long * MIN),
    ...(dice(`${id}a`) < 0.2 ? { alerts: [{ headerText: "Bauarbeiten", descriptionText: "<b>Bitte</b> früher &amp; anders fahren" }] } : {}),
    legGeometry: { points: "_p~iF~ps|U_ulLnnqC_mqNvxq`@", precision: 5 },
  } as unknown as RawLeg;
}

const spot = (place: string): [number, number] => {
  const m = place.match(/^(-?[\d.]+),(-?[\d.]+)$/);
  if (m) return [Number(m[1]), Number(m[2])];
  const s = STOPS.find((x) => place.startsWith(x.id)) ?? STOPS[Math.floor(dice(place) * STOPS.length)];
  return [s.lat, s.lon];
};
const foot = (from: RawStop | object, to: RawStop | object, at: number, minutes: number) => ({ mode: "WALK", from, to, startTime: iso(at), endTime: iso(at + minutes * MIN), duration: minutes * 60, distance: minutes * 75, steps: [{ relativeDirection: "LEFT", streetName: "Hauptstraße", distance: 40 }] }) as unknown as RawLeg;

function plan(q: URLSearchParams): { itineraries: RawTrip[]; direct: RawTrip[] } {
  const [aLat, aLon] = spot(q.get("fromPlace")!), [bLat, bLon] = spot(q.get("toPlace")!), at = Math.floor(Date.parse(q.get("time") ?? iso(Date.now())) / MIN);
  const arrive = q.get("arriveBy") === "true", seed = `${q.get("fromPlace")}|${q.get("toPlace")}`, modes = q.get("transitModes"), most = Number(q.get("maxTransfers") ?? 9);
  const itineraries = [0, 1, 2, 3, 4].flatMap((n): RawTrip[] => {
    const minute = at + (arrive ? -150 : 6) + n * 13, changes = Math.floor(dice(`${seed}c${n}`) * 3);
    const legs: RawLeg[] = [];
    let when = minute;
    for (let i = 0; i <= changes; i++) {
      const line = Math.floor(dice(`${seed}${n}${i}`) * LINES.length), f = (i + 1) / (changes + 1);
      if (modes && !modes.includes(LINES[line][1])) return [];
      const run = vehicle([line, aLat + (bLat - aLat) * (i / (changes + 1)), aLon + (bLon - aLon) * (i / (changes + 1)), aLat + (bLat - aLat) * f, aLon + (bLon - aLon) * f, when].join("~"));
      if (!i) legs.push(foot({ name: "START", lat: aLat, lon: aLon }, run.from, (when - 5) * MIN, 5));
      else legs.push(foot(legs.at(-1)!.to, run.from, (when - 6) * MIN, 3));
      legs.push(run);
      when = Math.ceil(Date.parse(run.scheduledEndTime!) / MIN) + 8;
    }
    if (changes > most) return [];
    const end = Date.parse(legs.at(-1)!.endTime!);
    return [{ startTime: legs[0].startTime!, endTime: iso(end), duration: (end - Date.parse(legs[0].startTime!)) / 1000, transfers: changes, legs }];
  });
  const walk = Math.round(Math.hypot(aLat - bLat, (aLon - bLon) * 0.64) * 111_320 / 75), now = at * MIN;
  return { itineraries, direct: walk < 60 ? [{ startTime: iso(now), endTime: iso(now + walk * MIN), duration: walk * 60, transfers: 0, legs: [foot({ name: "START", lat: aLat, lon: aLon }, { name: "END", lat: bLat, lon: bLon }, now, walk)] }] : [] };
}

function board(q: URLSearchParams): RawDeparture[] {
  const [lat, lon] = spot(q.get("stopId")!), from = Math.ceil(Date.parse(q.get("time") ?? iso(Date.now())) / MIN / 4) * 4, all = q.get("fetchStops") === "true";
  return Array.from({ length: 24 }, (_, i): RawDeparture => {
    const minute = from + i * 4, to = STOPS[Math.floor(dice(`${lat}${minute}`) * STOPS.length)], run = vehicle([Math.floor(dice(`${minute}line`) * LINES.length), lat, lon, to.lat, to.lon, minute].join("~"));
    return { ...run, place: run.from, tripTo: run.to, tripFrom: run.from, tripCancelled: !!run.cancelled, ...(all ? { nextStops: [...run.intermediateStops!, run.to] } : {}) } as unknown as RawDeparture;
  });
}

const num = (x: string | null) => x!.split(",").map(Number);
function answer(url: URL): unknown {
  const q = url.searchParams, path = url.pathname;
  if (path.endsWith("/reverse-geocode")) { const [lat, lon] = num(q.get("place")); return near(lat, lon).slice(0, 5).map(({ s, d }) => ({ type: "STOP", name: s.name, id: s.id, lat: s.lat, lon: s.lon, score: d, modes: s.rail ? ["REGIONAL_RAIL"] : ["BUS"], importance: 0.05 })); }
  if (path.endsWith("/geocode")) return geocode(q.get("text")!, q.get("type"));
  if (path.endsWith("/map/stops")) { const [a, b] = num(q.get("min")), [c, d] = num(q.get("max")); return STOPS.filter((s) => s.lat > a && s.lat < c && s.lon > b && s.lon < d).map((s) => ({ name: s.name, stopId: s.id, lat: s.lat, lon: s.lon, modes: s.rail ? ["REGIONAL_RAIL"] : ["BUS"], importance: 0.05 })); }
  if (path.endsWith("/plan")) return plan(q);
  if (path.endsWith("/trip")) return { legs: [vehicle(q.get("tripId")!)] };
  if (path.endsWith("/stoptimes")) return { stopTimes: board(q), place: { name: near(...spot(q.get("stopId")!))[0].s.name, lat: spot(q.get("stopId")!)[0], lon: spot(q.get("stopId")!)[1] } };
  if (path.endsWith("/map/trips")) {
    const at = Math.floor(Date.now() / MIN) - 4;
    return [0, 3, 4].map((line) => { const run = vehicle([line, 49.8728, 8.6303, 49.8911, 8.6553, at - line].join("~")), end = (s: RawStop) => ({ name: s.name, stopId: s.stopId, lat: s.lat, lon: s.lon });
      return { mode: run.mode, trips: [{ tripId: run.tripId, displayName: run.displayName }], from: end(run.from), to: end(run.to), departure: iso((at - line) * MIN), arrival: iso((at - line + 12) * MIN), scheduledDeparture: iso((at - line) * MIN), realTime: true }; });
  }
  throw new Error(`the made-up world doesn't know ${path}`);
}

/** What the AI "understands". */
function read(text: string): object {
  if (/zwei fragen/i.test(text)) return { trips: [{ to: "Mainz Hbf", day: "tomorrow", clock: "09:00" }, { from: "Mainz Hbf", to: "Köln Hbf" }] };
  if (/zwischen 8 und 9/i.test(text)) return { to: "Mainz Hbf", clock: "08:00" };
  if (/friday|freitag/i.test(text)) return { from: "Darmstadt Hbf", to: "Köln Hbf", day: "friday", clock: "09:00", arriveBy: true, lateOk: 10, early: 5 };
  if (/kaputt/i.test(text)) return {};
  return { from: "Ulm Hbf", to: "München Hbf", prefer: "fewest_changes" };
}

/** Everything the server asks of the world. asked: "path?query" of each question to the timetable. */
export function world(asked: string[] = []): (url: string, init?: { body?: string }) => Promise<Response> {
  return async (url, init) => {
    if (!url.includes("/api/v")) {
      const text = String((JSON.parse(init?.body ?? "{}") as { messages?: { content: string }[] }).messages?.[0].content ?? "").split("Msg: ").pop()!;
      return Response.json({ choices: [{ message: { content: JSON.stringify(read(text)) } }], usage: { total_tokens: 800 } });
    }
    const u = new URL(url);
    asked.push(u.pathname + u.search);
    return Response.json(answer(u));
  };
}
