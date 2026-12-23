// The live station: every platform and the trains (or buses and trams) of the next 30 minutes.
//   POST /api/station  { stopId } or { lat, lon } or { name }, and kind "rail" | "road"
// Many regional trains come without a platform in the open data. They keep track "" – a platform is never guessed.

import { routerGet, lineName } from "./routing.js";
import { findPlace, core, km } from "./places.js";
import { bestStops } from "./switch.js";
import * as check from "./check.js";
import { msg, pickLang, UserError } from "./i18n.js";

/** The place with this name – never another one: "Koeln" is Köln, but "Soest" stays Soest. An unclear name is an error. */
async function findStation(name, lang) {
  const spelled = name.replace(/([aou])e/gi, (_, v) => `${v}\u0308`.normalize("NFC"));
  const [first, second] = await Promise.allSettled([...new Set([name, spelled])].map((n) => findPlace(n, { strict: true, lang })));
  const same = [first, second].find((r) => r?.status === "fulfilled" && core(r.value.name) === core(name));
  const best = same || [first, second].find((r) => r?.status === "fulfilled");
  if (!best) throw first.reason;
  return best.value;
}

const MIN = 60_000, AHEAD = 30 * MIN, MAX = 120, FRESH = 15_000;
const MODES = {
  rail: ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL", "REGIONAL_FAST_RAIL", "REGIONAL_RAIL", "SUBURBAN"],
  road: ["SUBWAY", "TRAM", "BUS"],
};
const ms = (iso) => Date.parse(iso);

/** A small memory that forgets its oldest entry. Running requests are shared; failed ones are not kept. */
function memory(keep, size) {
  const saved = new Map();
  return (key, load) => {
    const hit = saved.get(key);
    if (hit && Date.now() - hit.at < keep) return hit.value;
    const entry = { at: Date.now(), value: load() };
    saved.delete(key);
    saved.set(key, entry);
    if (saved.size > size) saved.delete(saved.keys().next().value);
    entry.value.catch(() => { if (saved.get(key) === entry) saved.delete(key); });
    return entry.value;
  };
}
const boards = memory(FRESH, 200);
const found = memory(10 * MIN, 500);
const known = new Map(); // station -> platforms seen since the server started, so an empty one stays on the picture

/** "4 A-C" -> platform "4", section "A-C"; "Bstg. 7" -> "7". Bus bays such as "4 Ost" keep their full name. */
export function platformOf(track, kind = "rail") {
  const name = String(track || "").trim().replace(/^(Bstg|Bussteig|Steig|Gleis|Gl|Pl)(\.\s*|\s+|(?=\d))(?=\S)/i, "");
  const m = kind === "rail" && name.match(/^(\d+)\s*([A-Z](?:\s*[-–]\s*[A-Z])?)$/);
  return m ? { track: m[1], section: m[2].replace(/\s/g, "") } : { track: name, section: "" };
}

const leaves = (place) => place.departure || place.scheduledDeparture;
/** One departure (or the arrival of a train that ends here) from the planner in the shape the page uses. */
function toTrain(s, kind) {
  const p = s.place, arr = p.arrival || p.scheduledArrival || null, ends = !leaves(p); // ends here: only an arrival
  const dep = leaves(p) || arr;
  return {
    tripId: s.tripId, ...lineName(s.displayName || s.routeShortName || s.mode), mode: s.mode, headsign: s.headsign || "",
    arr, arrPlanned: p.scheduledArrival || arr, dep, planned: p.scheduledDeparture || (ends && p.scheduledArrival) || dep,
    realTime: !!s.realTime, cancelled: !!(s.cancelled || s.tripCancelled || p.cancelled),
    ...platformOf(p.track, kind), trackPlanned: platformOf(p.scheduledTrack, kind).track,
    starts: !arr, ends, from: ends ? s.tripFrom?.name || "" : "", last: s.tripTo?.name || "", stopId: p.stopId || "",
  };
}

const plain = (x) => x.toLowerCase().replace(/hauptbahnhof/g, "hbf").replace(/[^\p{L}\d]+/gu, " ").trim();
/** The same train from two timetables? Different train numbers or platforms mean two trains. */
function sameTrain(a, b) {
  if (a.tripId === b.tripId) return a.planned === b.planned;
  if (a.line !== b.line || Math.floor(ms(a.planned) / MIN) !== Math.floor(ms(b.planned) / MIN)) return false;
  if (a.track && b.track && a.track !== b.track) return false;
  if (a.number && b.number) return a.number === b.number;
  if (a.cancelled !== b.cancelled) return false; // the replacement for a cancelled one runs
  return plain(a.headsign) === plain(b.headsign);
}
/** Of two copies the one that knows the platform wins, then the one with live times. Nothing the other one knows is lost. */
function merge(a, b) {
  const worth = (x) => (x.track ? 2 : 0) + (x.realTime ? 1 : 0);
  const [best, other] = worth(b) > worth(a) ? [b, a] : [a, b];
  const live = !best.realTime && other.realTime ? { arr: other.arr, dep: other.dep, realTime: true } : {};
  return {
    ...best, ...live, number: best.number || other.number, arr: live.arr || best.arr || other.arr, arrPlanned: best.arrPlanned || other.arrPlanned,
    starts: best.starts && other.starts, cancelled: best.cancelled || other.cancelled,
  };
}

const natural = new Intl.Collator("de", { numeric: true }).compare;

