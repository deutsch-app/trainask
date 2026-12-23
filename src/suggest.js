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
const RAIL = /RAIL|HIGHSPEED|LONG_DISTANCE|SUBURBAN/;

// For the first letters the map search is no help ("fr" finds nothing): the stations most people mean.
const BIG = `Aachen Hbf;Aschaffenburg Hbf;Augsburg Hbf;Berlin Hbf;Berlin Ostbahnhof;Berlin Südkreuz;Bielefeld Hbf;Bochum Hbf;Bonn Hbf;Braunschweig Hbf;Bremen Hbf;Chemnitz Hbf;Darmstadt Hbf;Dortmund Hbf;Dresden Hbf;Duisburg Hbf;Düsseldorf Hbf;Erfurt Hbf;Erlangen;Essen Hbf;Frankfurt (Main) Hbf;Frankfurt (Main) Süd;Freiburg (Breisgau) Hbf;Fulda;Gießen;Göttingen;Halle (Saale) Hbf;Hamburg Hbf;Hamburg-Altona;Hanau Hbf;Hannover Hbf;Heidelberg Hbf;Heilbronn Hbf;Ingolstadt Hbf;Jena Paradies;Karlsruhe Hbf;Kassel-Wilhelmshöhe;Kiel Hbf;Koblenz Hbf;Köln Hbf;Köln Messe/Deutz;Leipzig Hbf;Lübeck Hbf;Magdeburg Hbf;Mainz Hbf;Mannheim Hbf;Marburg (Lahn);München Hbf;München Ost;Münster (Westf) Hbf;Nürnberg Hbf;Offenbach (Main) Hbf;Oldenburg (Oldb) Hbf;Osnabrück Hbf;Potsdam Hbf;Regensburg Hbf;Rostock Hbf;Saarbrücken Hbf;Schwerin Hbf;Stuttgart Hbf;Trier Hbf;Ulm Hbf;Wiesbaden Hbf;Wolfsburg Hbf;Worms Hbf;Wuppertal Hbf;Würzburg Hbf`.split(";").map((name) => ({ name, rail: true }));

const starts = (text) => { const want = core(text).split(" "); return (s) => { const has = core(s.name).split(" "); return want.every((w) => has.some((h) => h.startsWith(w))); }; };
const shape = (p) => ({ name: p.name, lat: p.lat, lon: p.lon, rail: !!p.modes?.some((m) => RAIL.test(m)) });

/** Every stop within about 6 km, one entry per name, closest first. */
const stopsAround = (lat, lon) => around(`${lat.toFixed(2)},${lon.toFixed(2)}`, async () => {
  const list = await routerGet(`/api/v1/map/stops?min=${(lat - FAR).toFixed(4)},${(lon - FAR * 1.6).toFixed(4)}&max=${(lat + FAR).toFixed(4)},${(lon + FAR * 1.6).toFixed(4)}`);
  const byName = new Map();
  for (const p of Array.isArray(list) ? list : []) {
    if (!p?.name || p.lat == null) continue;
    const s = shape(p), old = byName.get(p.name);
    if (old) old.rail ||= s.rail; else byName.set(p.name, s);
  }
  // "Darmstadt" or "… (FlixTrain)" next to "Darmstadt Hbf" is the same station under another name
  const all = [...byName.values()].filter((s) => !/flix/i.test(s.name));
  return all.filter((s) => !all.some((o) => o !== s && o.name.startsWith(`${s.name} `) && km([s.lat, s.lon], [o.lat, o.lon]) < 0.3));
});

export async function handleSuggest(body) {
  pickLang(body.lang);
  const here = check.position(body), text = check.text(body.text, 60);
  if (!text) {
    if (!here) return { stops: [] };
    const from = [here.lat, here.lon];
    return { stops: (await stopsAround(here.lat, here.lon)).map((s) => ({ ...s, km: Math.round(km(from, [s.lat, s.lon]) * 10) / 10 })).sort((a, b) => a.km - b.km).slice(0, 400) };
  }
  const big = BIG.filter(starts(text));
  if (core(text).length < 3) return { stops: big.slice(0, 6) };
  const found = await geocode(text.trim().toLowerCase(), { type: "STOP" }).catch(() => []); // the big ones still help when the search is down
  const seen = new Set(big.map((s) => core(s.name)));
  const more = found.filter((p) => core(p.name || "") && !seen.has(core(p.name)) && seen.add(core(p.name)))
    .sort((a, b) => starts(text)(b) - starts(text)(a) || (b.importance || 0) - (a.importance || 0)).map(shape);
  return { stops: [...big.slice(0, 4), ...more].slice(0, 8) };
}
