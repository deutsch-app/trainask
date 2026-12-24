// The live station: every platform and the trains (or buses and trams) of the next 30 minutes.
// Many regional trains come without a platform in the open data. They keep track "": a platform is never guessed.

import type { Pos, RideMode, StationAnswer, StationKind, StationTrain } from "../../shared/contracts.ts";
import { memory } from "../memory.ts";
import { km } from "./geo.ts";
import { bestStops, nearestStops, stopsInBox } from "./nearby.ts";
import { routerGet, type RawBoard, type RawDeparture, type RawPlace, type RawStop } from "./planner.ts";
import { lineName } from "./shape.ts";

const MIN = 60_000, AHEAD = 30 * MIN, MAX = 120, FRESH = 15_000;
const MODES: Record<StationKind, string[]> = {
  rail: ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL", "REGIONAL_FAST_RAIL", "REGIONAL_RAIL", "SUBURBAN"],
  road: ["SUBWAY", "TRAM", "BUS"],
};
const ms = (iso: string) => Date.parse(iso);

const boards = memory<StationAnswer>(FRESH, 200);
const towns = memory<string>(10 * MIN, 500);
const near = memory<string[]>(10 * MIN, 500);
const known = new Map<string, string[]>(); // station -> platforms seen since the server started, so an empty one stays on the picture

/** "4 A-C" -> platform "4", section "A-C"; "Bstg. 7" -> "7". Bus bays such as "4 Ost" keep their full name. */
export function platformOf(track: string | undefined, kind: StationKind = "rail"): { track: string; section: string } {
  const name = String(track || "").trim().replace(/^(Bstg|Bussteig|Steig|Gleis|Gl|Pl)(\.\s*|\s+|(?=\d))(?=\S)/i, "");
  const m = kind === "rail" && name.match(/^(\d+)\s*([A-Z](?:\s*[-–]\s*[A-Z])?)$/);
  return m ? { track: m[1], section: m[2].replace(/\s/g, "") } : { track: name, section: "" };
}

const leaves = (place: RawStop) => place.departure || place.scheduledDeparture;
/** One departure (or the arrival of a train that ends here) from the planner in the shape the page uses. */
function toTrain(s: RawDeparture, kind: StationKind): StationTrain {
  const p = s.place, arr = p.arrival || p.scheduledArrival || null, ends = !leaves(p); // ends here: only an arrival
  const dep = (leaves(p) || arr)!;
  return {
    tripId: s.tripId!, ...lineName(s.displayName || s.routeShortName || s.mode), mode: s.mode as RideMode, headsign: s.headsign || "",
    arr, arrPlanned: p.scheduledArrival || arr, dep, planned: p.scheduledDeparture || (ends && p.scheduledArrival) || dep,
    realTime: !!s.realTime, cancelled: !!(s.cancelled || s.tripCancelled || p.cancelled),
    ...platformOf(p.track, kind), trackPlanned: platformOf(p.scheduledTrack, kind).track,
    starts: !arr, ends, from: ends ? s.tripFrom?.name || "" : "", last: s.tripTo?.name || "", stopId: p.stopId || "",
  };
}

const plain = (x: string) => x.toLowerCase().replace(/hauptbahnhof/g, "hbf").replace(/[^\p{L}\d]+/gu, " ").trim();
/** The same train from two timetables? Different train numbers or platforms mean two trains. */
function sameTrain(a: StationTrain, b: StationTrain): boolean {
  if (a.tripId === b.tripId) return a.planned === b.planned;
  if (a.line !== b.line || Math.floor(ms(a.planned) / MIN) !== Math.floor(ms(b.planned) / MIN)) return false;
  if (a.track && b.track && a.track !== b.track) return false;
  if (a.number && b.number) return a.number === b.number;
  if (a.cancelled !== b.cancelled) return false; // the replacement for a cancelled one runs
  return plain(a.headsign) === plain(b.headsign);
}
/** Of two copies the one that knows the platform wins, then the one with live times. Nothing the other one knows is lost. */
function merge(a: StationTrain, b: StationTrain): StationTrain {
  const worth = (x: StationTrain) => (x.track ? 2 : 0) + (x.realTime ? 1 : 0);
  const [best, other] = worth(b) > worth(a) ? [b, a] : [a, b];
  const live = !best.realTime && other.realTime ? { arr: other.arr, dep: other.dep, realTime: true } : null;
  return {
    ...best, ...live, number: best.number || other.number, arr: live?.arr || best.arr || other.arr, arrPlanned: best.arrPlanned || other.arrPlanned,
    starts: best.starts && other.starts, cancelled: best.cancelled || other.cancelled,
  };
}

const natural = new Intl.Collator("de", { numeric: true }).compare;