/** The planner's departures -> platforms and trains. Pure, so it can be tested. */
export function boardFrom(stopTimes, kind, now = Date.now()) {
  const all = [];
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
function commonName(stopTimes) {
  const count = new Map();
  for (const { place } of stopTimes) if (place?.name) count.set(place.name, (count.get(place.name) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

/** Some stations are only called "Hauptbahnhof" in the timetable (Stuttgart): then the name from the map, with the town. */
const bare = (name) => /^(Hauptbahnhof|Hbf|Bahnhof|Bf)$/i.test(name || "");
const withTown = (name, at) => (!bare(name) || at?.lat == null ? name : found(`town|${at.lat.toFixed(3)},${at.lon.toFixed(3)}`, async () => {
  const r = await routerGet(`/api/v1/reverse-geocode?place=${at.lat},${at.lon}&type=STOP`);
  return (Array.isArray(r) ? r : []).find((p) => /.\s+(Hauptbahnhof|Hbf|Bahnhof|Bf)\b/i.test(p.name || ""))?.name || name;
}).catch(() => name));

async function loadBoard(id, kind) {
  const start = new Date(Date.now() - 3 * MIN).toISOString();
  const ask = (more) => routerGet(`/api/v5/stoptimes?stopId=${encodeURIComponent(id)}&${more}&mode=${MODES[kind].join(",")}`);
  // trains that end here have no departure: without them their platform would look free
  const [r, came] = await Promise.all([ask(`n=120&time=${start}`), kind === "rail" ? ask(`n=60&arriveBy=true&direction=LATER&time=${start}`).catch(() => null) : null]);
  const list = (x) => (Array.isArray(x?.stopTimes) ? x.stopTimes.filter((s) => s?.place) : []);
  const stopTimes = [...list(r), ...list(came).filter((s) => !leaves(s.place))];
  // a train signed only "Hauptbahnhof": the town comes from the map, asked once per place
  await Promise.all(stopTimes.flatMap((s) => [!leaves(s.place) ? "tripFrom" : bare(s.headsign || "Bahnhof") && "tripTo"].filter((k) => k && bare(s[k]?.name)).map(async (k) => { s[k] = { ...s[k], name: await withTown(s[k].name, s[k]) }; })));
  const board = boardFrom(stopTimes, kind), key = `${id}|${kind}`;
  const platforms = [...new Set([...(known.get(key) || []), ...board.platforms])].sort(natural);
  if (platforms.length) {
    known.delete(key);
    known.set(key, platforms);
    if (known.size > 500) known.delete(known.keys().next().value);
  }
  const called = r?.place?.name || commonName(stopTimes);
  const at = r?.place?.lat != null ? r.place : stopTimes.find((s) => s.place?.name === called)?.place;
  const stop = await withTown(called, at);
  return { id, stop, place: at?.lat != null ? `${at.lat},${at.lon}` : "", kind, checked: new Date().toISOString(), platforms, trains: board.trains };
}

const serves = (kind) => (p) => p.modes?.some((m) => MODES[kind].includes(m));
/** Station ids to try around a position, best first. For trains only stops where trains call, if there are any. */
const stopsNear = (lat, lon, kind) => found(`${lat.toFixed(3)},${lon.toFixed(3)}|${kind}`, async () => {
  const r = await routerGet(`/api/v1/reverse-geocode?place=${lat},${lon}&type=STOP`);
  const all = Array.isArray(r) ? r : [], fits = all.filter(serves(kind));
  if (fits.length || kind === "road") return bestStops(fits.length ? fits : all);
  for (const far of [0.07, 0.25]) { // only bus stops around you: the nearest station with trains, up to about 25 km away
    const box = await routerGet(`/api/v1/map/stops?min=${lat - far},${lon - far * 1.6}&max=${lat + far},${lon + far * 1.6}`).catch(() => null);
    const stations = (Array.isArray(box) ? box : []).filter(serves(kind));
    if (stations.length) return bestStops(stations.map((p) => ({ ...p, id: p.id || p.stopId, score: km([lat, lon], [p.lat, p.lon]) * 1000 })));
  }
  return bestStops(all);
});

/** "München" is a city, but on a station board you mean its station. */
const placeNamed = (name, lang) => found(`name|${name.trim().toLowerCase()}|${lang}`, async () => {
  const p = await findStation(name, lang);
  if (p.kind === "station") return p;
  // a city: its main station, not just any stop that has the city's name (the airport, say)
  const main = await findPlace(`${p.name} Hbf`, { strict: true, near: p.place, lang }).catch(() => null);
  return main?.kind === "station" ? main : p.options.find((o) => o.kind === "station") || p;
});

/** A platform's id -> the whole station first, then the id as it came. */
function wholeStation(id) {
  const m = id.match(/_(de:\d+:\d+)/);
  return m ? [...new Set([`de-DELFI_${m[1]}`, id])] : [id];
}

export async function handleStation(body) {
  const lang = pickLang(body.lang), kind = body.kind === "road" ? "road" : "rail";
  const stopId = check.text(body.stopId), name = check.text(body.name, 100);
  let ids, called = "";
  if (stopId) ids = wholeStation(stopId);
  else {
    let here = check.position(body);
    if (!here && name) {
      const p = await placeNamed(name, lang), [lat, lon] = p.place.split(",").map(Number);
      here = { lat, lon };
      called = p.name;
    }
    if (!here) throw check.bad(lang);
    ids = await stopsNear(here.lat, here.lon, kind);
  }

  let quiet = null, broken = null; // a real station with nothing in the next hours is an answer, not an error
  for (const id of ids) {
    const board = await boards(`${id}|${kind}`, () => loadBoard(id, kind)).catch((e) => { broken = e; }); // not every id exists: try the next
    if (!board) continue;
    if (board.trains.length || board.platforms.length) return board;
    if (!quiet && (board.stop || called)) quiet = { ...board, stop: board.stop || called };
  }
  if (quiet) return quiet;
  if (broken && !/ 404$/.test(broken.message)) throw broken;
  throw new UserError(msg(lang, "noDepartures"));
}
