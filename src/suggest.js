// Suggestions while you type a station name.
//   POST /api/suggest  { lat, lon }        -> the stops around there; the page filters them itself, letter by letter
//   POST /api/suggest  { text, lat, lon }  -> stations anywhere that fit the text
// Answers are kept, so typing costs the free route planner very few requests.

import { routerGet } from "./routing.js";
import { geocode, core, km } from "./places.js";
import { memory } from "./memory.js";
import * as check from "./check.js";
import { pickLang } from "./i18n.js";

const around = memory(6 * 60 * 60_000, 200); // stops don't move
const FAR = 0.055;                           // about 6 km to each side
const MIDDLE = [51.2, 10.3];                  // of Germany: the map search is worldwide
const RAIL = /RAIL|HIGHSPEED|LONG_DISTANCE|SUBURBAN/;

// For the first letters the map search is no help ("fr" finds nothing): the stations most people mean.
const BIG = `Aachen Hbf;Aschaffenburg Hbf;Augsburg Hbf;Berlin Hbf;Berlin Ostbahnhof;Berlin Südkreuz;Bielefeld Hbf;Bochum Hbf;Bonn Hbf;Braunschweig Hbf;Bremen Hbf;Chemnitz Hbf;Darmstadt Hbf;Dortmund Hbf;Dresden Hbf;Duisburg Hbf;Düsseldorf Hbf;Erfurt Hbf;Erlangen;Essen Hbf;Frankfurt (Main) Hbf;Frankfurt (Main) Süd;Freiburg (Breisgau) Hbf;Fulda;Gießen;Göttingen;Halle (Saale) Hbf;Hamburg Hbf;Hamburg-Altona;Hanau Hbf;Hannover Hbf;Heidelberg Hbf;Heilbronn Hbf;Ingolstadt Hbf;Jena Paradies;Karlsruhe Hbf;Kassel-Wilhelmshöhe;Kiel Hbf;Koblenz Hbf;Köln Hbf;Köln Messe/Deutz;Leipzig Hbf;Lübeck Hbf;Magdeburg Hbf;Mainz Hbf;Mannheim Hbf;Marburg (Lahn);München Hbf;München Ost;Münster (Westf) Hbf;Nürnberg Hbf;Offenbach (Main) Hbf;Oldenburg (Oldb) Hbf;Osnabrück Hbf;Potsdam Hbf;Regensburg Hbf;Rostock Hbf;Saarbrücken Hbf;Schwerin Hbf;Stuttgart Hbf;Trier Hbf;Ulm Hbf;Wiesbaden Hbf;Wolfsburg Hbf;Worms Hbf;Wuppertal Hbf;Würzburg Hbf`.split(";").map((name) => ({ name, rail: true }));

/** "mai" means Mainz before Frankfurt (Main): names that begin with it come first. */
const begins = (text) => { const want = core(text).split(" ")[0]; return (s) => core(s.name).startsWith(want); };
const starts = (text) => { const want = core(text).split(" "); return (s) => { const has = core(s.name).split(" "); if (MAIN.test(s.name)) has.push("hbf", "hauptbahnhof"); return want.every((w) => has.some((h) => h.startsWith(w))); }; };
const MAIN = /hauptbahnhof|\bhbf\b/i;
const wordsOf = (name) => core(name).replace(/\bfrancfort sur le main\b/, "frankfurt main").replace(/\bfrankfurt m\b/, "frankfurt main").split(" ").filter(Boolean);
const inside = (a, b) => { const y = wordsOf(b); return wordsOf(a).every((w) => y.includes(w)); };
const same = (a, b) => inside(a, b) || inside(b, a);
/** Two entries for one station: both have trains, or one is a coach stop that has just the station's name. */
const twins = (a, b) => (a.rail && b.rail ? same(a.name, b.name) : (a.rail || b.rail) && MAIN.test(a.name) && MAIN.test(b.name) && (a.rail ? inside(b.name, a.name) : inside(a.name, b.name)));
/** Which of two names of one station to show: with its town, not in capitals, with "Hbf", the better known and the fuller one. */
const nicer = (a, b) => { for (const f of [(s) => !!core(s.name), (s) => /\p{Ll}/u.test(s.name), (s) => MAIN.test(s.name), (s) => !/\btief\b/i.test(s.name), (s) => Math.round((s.importance || 0) * 100), (s) => s.name.length]) if (f(a) !== f(b)) return f(a) > f(b); return false; };
/** One station is often in the data several times ("Frankfurt (Main) Hbf", "FRANKFURT(MAIN)HBF"): one entry. Bus, tram and underground stops stay as they are. */
export function oneEach(list) {
  const out = [];
  for (const s of list) {
    const i = out.findIndex((o) => twins(o, s) && km([o.lat, o.lon], [s.lat, s.lon]) < 0.3);
    if (i < 0) out.push(s); else out[i] = { ...(nicer(s, out[i]) ? s : out[i]), rail: true };
  }
  return out;
}
const known = (p) => ({ ...shape(p), importance: p.importance || 0, home: !p.country || p.country === "DE" }), plain = ({ importance, home, ...s }) => s;
const shape = (p) => ({ name: p.name, lat: p.lat, lon: p.lon, rail: !!p.modes?.some((m) => RAIL.test(m)) });

