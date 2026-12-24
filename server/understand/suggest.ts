// Suggestions while you type a station name: the stops around a place, and stations anywhere that fit the text.
// Answers are kept, so typing costs the free timetable service very few requests.

import type { Here, Pos, StopHint } from "../../shared/contracts.ts";
import { memory } from "../memory.ts";
import { km } from "../timetable/geo.ts";
import { stopsInBox } from "../timetable/nearby.ts";
import type { RawPlace } from "../timetable/planner.ts";
import { core } from "./match.ts";
import { geocode } from "./places.ts";

const around = memory<StopAt[]>(6 * 60 * 60_000, 200); // stops don't move
const FAR = 0.055;                           // about 6 km to each side
const MIDDLE: Pos = [51.2, 10.3];                // of Germany: the map search is worldwide
const RAIL = /RAIL|HIGHSPEED|LONG_DISTANCE|SUBURBAN/;

// For the first letters the map search is no help ("fr" finds nothing): the stations most people mean.
const BIG = `Aachen Hbf;Aschaffenburg Hbf;Augsburg Hbf;Berlin Hbf;Berlin Ostbahnhof;Berlin Südkreuz;Bielefeld Hbf;Bochum Hbf;Bonn Hbf;Braunschweig Hbf;Bremen Hbf;Chemnitz Hbf;Darmstadt Hbf;Dortmund Hbf;Dresden Hbf;Duisburg Hbf;Düsseldorf Hbf;Erfurt Hbf;Erlangen;Essen Hbf;Frankfurt (Main) Hbf;Frankfurt (Main) Süd;Freiburg (Breisgau) Hbf;Fulda;Gießen;Göttingen;Halle (Saale) Hbf;Hamburg Hbf;Hamburg-Altona;Hanau Hbf;Hannover Hbf;Heidelberg Hbf;Heilbronn Hbf;Ingolstadt Hbf;Jena Paradies;Karlsruhe Hbf;Kassel-Wilhelmshöhe;Kiel Hbf;Koblenz Hbf;Köln Hbf;Köln Messe/Deutz;Leipzig Hbf;Lübeck Hbf;Magdeburg Hbf;Mainz Hbf;Mannheim Hbf;Marburg (Lahn);München Hbf;München Ost;Münster (Westf) Hbf;Nürnberg Hbf;Offenbach (Main) Hbf;Oldenburg (Oldb) Hbf;Osnabrück Hbf;Potsdam Hbf;Regensburg Hbf;Rostock Hbf;Saarbrücken Hbf;Schwerin Hbf;Stuttgart Hbf;Trier Hbf;Ulm Hbf;Wiesbaden Hbf;Wolfsburg Hbf;Worms Hbf;Wuppertal Hbf;Würzburg Hbf`.split(";").map((name) => ({ name, rail: true }));

interface Named { name: string }
export interface StopAt { name: string; lat: number; lon: number; rail: boolean }
interface Known extends StopAt { importance?: number; home?: boolean }

