// Does a result of the map search fit what was typed? Pure: names and positions in, a judgement out.

import type { Pos } from "../../shared/contracts.ts";
import { km } from "../timetable/geo.ts";
import type { RawPlace } from "../timetable/planner.ts";

/** A readable name for a search result, e.g. "Neckarstraße 15, Darmstadt" or "Frankfurt (Main) Hbf". */
export function placeLabel(p: Partial<RawPlace>): string {
  let name = p.name || "";
  if (p.type === "ADDRESS" && p.houseNumber && !name.includes(p.houseNumber)) name = `${p.street || name} ${p.houseNumber}`;
  const areas = Array.isArray(p.areas) ? p.areas : [];
  const city = (areas.find((a) => a.default) || areas.find((a) => a.adminLevel === 8) || areas[0])?.name;
  return city && p.type !== "STOP" && !name.includes(city) ? `${name}, ${city}` : name;
}

const normalize = (x: string) => x.toLowerCase().replace(/['’`´]/g, "").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/stras+e/g, "str");


// The part of a name that says which place it is: "Köln Hbf" / "Koeln Hauptbahnhof" -> "koln"
export const core = (x: string): string => normalize(x).replace(/([aou])e/g, "$1").replace(/hauptbahnhof|bahnhof|\b(hbf|bhf|bf)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

// ---- does a search result fit what was typed? ----

// Words that say nothing about which place it is.
const SMALL = new Set("in im an am auf bei beim near at the der die das den dem zu zum zur to of von vom fur for und and a me".split(" "));
// The same thing in English and German (in the spelling of core()).
const SAME = [["airport", "flughafen"], ["cathedral", "dom", "munster"], ["castle", "schloss", "burg"], ["hospital", "klinikum", "krankenhaus", "klinik", "krankenhauser"],
  ["uniklinik", "uniklinikum", "universitatsklinikum", "universitatsklinik"], ["university", "uni", "universitat"], ["church", "kirche"], ["pool", "schwimmbad", "hallenbad", "freibad"], ["zoo", "tierpark"],
  ["market", "markt", "marktplatz"], ["square", "platz"], ["library", "bibliothek"], ["theater", "theatre"], ["cinema", "kino"], ["pharmacy", "apotheke"],
  ["gym", "fitness", "fitnessstudio"], ["supermarket", "supermarkt"], ["stadium", "stadion", "arena"], ["school", "schule"], ["fair", "messe"]];
export const words = (x: string): string[] => core(x).split(" ").filter((w) => w && !SMALL.has(w));

/** Letters you'd have to change to turn a into b; two swapped letters count once ("darmsatd"). */
export function typos(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const close = (a: string, b: string) => a.length >= 5 && b.length >= 5 && Math.abs(a.length - b.length) <= 2 && typos(a, b) <= (a.length >= 8 && a[0] === b[0] ? 2 : 1); // Arnstadt is not Darmstadt

/** How well a typed word is in a name: 0 = there; 0.3 = shortened ("pallas" -> Pallaswiesenstraße); 0.5 = misspelled or initials (KIT); 1 = not there. */
function cost(word: string, name: string): number {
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
const has = (word: string, name: string) => cost(word, name) < 1;

const cityOf = (p: Partial<RawPlace>) => (p.areas || []).filter((a) => a.default || (a.adminLevel! >= 6 && a.adminLevel! <= 10 && !/kreis/i.test(a.name))).map((a) => a.name).join(" ");
/** What a word may be found in: the name (also as initials), or the address. */
export const costIn = (w: string, p: Partial<RawPlace>): number => Math.min(cost(w, p.name || ""), ...`${placeLabel(p)} ${p.street || ""} ${p.zip || ""}|${cityOf(p)}`.split("|").map((x) => (cost(w, x) === 0.5 && w.length <= 5 ? 1 : cost(w, x))));
/** "McFit, Pallaswiesenstraße, Darmstadt" / "McFit in Pallas" -> what: McFit, where: the rest. */
export function split(name: string): { what: string; where: string[] } {
  const [what, ...where] = name.split(/\s*,\s*|\s+(?:in|bei|near|at)\s+(?:der\s+|dem\s+|the\s+)?/i).filter(Boolean);
  return { what: what || name, where };
}

/**
 * How much of the typed name a result leaves unexplained. What you want counts more than where it is.
 * `spot`: where the "where" words are; a result right there needs no such word in its name.
 */
export function missing(name: string, p: RawPlace, spot: Pos | null = null): number {
  const { what, where } = split(name), there = spot && km(spot, [p.lat, p.lon]) < 1.2;
  return words(what).reduce((n, w, i) => n + costIn(w, p) * (i ? 2 : 2.5), 0) + words(where.join(" ")).reduce((n, w) => n + (there ? 0 : costIn(w, p)), 0);
}
/** Is every typed word explained? Then no AI is needed to be sure. */
export const explained = (name: string, p: RawPlace, spot: Pos | null = null): boolean => { const { what, where } = split(name), there = spot && km(spot, [p.lat, p.lon]) < 1.2; return words(what).every((w) => costIn(w, p) < 1) && (!!there || words(where.join(" ")).every((w) => costIn(w, p) < 1)); };

// The car park, the pharmacy or the guest house of the place you want. Only right if you typed that.
const BESIDE = /parking|pharmacy|bicycle|toilet|guide|memorial|picnic|kiosk|newsagent|guest_house|atm|laundry/, SIDE = /\b(bootshaus|tiefgarage|parkhaus|parkplatz|apotheke|kiosk|gastehaus|fahrradstation|fachschaft|buro|stadttafel|studierendenwohnheim)/;
const isBeside = (name: string, p: RawPlace) => (BESIDE.test(p.category || "") || SIDE.test(core(p.name || ""))) && !words(name).some((w) => SIDE.test(w) || /park/.test(w));
/** A little against: things beside the real place, words nobody typed, and places abroad with the same name. */
function doubt(name: string, p: RawPlace) {
  const typed = words(name), extra = words(p.name || "").filter((w) => w.length > 1 && !typed.some((x) => cost(x, w) < 1) && !/^(campus|hauptstelle)$/.test(w) && cost(w, cityOf(p)));
  return (isBeside(name, p) ? 1.2 : 0) + Math.min(0.45, extra.length * 0.15) + (p.country && p.country !== "DE" ? 0.6 : 0);
}

// Many places are called this; the word next to it says which one it is.
const KINDS = new Set("cafe restaurant hotel laden shop store praxis bar imbiss pizzeria backerei str platz weg allee gmbh firma fabrik factory hof hofgut garten".split(" "));
/**
 * Is it the thing itself, not just something in the same town? "Nails in Darmstadt" is no "McFit Darmstadt", "Puszta Laden"
 * no "Bogus Laden", and a McFit in another town is not the one in Darmstadt (`spot`).
 */
export function fits(name: string, p: Partial<RawPlace>, spot: Pos | null = null): boolean {
  const { what, where } = split(name), city = cityOf(p), away = spot ? km(spot, [p.lat!, p.lon!]) : 0;
  const areas = `${placeLabel(p)} ${p.street || ""} ${city} ${(p.areas || []).filter((a) => !/bezirk|kreis/i.test(a.name)).map((a) => a.name).join(" ")}`;
  if (where.length && spot && (away > 60 || (away > 3 && !words(where.join(" ")).some((w) => cost(w, areas) < 0.5)))) return false;
  const named = words(what).filter((w) => !has(w, city)), telling = named.filter((w) => !KINDS.has(w) && !/^\d/.test(w)), wanted = telling.length ? telling : named;
  const lost = wanted.filter((w) => costIn(w, p) === 1);
  return !lost.length || (!lost.includes(wanted[0]) && lost.length * 3 <= wanted.length);
}

const type = (p: RawPlace) => (p.type === "PLACE" ? p.category || "none" : "");
export const isCity = (p: RawPlace) => /^(place|city)(_\d+)?$/.test(type(p));
const isTown = (p: RawPlace) => isCity(p) || /^town(_\d+)?$/.test(type(p));
export const wellKnown = (p: RawPlace): boolean => isTown(p) || (p.importance || 0) > 0.005;
/** The names a place goes by: as written, and a stop also without its town ("Darmstadt Luisenplatz" -> "luisenplatz"). */
function called(p: RawPlace) {
  const name = core(p.name || ""), city = words(cityOf(p));
  return [name, name.replace(/ [am] m(ain)?\b.*| m$/, ""), ...(p.type === "STOP" ? [name.split(" ").filter((w) => !city.includes(w) && !/^[su]$/.test(w)).join(" ")] : [])];
}

/** One word, and it's right here under a slightly longer name: "Rathaus" -> Neues Rathaus, "Apotheke" -> Engel-Apotheke, "Marienkirche" -> St. Marien. */
function local(name: string, p: RawPlace) {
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
export function rank(name: string, list: RawPlace[], center: Pos | null = null, spot: Pos | null = null): RawPlace[] {
  const typed = core(name), away = (p: RawPlace) => (center ? km(center, [p.lat, p.lon]) : 0);
  const sorted = list
    .map((p, i) => ({ p, gap: missing(name, p, spot) + doubt(name, p) + (away(p) > 150 ? 0.2 : 0), same: called(p).includes(typed), far: away(p), i }))
    .sort((a, b) => a.gap - b.gap || Number(b.same) - Number(a.same) || a.i - b.i);
  const all = sorted.filter((x) => x.same && x.gap <= sorted[0].gap + 0.25);
  // "Frankfurt Hbf" is the station, not something on the map that is also written "Frankfurt(M)Hbf"
  const stations = /bahnhof|\b[hb]bf\b|\bbhf\b/i.test(name) ? all.filter((x) => x.p.type === "STOP") : [], twins = stations.length ? stations : all;
  const known = twins.some((x) => wellKnown(x.p) && x.far < 150); // then a hamlet of that name next door isn't meant
  const nearest = [...twins].filter((x) => !(known && /^(hamlet|village|locality|isolated)/.test(type(x.p)))).sort((a, b) => a.far - b.far)[0], city = twins.find((x) => isCity(x.p));
  // a city alone means its main station
  const main = city && twins.find((x) => x.p.type === "STOP" && (x.p.importance ?? 0) > 0.005 && km([x.p.lat, x.p.lon], [city.p.lat, city.p.lon]) < 15);
  const here = center && !(nearest && nearest.far < 1.5) && sorted.filter((x) => x.far < 3 && local(name, x.p)).sort((a, b) => a.far - b.far)[0];
  const best = main || city || here || (center && nearest && nearest.far < 30 && nearest) || twins.find((x) => wellKnown(x.p)) || nearest || sorted[0];
  return best ? [best, ...sorted.filter((x) => x !== best)].map((x) => x.p) : [];
}

// Other languages' names for German cities
const ABROAD = [["munchen", "munich", "munih", "monachium", "monaco"], ["koln", "cologne", "colonia", "kolonia", "kolonya", "keulen"], ["nurnberg", "nuremberg", "norymberga", "norimberga"], ["hannover", "hanover"], ["braunschweig", "brunswick"], ["mainz", "mayence", "magonza"], ["aachen", "aix"], ["regensburg", "ratisbon"], ["trier", "treves"], ["frankfurt", "francfort", "francoforte"]];
const EXAMPLES = new Set(["darmstadt", "ulm", "munchen", "koln", "frankfurt", "hamburg"]); // towns in the AI's instructions: it repeats them now and then
/**
 * The AI may complete a name and knows that the Charité is in Berlin, but it must not make up a street or repeat a town
 * from its examples: "McFit, Pallaswiesenstraße, Darmstadt" only if "pallas" and "darmstadt" were typed.
 */
export function onlySaid(name: string, text: string): string {
  if (/[^\u0000-\u024f\u1e00-\u1eff\u2000-\u2fff]/.test(text)) return name; // another alphabet can't be compared
  const typed = words(text), [what, ...where] = name.split(/\s*,\s*/).filter(Boolean);
  const said = (w: string) => typed.some((x) => x === w || close(x, w) || (x.length >= 3 && (w.startsWith(x) || x.startsWith(w))) || ABROAD.some((c) => c.includes(w) && c.includes(x)));
  return [what, ...where.filter((part) => words(part).some(said) || !(/\d|str|platz|weg|allee/.test(core(part)) || words(part).some((w) => EXAMPLES.has(w))))].join(", ");
}