/** Every stop within about 6 km, one entry per name, closest first. */
export const stopsAround = (lat, lon) => around(`${lat.toFixed(2)},${lon.toFixed(2)}`, async () => {
  const list = await routerGet(`/api/v1/map/stops?min=${(lat - FAR).toFixed(4)},${(lon - FAR * 1.6).toFixed(4)}&max=${(lat + FAR).toFixed(4)},${(lon + FAR * 1.6).toFixed(4)}`);
  const byName = new Map();
  for (const p of Array.isArray(list) ? list : []) {
    if (!p?.name || p.lat == null) continue;
    const s = known(p), old = byName.get(p.name);
    if (old) old.rail ||= s.rail; else byName.set(p.name, s);
  }
  // "Darmstadt" or "… (FlixTrain)" next to "Darmstadt Hbf" is the same station under another name
  const all = [...byName.values()].filter((s) => !/flix/i.test(s.name));
  return oneEach(all.filter((s) => !all.some((o) => o !== s && o.name.startsWith(`${s.name} `) && km([s.lat, s.lon], [o.lat, o.lon]) < 0.3))).map(plain);
});

export async function handleSuggest(body) {
  pickLang(body.lang);
  const here = check.position(body), text = check.text(body.text, 60);
  if (!text) {
    if (!here) return { stops: [] };
    const from = [here.lat, here.lon];
    return { stops: (await stopsAround(here.lat, here.lon)).map((s) => ({ ...s, km: Math.round(km(from, [s.lat, s.lon]) * 10) / 10 })).sort((a, b) => a.km - b.km).slice(0, 400) };
  }
  const big = BIG.filter(starts(text)).sort((a, b) => begins(text)(b) - begins(text)(a));
  if (core(text).length < 3) return { stops: big.slice(0, 6) };
  const found = await geocode(text.trim().toLowerCase(), { type: "STOP", at: MIDDLE, bias: 30 }).catch(() => []); // the big ones still help when the search is down
  const seen = new Set(), better = (a, b) => starts(text)(b) - starts(text)(a) || b.home - a.home || b.importance - a.importance;
  // abroad: the main stations, and what is written out ("lui" is no train to Luino)
  const fits = (s) => s.home || s.importance > 0.02 || (core(text).length > 4 && starts(text)(s));
  const list = oneEach(found.filter((p) => core(p.name || "")).map(known).filter(fits).sort(better)).filter((s) => !seen.has(core(s.name)) && seen.add(core(s.name)));
  // a big station has no position of its own: it takes the one of the same station found on the map
  const top = big.slice(0, 4).map((b) => {
    const i = list.findIndex((s) => s.rail && (core(s.name) === core(b.name) || (MAIN.test(s.name) && MAIN.test(b.name) && same(s.name, b.name))));
    return i < 0 ? b : { ...list.splice(i, 1)[0], name: b.name };
  }), taken = new Set(top.map((s) => core(s.name)));
  return { stops: [...top, ...list.filter((s) => !taken.has(core(s.name)))].slice(0, 8).map(plain) };
}