/** "mai" means Mainz before Frankfurt (Main): names that begin with it come first. */
const begins = (text: string) => { const want = core(text).split(" ")[0]; return (s: Named) => Number(core(s.name).startsWith(want)); };
const starts = (text: string) => { const want = core(text).split(" "); return (s: Named) => { const has = core(s.name).split(" "); if (MAIN.test(s.name)) has.push("hbf", "hauptbahnhof"); return Number(want.every((w) => has.some((h) => h.startsWith(w)))); }; };
const MAIN = /hauptbahnhof|\bhbf\b/i;
const wordsOf = (name: string) => core(name).replace(/\bfrancfort sur le main\b/, "frankfurt main").replace(/\bfrankfurt m\b/, "frankfurt main").split(" ").filter(Boolean);
const inside = (a: string, b: string) => { const y = wordsOf(b); return wordsOf(a).every((w) => y.includes(w)); };
const same = (a: string, b: string) => inside(a, b) || inside(b, a);
/** Two entries for one station: both have trains, or one is a coach stop that has just the station's name. */
const twins = (a: Known, b: Known) => (a.rail && b.rail ? same(a.name, b.name) : (a.rail || b.rail) && MAIN.test(a.name) && MAIN.test(b.name) && (a.rail ? inside(b.name, a.name) : inside(a.name, b.name)));
/** Which of two names of one station to show: with its town, not in capitals, with "Hbf", the better known and the fuller one. */
const BETTER: ((s: Known) => number)[] = [
  (s) => Number(!!core(s.name)), (s) => Number(/\p{Ll}/u.test(s.name)), (s) => Number(MAIN.test(s.name)), (s) => Number(!/\btief\b/i.test(s.name)),
  (s) => Math.round((s.importance || 0) * 100), (s) => s.name.length,
];
const nicer = (a: Known, b: Known) => { const f = BETTER.find((x) => x(a) !== x(b)); return !!f && f(a) > f(b); };
/** One station is often in the data several times ("Frankfurt (Main) Hbf", "FRANKFURT(MAIN)HBF"): one entry. Bus, tram and underground stops stay as they are. */
export function oneEach<T extends Known>(list: T[]): T[] {
  const out: T[] = [];
  for (const s of list) {
    const i = out.findIndex((o) => twins(o, s) && km([o.lat, o.lon], [s.lat, s.lon]) < 0.3);
    if (i < 0) out.push(s); else out[i] = { ...(nicer(s, out[i]) ? s : out[i]), rail: true };
  }
  return out;
}
const shape = (p: RawPlace): StopAt => ({ name: p.name!, lat: p.lat, lon: p.lon, rail: !!p.modes?.some((m) => RAIL.test(m)) });
const known = (p: RawPlace) => ({ ...shape(p), importance: p.importance || 0, home: !p.country || p.country === "DE" });
const plain = ({ name, lat, lon, rail }: StopAt): StopAt => ({ name, lat, lon, rail });

/** Every stop within about 6 km, one entry per name, closest first. */
export const stopsAround = ({ lat, lon }: Here): Promise<StopAt[]> => around(`${lat.toFixed(2)},${lon.toFixed(2)}`, async () => {
  const byName = new Map<string, ReturnType<typeof known>>();
  for (const p of await stopsInBox([lat, lon], FAR, 4)) {
    if (!p?.name || p.lat == null) continue;
    const s = known(p), old = byName.get(p.name);
    if (old) old.rail ||= s.rail; else byName.set(p.name, s);
  }
  // "Darmstadt" or "… (FlixTrain)" next to "Darmstadt Hbf" is the same station under another name
  const all = [...byName.values()].filter((s) => !/flix/i.test(s.name));
  return oneEach(all.filter((s) => !all.some((o) => o !== s && o.name.startsWith(`${s.name} `) && km([s.lat, s.lon], [o.lat, o.lon]) < 0.3))).map(plain);
});

/** Stations anywhere that fit the text, at most 8. */
export async function stationsLike(text: string): Promise<StopHint[]> {
  const big = BIG.filter(starts(text)).sort((a, b) => begins(text)(b) - begins(text)(a));
  if (core(text).length < 3) return big.slice(0, 6);
  const found = await geocode(text.trim().toLowerCase(), { type: "STOP", at: MIDDLE, bias: 30 }).catch(() => []); // the big ones still help when the search is down
  type Fit = ReturnType<typeof known>;
  const seen = new Set<string>(), better = (a: Fit, b: Fit) => starts(text)(b) - starts(text)(a) || Number(b.home) - Number(a.home) || b.importance - a.importance;
  // abroad: the main stations, and what is written out ("lui" is no train to Luino)
  const fits = (s: Fit) => s.home || s.importance > 0.02 || (core(text).length > 4 && !!starts(text)(s));
  const list = oneEach(found.filter((p) => core(p.name || "")).map(known).filter(fits).sort(better)).filter((s) => !seen.has(core(s.name)) && seen.add(core(s.name)));
  // a big station has no position of its own: it takes the one of the same station found on the map
  const top = big.slice(0, 4).map((b): StopHint => {
    const i = list.findIndex((s) => s.rail && (core(s.name) === core(b.name) || (MAIN.test(s.name) && MAIN.test(b.name) && same(s.name, b.name))));
    return i < 0 ? b : { ...plain(list.splice(i, 1)[0]), name: b.name };
  }), taken = new Set(top.map((s) => core(s.name)));
  return [...top, ...list.filter((s) => !taken.has(core(s.name))).map(plain)].slice(0, 8);
}
