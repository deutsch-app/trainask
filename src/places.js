// Finding places ("Neckarstraße 15, Darmstadt", "Frankfurt Hbf", a company …) with the route planner's map search.

import { routerGet } from "./routing.js";
import { msg, UserError } from "./i18n.js";
import { memory } from "./memory.js";

const KIND = { STOP: "station", ADDRESS: "address", PLACE: "place" };

/** A readable name for a search result, e.g. "Neckarstraße 15, Darmstadt" or "Frankfurt (Main) Hbf". */
export function placeLabel(p) {
  let name = p.name || "";
  if (p.type === "ADDRESS" && p.houseNumber && !name.includes(p.houseNumber)) name = `${p.street || name} ${p.houseNumber}`;
  const areas = Array.isArray(p.areas) ? p.areas : [];
  const city = (areas.find((a) => a.default) || areas.find((a) => a.adminLevel === 8) || areas[0] || {}).name;
  return city && p.type !== "STOP" && !name.includes(city) ? `${name}, ${city}` : name;
}

const normalize = (x) => x.toLowerCase().replace(/['’`´]/g, "").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/stras+e/g, "str");

// The map search is worldwide – keep results in and around Germany.
const inRegion = (p) => p.lat > 45 && p.lat < 56.5 && p.lon > 3.5 && p.lon < 18;
export const km = (a, b) => {
  const r = Math.PI / 180;
  return Math.hypot((b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), (b[0] - a[0]) * r) * 6371;
};

// The part of a name that says which place it is: "Köln Hbf" / "Koeln Hauptbahnhof" -> "koln"
export const core = (x) => normalize(x).replace(/([aou])e/g, "$1").replace(/hauptbahnhof|bahnhof|\b(hbf|bhf|bf)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

// ---- does a search result fit what was typed? ----

// Words that say nothing about which place it is.
const SMALL = new Set("in im an am auf bei beim near at the der die das den dem zu zum zur to of von vom fur for und and a me".split(" "));
// The same thing in English and German (in the spelling of core()).
const SAME = [["airport", "flughafen"], ["cathedral", "dom", "munster"], ["castle", "schloss", "burg"], ["hospital", "klinikum", "krankenhaus", "klinik", "krankenhauser"],
  ["uniklinik", "uniklinikum", "universitatsklinikum", "universitatsklinik"], ["university", "uni", "universitat"], ["church", "kirche"], ["pool", "schwimmbad", "hallenbad", "freibad"], ["zoo", "tierpark"],
  ["market", "markt", "marktplatz"], ["square", "platz"], ["library", "bibliothek"], ["theater", "theatre"], ["cinema", "kino"], ["pharmacy", "apotheke"],
  ["gym", "fitness", "fitnessstudio"], ["supermarket", "supermarkt"], ["stadium", "stadion", "arena"], ["school", "schule"], ["fair", "messe"]];
const words = (x) => core(x).split(" ").filter((w) => w && !SMALL.has(w));

/** Letters you'd have to change to turn a into b; two swapped letters count once ("darmsatd"). */
export function typos(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const close = (a, b) => a.length >= 5 && b.length >= 5 && Math.abs(a.length - b.length) <= 2 && typos(a, b) <= (a.length >= 8 && a[0] === b[0] ? 2 : 1); // Arnstadt is not Darmstadt

/** How well a typed word is in a name: 0 = there; 0.3 = shortened ("pallas" -> Pallaswiesenstraße); 0.5 = misspelled or initials (KIT); 1 = not there. */
function cost(word, name) {
  const all = words(name);
  if (all.includes(word)) return 0;
  if (/^\d/.test(word)) return 1;
  if ((SAME.find((s) => s.includes(word)) || []).some((w) => all.includes(w))) return 0;
  if (all.some((x) => (word.length >= 3 && x.startsWith(word)) || (word.length >= 5 && x.includes(word)))) return 0.3;
  if (all.some((x) => close(word, x))) return 0.5;
  // "luisen platz" / "merckstadion": written apart or together
  const pairs = word.length >= 7 ? all.slice(1).map((x, i) => all[i] + x) : [];
  if (pairs.includes(word)) return 0.3;
  if (pairs.some((x) => close(word, x))) return 0.35;
  return word.length >= 3 && word.length <= 5 && all.map((x) => x[0]).join("").includes(word) ? 0.5 : 1;
}
const has = (word, name) => cost(word, name) < 1;

const cityOf = (p) => (p.areas || []).filter((a) => a.default || (a.adminLevel >= 6 && a.adminLevel <= 10 && !/kreis/i.test(a.name))).map((a) => a.name).join(" ");
/** What a word may be found in: the name (also as initials), or the address. */
const costIn = (w, p) => Math.min(cost(w, p.name || ""), ...`${placeLabel(p)} ${p.street || ""} ${p.zip || ""}|${cityOf(p)}`.split("|").map((x) => (cost(w, x) === 0.5 && w.length <= 5 ? 1 : cost(w, x))));
/** "McFit, Pallaswiesenstraße, Darmstadt" / "McFit in Pallas" -> what: McFit, where: the rest. */
function split(name) {
  const [what, ...where] = name.split(/\s*,\s*|\s+(?:in|bei|near|at)\s+(?:der\s+|dem\s+|the\s+)?/i).filter(Boolean);
  return { what: what || name, where };
}

/**
 * How much of the typed name a result leaves unexplained. What you want counts more than where it is.
 * `spot`: where the "where" words are; a result right there needs no such word in its name.
 */
function missing(name, p, spot = null) {
  const { what, where } = split(name), there = spot && km(spot, [p.lat, p.lon]) < 1.2;
  return words(what).reduce((n, w, i) => n + costIn(w, p) * (i ? 2 : 2.5), 0) + words(where.join(" ")).reduce((n, w) => n + (there ? 0 : costIn(w, p)), 0);
}
/** Is every typed word explained? Then no AI is needed to be sure. */
const explained = (name, p, spot) => { const { what, where } = split(name), there = spot && km(spot, [p.lat, p.lon]) < 1.2; return words(what).every((w) => costIn(w, p) < 1) && (there || words(where.join(" ")).every((w) => costIn(w, p) < 1)); };

// The car park, the pharmacy or the guest house of the place you want. Only right if you typed that.
const BESIDE = /parking|pharmacy|bicycle|toilet|guide|memorial|picnic|kiosk|newsagent|guest_house|atm|laundry/, SIDE = /\b(bootshaus|tiefgarage|parkhaus|parkplatz|apotheke|kiosk|gastehaus|fahrradstation|fachschaft|buro|stadttafel|studierendenwohnheim)/;
const isBeside = (name, p) => (BESIDE.test(p.category || "") || SIDE.test(core(p.name || ""))) && !words(name).some((w) => SIDE.test(w) || /park/.test(w));
/** A little against: things beside the real place, words nobody typed, and places abroad with the same name. */
function doubt(name, p) {
  const typed = words(name), extra = words(p.name || "").filter((w) => w.length > 1 && !typed.some((x) => cost(x, w) < 1) && !/^(campus|hauptstelle)$/.test(w) && cost(w, cityOf(p)));
  return (isBeside(name, p) ? 1.2 : 0) + Math.min(0.45, extra.length * 0.15) + (p.country && p.country !== "DE" ? 0.6 : 0);
}

// Many places are called this; the word next to it says which one it is.
const KINDS = new Set("cafe restaurant hotel laden shop store praxis bar imbiss pizzeria backerei str platz weg allee gmbh firma fabrik factory hof hofgut garten".split(" "));
/**
 * Is it the thing itself, not just something in the same town? "Nails in Darmstadt" is no "McFit Darmstadt", "Puszta Laden"
 * no "Bogus Laden", and a McFit in another town is not the one in Darmstadt (`spot`).
 */
export function fits(name, p, spot = null) {
  const { what, where } = split(name), city = cityOf(p), away = spot ? km(spot, [p.lat, p.lon]) : 0;
  const areas = `${placeLabel(p)} ${p.street || ""} ${city} ${(p.areas || []).filter((a) => !/bezirk|kreis/i.test(a.name)).map((a) => a.name).join(" ")}`;
  if (where.length && spot && (away > 60 || (away > 3 && !words(where.join(" ")).some((w) => cost(w, areas) < 0.5)))) return false;
  const named = words(what).filter((w) => !has(w, city)), telling = named.filter((w) => !KINDS.has(w) && !/^\d/.test(w)), wanted = telling.length ? telling : named;
  const lost = wanted.filter((w) => costIn(w, p) === 1);
  return !lost.length || (!lost.includes(wanted[0]) && lost.length * 3 <= wanted.length);
}

const type = (p) => (p.type === "PLACE" ? p.category || "none" : "");
const isCity = (p) => /^(place|city)(_\d+)?$/.test(type(p)), isTown = (p) => isCity(p) || /^town(_\d+)?$/.test(type(p));
const wellKnown = (p) => isTown(p) || (p.importance || 0) > 0.005;
/** The names a place goes by: as written, and a stop also without its town ("Darmstadt Luisenplatz" -> "luisenplatz"). */
function called(p) {
  const name = core(p.name || ""), city = words(cityOf(p));
  return [name, name.replace(/ [am] m(ain)?\b.*| m$/, ""), ...(p.type === "STOP" ? [name.split(" ").filter((w) => !city.includes(w) && !/^[su]$/.test(w)).join(" ")] : [])];
}

/** One word, and it's right here under a slightly longer name: "Rathaus" -> Neues Rathaus, "Apotheke" -> Engel-Apotheke, "Marienkirche" -> St. Marien. */
function local(name, p) {
  const [word, ...more] = words(name), all = words(p.name || "");
  if (!word || more.length || isBeside(name, p) || /hotel|restaurant|cafe|fast_food|bar|office/.test(p.category || "")) return false;
  const saint = word.endsWith("kirche") && word.length > 8 && /christian|worship/.test(p.category || "") && /^(st|sankt)$/.test(all[0]) && all[1] === word.slice(0, -6);
  return saint || (all.at(-1) === word && all.length <= 2);
}

/**
 * Results that explain more of the typed words come first, then the search engine's own order. Of several places with exactly
 * this name: the city, else one around you, else the well-known one, else the closest. A place that doesn't have the typed
 * name never wins just because it is closer (Köln Hbf must not become Bonn Hbf).
 */
export function rank(name, list, center = null, spot = null) {
  const typed = core(name), away = (p) => (center ? km(center, [p.lat, p.lon]) : 0);
  const sorted = list
    .map((p, i) => ({ p, gap: missing(name, p, spot) + doubt(name, p) + (away(p) > 150 ? 0.2 : 0), same: called(p).includes(typed), far: away(p), i }))
    .sort((a, b) => a.gap - b.gap || b.same - a.same || a.i - b.i);
  const all = sorted.filter((x) => x.same && x.gap <= sorted[0].gap + 0.25);
  // "Frankfurt Hbf" is the station, not something on the map that is also written "Frankfurt(M)Hbf"
  const stations = /bahnhof|\b[hb]bf\b|\bbhf\b/i.test(name) ? all.filter((x) => x.p.type === "STOP") : [], twins = stations.length ? stations : all;
  const known = twins.some((x) => wellKnown(x.p) && x.far < 150); // then a hamlet of that name next door isn't meant
  const nearest = [...twins].filter((x) => !(known && /^(hamlet|village|locality|isolated)/.test(type(x.p)))).sort((a, b) => a.far - b.far)[0], city = twins.find((x) => isCity(x.p));
  // a city alone means its main station
  const main = city && twins.find((x) => x.p.type === "STOP" && x.p.importance > 0.005 && km([x.p.lat, x.p.lon], [city.p.lat, city.p.lon]) < 15);
  const here = center && !(nearest?.far < 1.5) && sorted.filter((x) => x.far < 3 && local(name, x.p)).sort((a, b) => a.far - b.far)[0];
  const best = main || city || here || (center && nearest?.far < 30 && nearest) || twins.find((x) => wellKnown(x.p)) || nearest || sorted[0];
  return best ? [best, ...sorted.filter((x) => x !== best)].map((x) => x.p) : [];
}

// Other languages' names for German cities
const ABROAD = [["munchen", "munich", "munih", "monachium", "monaco"], ["koln", "cologne", "colonia", "kolonia", "kolonya", "keulen"], ["nurnberg", "nuremberg", "norymberga", "norimberga"], ["hannover", "hanover"], ["braunschweig", "brunswick"], ["mainz", "mayence", "magonza"], ["aachen", "aix"], ["regensburg", "ratisbon"], ["trier", "treves"], ["frankfurt", "francfort", "francoforte"]];
const EXAMPLES = new Set(["darmstadt", "ulm", "munchen", "koln", "frankfurt", "hamburg"]); // towns in the AI's instructions: it repeats them now and then
/**
 * The AI may complete a name and knows that the Charité is in Berlin, but it must not make up a street or repeat a town
 * from its examples: "McFit, Pallaswiesenstraße, Darmstadt" only if "pallas" and "darmstadt" were typed.
 */
export function onlySaid(name, text) {
  if (/[^\u0000-\u024f\u1e00-\u1eff\u2000-\u2fff]/.test(text)) return name; // another alphabet can't be compared
  const typed = words(text), [what, ...where] = String(name).split(/\s*,\s*/).filter(Boolean);
  const said = (w) => typed.some((x) => x === w || close(x, w) || (x.length >= 3 && (w.startsWith(x) || x.startsWith(w))) || ABROAD.some((c) => c.includes(w) && c.includes(x)));
  return [what, ...where.filter((part) => words(part).some(said) || !(/\d|str|platz|weg|allee/.test(core(part)) || words(part).some((w) => EXAMPLES.has(w))))].join(", ");
}

// ---- searching ----

const asked = memory(60 * 60_000, 1000); // places don't move: the same search isn't sent twice in an hour
/** One question to the map search. `at` = [lat, lon]: prefer results around there. */
export const geocode = (text, { at = null, bias = 5, type: only = "" } = {}) => {
  const query = `text=${encodeURIComponent(text)}&language=de${only && `&type=${only}`}${at ? `&place=${at[0].toFixed(2)},${at[1].toFixed(2)}&placeBias=${bias}` : ""}`;
  return asked(query, async () => { const r = await routerGet(`/api/v1/geocode?${query}`); return Array.isArray(r) ? r.filter(inRegion) : []; });
};
const unique = (list) => { const seen = new Set(); return list.filter((p) => { const k = `${p.type}|${p.name}|${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; return !seen.has(k) && seen.add(k); }); };
const soft = (p) => p.catch(() => []);

// Said without a town these mean the one near you. good: which results are the real thing.
const rail = (p) => p.type === "STOP" && !!p.modes?.some((m) => /RAIL|SUBURBAN|LONG_DISTANCE/.test(m));
const NEARBY = [
  { said: /^(hbf|hauptbahnhof|haupt ?bahnhof|(main|central) (train )?station|bahnhof|bhf|bf|(train|railway) station|station)$/i, ask: ["Hauptbahnhof", "Bahnhof"], good: rail, stops: true, big: 8 },
  { said: /^(flughafen|airport)$/i, ask: ["Flughafen"], good: (p) => p.type === "STOP" && p.importance > 0.0002, stops: true, big: 50, bias: 5 },
  { said: /^(krankenhaus|klinikum|klinik|hospital|notaufnahme|emergency room)$/i, ask: ["Klinikum", "Krankenhaus"], good: (p) => /^hospital/.test(p.category || "") || p.type === "STOP" },
  { said: /^(uniklinik|uniklinikum|universitätsklinikum|university hospital)$/i, ask: ["Universitätsklinikum"], good: (p) => /^hospital/.test(p.category || "") || p.type === "STOP" },
  { said: /^(uni|universität|university)$/i, ask: ["Universität", "Technische Universität"], ofTown: ["Uni", "TU"], good: (p) => (p.type === "STOP" ? /universität(?!\p{L})|\b(TU|Uni)\b/iu : /^([\p{L}]+[ -])?universität(?!\p{L})(?!.*e\. ?v\.)/iu).test(p.name || "") && (p.type === "STOP" || /none|university|college/.test(p.category || "none")), big: 8, bias: 5 },
];
async function nearby(kind, center) {
  const all = kind.ask.map((q) => geocode(q, { at: center, bias: kind.bias || 10, ...(kind.stops ? { type: "STOP" } : {}) }));
  if (kind.ofTown) { // "TU" alone finds nothing, "TU Darmstadt" does
    const town = (await soft(nearby(NEARBY[0], center)))[0]?.areas?.find((a) => a.default)?.name;
    if (town) all.push(...kind.ofTown.map((q) => soft(geocode(`${q} ${town}`, { type: "STOP" }))));
  }
  const list = unique((await Promise.all(all)).flat()).filter(kind.good);
  const far = (p) => km(center, [p.lat, p.lon]);
  list.sort((a, b) => far(a) - far(b));
  const around = kind.big ? list.filter((p) => far(p) < kind.big).sort((a, b) => (b.importance || 0) - (a.importance || 0))[0] : null; // the big station of your town, not the closest small one
  return around ? [around, ...list.filter((p) => p !== around)] : list;
}

// English words for things that only have their German name in the map
const GERMAN = [[/\b(main|central) (train )?station\b/gi, "Hbf"], [/\bairport\b/gi, "Flughafen"], [/\buniversity (hospital|clinic)\b/gi, "Universitätsklinikum"], [/\buniversity\b/gi, "Universität"], [/\bcathedral\b/gi, "Dom"], [/\bpharmacy\b/gi, "Apotheke"], [/\b(bahnhof|bhf) zoo\b/gi, "Zoologischer Garten"], [/\bmc ?donald['’]?s?(?!\p{L})/giu, "McDonald's"],
  [/(?<!\p{L})uni[- ]?klinik(um)?(?!\p{L})/giu, "Universitätsklinikum"], [/(?<!\p{L})uni(?!\p{L})/giu, "Universität"]];

/**
 * All results for a name, best first, and the spot its street or town is at. The search engine can't handle a business,
 * a street and a town at once, so then they are looked up one by one.
 */
async function lookUp(said, center) {
  const typed = said.trim().replace(/^((to|the|a|an|my|next|nearest|closest|der|die|das|den|dem|zum|zur|nach|nächster?|nächsten?|nächstes)\s+)+(?=\S)/i, "");
  const kind = NEARBY.find((k) => k.said.test(typed));
  if (kind) {
    const list = center ? await nearby(kind, center) : [];
    if (list.length || !center) return { nearby: true, list };
  }
  const name = GERMAN.reduce((x, [from, to]) => x.replace(from, to), typed);
  const other = name !== typed ? typed : /krankenhaus/i.test(name) ? name.replace(/krankenhaus/i, "Klinikum") : /universität(?!\p{L})/iu.test(name) ? name.replace(/universität(?!\p{L})/iu, "Uni") : "";
  const [plainly, literal] = await Promise.all([geocode(name), other ? soft(geocode(other)) : []]);
  const list = rank(name, unique([...plainly, ...literal]), center);
  if (/flughafen/i.test(name) && !/hotel|parkplatz|parkhaus/i.test(name)) { // an airport: its stations, the big ones first, not the middle of the runway
    const stops = list.filter((p) => p.type === "STOP" && fits(name, p) && explained(name, p)).sort((a, b) => (b.importance || 0) - (a.importance || 0));
    if (stops.length) return { name, list: [...stops, ...list.filter((p) => !stops.includes(p))] };
  }
  const best = list[0], far = best && center ? km(center, [best.lat, best.lon]) : 0;
  const done = best && !missing(name, best) && !(far > 60 && split(name).where.length); // "Universität, Frankfurt": first make sure which Frankfurt
  if (done && (!center || isCity(best) || far < 1.5 || best.areas?.some((a) => a.default && words(a.name).some((w) => words(name).includes(w))))) return { name, list };
  if (done) {
    const church = name.match(/^(\p{L}{3,})kirche$/iu); // the map writes "St. Marien" for the Marienkirche
    const around = await Promise.all([soft(geocode(name, { at: center })), church ? soft(geocode(`St. ${church[1]}`, { at: center })) : []]);
    return { name, list: rank(name, unique([...list, ...around.flat()]), center) };
  } // "McFit", "Eberstadt": there are many, look around you too

  let { what, where } = split(name);
  const parts = what.split(/\s+/);
  let apart = name; // the name with commas between what and where
  if (!where.length && parts.length > 1) { what = parts[0]; where = [parts.slice(1).join(" ")]; apart = `${what}, ${where[0]}`; }
  const area = where.join(" "), town = where.at(-1)?.split(/\s+/).at(-1) || "";
  const areas = area ? rank(area, await soft(geocode(area, { at: center })), center).filter((p) => fits(area, p)) : [];
  // the street or town: the well-known one, else the closest that has the name
  const dist = (p) => (center ? km(center, [p.lat, p.lon]) : 0), least = areas.length && missing(area, areas[0]);
  const around = !areas.length || wellKnown(areas[0]) ? areas[0] : areas.filter((p) => missing(area, p) === least).sort((a, b) => dist(a) - dist(b))[0];
  const spot = around ? [around.lat, around.lon] : null, middle = spot || center;
  const more = (await Promise.all([middle && soft(geocode(what, { at: middle })), town && soft(geocode(`${what} ${town}`)), center && soft(geocode(name, { at: center }))].filter(Boolean))).flat();
  const all = unique([...list, ...more]);
  if (split(name).where.length) { // several towns can have this name (Rust in Baden, Rust in Austria): the first one that has the place
    for (const a of [around, ...areas.filter((p) => p !== around && explained(area, p))].filter(Boolean).slice(0, 5)) {
      const at = [a.lat, a.lon], there = rank(name, all, at, at).filter((p) => fits(name, p, at));
      if (there.length) return { name, list: there, spot: at };
    }
  }
  // read as one name ("Café Extrablatt Darmstadt") or as what + where ("mcfit pallas"): whichever finds it
  const whole = rank(name, all, middle, split(name).where.length ? spot : null);
  if (apart === name || !spot || !explained(area, around) || (whole[0] && fits(name, whole[0]))) return { name, list: whole, spot };
  return { name: apart, list: rank(apart, all, middle, spot), spot };
}

/**
 * Search a place.
 * @param {string} name     what to look for, best as "name, street, town"
 * @param {object} options
 * @param {boolean} options.strict  throw if the best match doesn't explain every typed word (used without AI)
 * @param {boolean} options.exact   throw unless every word is there without a spelling mistake
 * @param {string}  options.near    "lat,lon" – prefer results close to this point
 * @param {string}  options.lang    "de" | "en" – language of error messages
 * @returns {{name, kind, place: "lat,lon", searched, options: Array}} best match + "Did you mean…" alternatives
 */
export async function findPlace(name, { strict = false, exact = false, near = null, lang = "de" } = {}) {
  const center = near ? near.split(",").map(Number) : null;
  const { name: read = name, list, spot, nearby: one } = await lookUp(name, center);
  if (one && !center) throw new UserError(msg(lang, "whichTown", { name }));
  // a small stop far away in another country is not what someone here means by "Charité"
  const abroad = (p) => center && p.country && p.country !== "DE" && !wellKnown(p) && !split(read).where.length && words(read).length < 2 && km(center, [p.lat, p.lon]) > 100;
  const good = one ? list : list.filter((p) => fits(read, p, spot) && !abroad(p)), seen = new Set();
  const offer = (good.length ? good : list).map((p) => ({ name: placeLabel(p), kind: KIND[p.type] || "place", place: `${p.lat},${p.lon}` }))
    .filter((o) => !seen.has(o.name) && seen.add(o.name)).slice(0, 4);
  // Nothing fits: say so and offer what is close, instead of sending someone to the wrong place.
  if (!good.length) throw Object.assign(new UserError(msg(lang, "notFound", { name })), { searched: name, options: offer });
  if (exact && !one && !words(read).every((w) => costIn(w, good[0]) <= 0.3)) throw new UserError(msg(lang, "notSure", { name }));
  if (strict && !one && !explained(read, good[0], spot)) throw new UserError(msg(lang, "notSure", { name }));
  return { ...offer[0], searched: name, options: offer.slice(1) };
}