/** The timetable's departures -> platforms and trains. Pure, so it can be tested. */
export function boardFrom(stopTimes: (RawDeparture | null)[], kind: StationKind, now = Date.now()): Pick<StationAnswer, "platforms" | "trains"> {
  const all: StationTrain[] = [];
  for (const s of stopTimes) {
    if (!s?.tripId || !s.place || !(leaves(s.place) || s.place.arrival || s.place.scheduledArrival)) continue;
    const train = toTrain(s, kind), i = all.findIndex((x) => sameTrain(x, train));
    if (i < 0) all.push(train); else all[i] = merge(all[i], train);
  }
  return {
    platforms: [...new Set(all.flatMap((x) => [x.track, x.trackPlanned]).filter(Boolean))].sort(natural),
    trains: all.filter((x) => ms(x.dep) >= now - (x.ends ? 4 : 1) * MIN && Math.min(ms(x.dep), ms(x.arr || x.dep)) <= now + AHEAD)
      .sort((a, b) => ms(a.dep) - ms(b.dep)).slice(0, MAX),
  };
}

/** The name most of the entries use ("Hbf" and "Hbf tief" are one station). */
function commonName(stopTimes: RawDeparture[]): string {
  const count = new Map<string, number>();
  for (const { place } of stopTimes) if (place?.name) count.set(place.name, (count.get(place.name) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

/** Some stations are only called "Hauptbahnhof" in the timetable (Stuttgart): then the name from the map, with the town. */
const bare = (name: string | undefined) => /^(Hauptbahnhof|Hbf|Bahnhof|Bf)$/i.test(name || "");
const withTown = (name: string, at: Partial<RawStop> | undefined): Promise<string> => (!bare(name) || at?.lat == null || at.lon == null ? Promise.resolve(name)
  : townAt(name, [at.lat, at.lon]).catch(() => name));
const townAt = (name: string, at: Pos) => towns(`${at[0].toFixed(3)},${at[1].toFixed(3)}`, async () =>
  (await nearestStops(at)).find((p) => /.\s+(Hauptbahnhof|Hbf|Bahnhof|Bf)\b/i.test(p.name || ""))?.name || name);

async function loadBoard(id: string, kind: StationKind): Promise<StationAnswer> {
  const start = new Date(Date.now() - 3 * MIN).toISOString();
  const ask = (more: string) => routerGet<RawBoard>(`/api/v5/stoptimes?stopId=${encodeURIComponent(id)}&${more}&mode=${MODES[kind].join(",")}`);
  // trains that end here have no departure: without them their platform would look free
  const [r, came] = await Promise.all([ask(`n=120&time=${start}`), kind === "rail" ? ask(`n=60&arriveBy=true&direction=LATER&time=${start}`).catch(() => null) : null]);
  const list = (x: RawBoard | null) => (Array.isArray(x?.stopTimes) ? x.stopTimes.filter((s): s is RawDeparture => !!s?.place) : []);
  const sent = [...list(r), ...list(came).filter((s) => !leaves(s.place))];
  // a train signed only "Hauptbahnhof": the town comes from the map, asked once per place. The answer is shared, so it is copied, not changed
  const stopTimes = await Promise.all(sent.map(async (s) => {
    const k = !leaves(s.place) ? "tripFrom" : bare(s.headsign || "Bahnhof") ? "tripTo" : null, end = k && s[k];
    return k && end && bare(end.name) ? { ...s, [k]: { ...end, name: await withTown(end.name!, end) } } : s;
  }));
  const board = boardFrom(stopTimes, kind), key = `${id}|${kind}`;
  const platforms = [...new Set([...(known.get(key) || []), ...board.platforms])].sort(natural);
  if (platforms.length) {
    known.delete(key);
    known.set(key, platforms);
    if (known.size > 500) known.delete(known.keys().next().value!);
  }
  const called = r?.place?.name || commonName(stopTimes);
  const at = r?.place?.lat != null ? r.place : stopTimes.find((s) => s.place?.name === called)?.place;
  const stop = await withTown(called, at);
  return { id, stop, place: at?.lat != null ? `${at.lat},${at.lon}` : "", kind, checked: new Date().toISOString(), platforms, trains: board.trains };
}

/** The board of one station, the same for everybody who asks within 15 s. */
export const boardOf = (id: string, kind: StationKind): Promise<StationAnswer> => boards(`${id}|${kind}`, () => loadBoard(id, kind));

const serves = (kind: StationKind) => (p: RawPlace) => p.modes?.some((m) => MODES[kind].includes(m));
/** Station ids to try around a position, best first. For trains only stops where trains call, if there are any. */
export const stationsNear = ([lat, lon]: Pos, kind: StationKind): Promise<string[]> => near(`${lat.toFixed(3)},${lon.toFixed(3)}|${kind}`, async () => {
  const all = await nearestStops([lat, lon]), fits = all.filter(serves(kind));
  if (fits.length || kind === "road") return bestStops(fits.length ? fits : all);
  for (const far of [0.07, 0.25]) { // only bus stops around you: the nearest station with trains, up to about 25 km away
    const stations = (await stopsInBox([lat, lon], far).catch(() => [])).filter(serves(kind));
    if (stations.length) return bestStops(stations.map((p) => ({ ...p, id: p.id || p.stopId, score: km([lat, lon], [p.lat, p.lon]) * 1000 })));
  }
  return bestStops(all);
});

/** A platform's id -> the whole station first, then the id as it came. */
export function wholeStation(id: string): string[] {
  const m = id.match(/_(de:\d+:\d+)/);
  return m ? [...new Set([`de-DELFI_${m[1]}`, id])] : [id];
}
