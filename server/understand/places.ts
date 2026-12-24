// Finding places ("Neckarstraße 15, Darmstadt", "Frankfurt Hbf", a company …) with the timetable service's map search.

import type { Lang, Place, PlaceKind, Pos } from "../../shared/contracts.ts";
import { memory } from "../memory.ts";
import { msg, UserError } from "../messages.ts";
import { km, posOf } from "../timetable/geo.ts";
import { routerGet, type RawPlace } from "../timetable/planner.ts";
import { costIn, explained, fits, isCity, missing, placeLabel, rank, split, wellKnown, words } from "./match.ts";

const KIND: Record<string, PlaceKind> = { STOP: "station", ADDRESS: "address", PLACE: "place" };
// The map search is worldwide: keep results in and around Germany.
const inRegion = (p: RawPlace) => p.lat > 45 && p.lat < 56.5 && p.lon > 3.5 && p.lon < 18;

const asked = memory<RawPlace[]>(60 * 60_000, 1000); // places don't move: the same search isn't sent twice in an hour
/** One question to the map search. `at` = [lat, lon]: prefer results around there. */
export const geocode = (text: string, { at = null, bias = 5, type: only = "" }: { at?: Pos | null; bias?: number; type?: string } = {}): Promise<RawPlace[]> => {
  const query = `text=${encodeURIComponent(text)}&language=de${only && `&type=${only}`}${at ? `&place=${at[0].toFixed(2)},${at[1].toFixed(2)}&placeBias=${bias}` : ""}`;
  return asked(query, async () => { const r = await routerGet<RawPlace[]>(`/api/v1/geocode?${query}`); return Array.isArray(r) ? r.filter(inRegion) : []; });
};
const unique = (list: RawPlace[]) => { const seen = new Set<string>(); return list.filter((p) => { const k = `${p.type}|${p.name}|${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; return !seen.has(k) && seen.add(k); }); };
const soft = (p: Promise<RawPlace[]>): Promise<RawPlace[]> => p.catch(() => []);

// Said without a town these mean the one near you. good: which results are the real thing.
const rail = (p: RawPlace) => p.type === "STOP" && !!p.modes?.some((m) => /RAIL|SUBURBAN|LONG_DISTANCE/.test(m));
interface Nearby { said: RegExp; ask: string[]; good: (p: RawPlace) => boolean; ofTown?: string[]; stops?: boolean; big?: number; bias?: number }
const NEARBY: Nearby[] = [
  { said: /^(hbf|hauptbahnhof|haupt ?bahnhof|(main|central) (train )?station|bahnhof|bhf|bf|(train|railway) station|station)$/i, ask: ["Hauptbahnhof", "Bahnhof"], good: rail, stops: true, big: 8 },
  { said: /^(flughafen|airport)$/i, ask: ["Flughafen"], good: (p) => p.type === "STOP" && (p.importance ?? 0) > 0.0002, stops: true, big: 50, bias: 5 },
  { said: /^(krankenhaus|klinikum|klinik|hospital|notaufnahme|emergency room)$/i, ask: ["Klinikum", "Krankenhaus"], good: (p) => /^hospital/.test(p.category || "") || p.type === "STOP" },
  { said: /^(uniklinik|uniklinikum|universitätsklinikum|university hospital)$/i, ask: ["Universitätsklinikum"], good: (p) => /^hospital/.test(p.category || "") || p.type === "STOP" },
  { said: /^(uni|universität|university)$/i, ask: ["Universität", "Technische Universität"], ofTown: ["Uni", "TU"], good: (p) => (p.type === "STOP" ? /universität(?!\p{L})|\b(TU|Uni)\b/iu : /^([\p{L}]+[ -])?universität(?!\p{L})(?!.*e\. ?v\.)/iu).test(p.name || "") && (p.type === "STOP" || /none|university|college/.test(p.category || "none")), big: 8, bias: 5 },
];
async function nearby(kind: Nearby, center: Pos): Promise<RawPlace[]> {
  const all = kind.ask.map((q) => geocode(q, { at: center, bias: kind.bias || 10, ...(kind.stops ? { type: "STOP" } : {}) }));
  if (kind.ofTown) { // "TU" alone finds nothing, "TU Darmstadt" does
    const town = (await soft(nearby(NEARBY[0], center)))[0]?.areas?.find((a) => a.default)?.name;
    if (town) all.push(...kind.ofTown.map((q) => soft(geocode(`${q} ${town}`, { type: "STOP" }))));
  }
  const list = unique((await Promise.all(all)).flat()).filter(kind.good);
  const far = (p: RawPlace) => km(center, [p.lat, p.lon]);
  list.sort((a, b) => far(a) - far(b));
  const { big } = kind;
  const around = big ? list.filter((p) => far(p) < big).sort((a, b) => (b.importance || 0) - (a.importance || 0))[0] : null; // the big station of your town, not the closest small one
  return around ? [around, ...list.filter((p) => p !== around)] : list;
}

// English words for things that only have their German name in the map
const GERMAN: [RegExp, string][] = [[/\b(main|central) (train )?station\b/gi, "Hbf"], [/\bairport\b/gi, "Flughafen"], [/\buniversity (hospital|clinic)\b/gi, "Universitätsklinikum"], [/\buniversity\b/gi, "Universität"], [/\bcathedral\b/gi, "Dom"], [/\bpharmacy\b/gi, "Apotheke"], [/\b(bahnhof|bhf) zoo\b/gi, "Zoologischer Garten"], [/\bmc ?donald['’]?s?(?!\p{L})/giu, "McDonald's"],
  [/(?<!\p{L})uni[- ]?klinik(um)?(?!\p{L})/giu, "Universitätsklinikum"], [/(?<!\p{L})uni(?!\p{L})/giu, "Universität"]];

/**
 * All results for a name, best first, and the spot its street or town is at. The search engine can't handle a business,
 * a street and a town at once, so then they are looked up one by one.
 */
async function lookUp(said: string, center: Pos | null): Promise<{ list: RawPlace[]; name?: string; spot?: Pos | null; nearby?: true }> {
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
  if (done && (!center || isCity(best!) || far < 1.5 || best!.areas?.some((a) => a.default && words(a.name).some((w) => words(name).includes(w))))) return { name, list };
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
  const dist = (p: RawPlace) => (center ? km(center, [p.lat, p.lon]) : 0), least = areas.length && missing(area, areas[0]);
  const around = !areas.length || wellKnown(areas[0]) ? areas[0] : areas.filter((p) => missing(area, p) === least).sort((a, b) => dist(a) - dist(b))[0];
  const spot: Pos | null = around ? [around.lat, around.lon] : null, middle = spot || center;
  const more = (await Promise.all([middle ? soft(geocode(what, { at: middle })) : [], town ? soft(geocode(`${what} ${town}`)) : [], center ? soft(geocode(name, { at: center })) : []])).flat();
  const all = unique([...list, ...more]);
  if (split(name).where.length) { // several towns can have this name (Rust in Baden, Rust in Austria): the first one that has the place
    for (const a of [around, ...areas.filter((p) => p !== around && explained(area, p))].filter((p) => !!p).slice(0, 5)) {
      const at: Pos = [a.lat, a.lon], there = rank(name, all, at, at).filter((p) => fits(name, p, at));
      if (there.length) return { name, list: there, spot: at };
    }
  }
  // read as one name ("Café Extrablatt Darmstadt") or as what + where ("mcfit pallas"): whichever finds it
  const whole = rank(name, all, middle, split(name).where.length ? spot : null);
  if (apart === name || !spot || !explained(area, around) || (whole[0] && fits(name, whole[0]))) return { name, list: whole, spot };
  return { name: apart, list: rank(apart, all, middle, spot), spot };
}

export interface Found extends Place { searched: string; options: Place[] }
/**
 * Search a place.
 * @param name    what to look for, best as "name, street, town"
 * @param strict  throw if the best match doesn't explain every typed word (used without AI)
 * @param exact   throw unless every word is there without a spelling mistake
 * @param near    "lat,lon": prefer results close to this point
 * @returns best match + "Did you mean…" alternatives
 */
export async function findPlace(name: string, { strict = false, exact = false, near = null, lang = "de" }: { strict?: boolean; exact?: boolean; near?: string | null; lang?: Lang } = {}): Promise<Found> {
  const center = posOf(near);
  const { name: read = name, list, spot = null, nearby: one } = await lookUp(name, center);
  if (one && !center) throw new UserError(msg(lang, "whichTown", { name }));
  // a small stop far away in another country is not what someone here means by "Charité"
  const abroad = (p: RawPlace) => center && p.country && p.country !== "DE" && !wellKnown(p) && !split(read).where.length && words(read).length < 2 && km(center, [p.lat, p.lon]) > 100;
  const good = one ? list : list.filter((p) => fits(read, p, spot) && !abroad(p)), seen = new Set<string>();
  const offer: Place[] = (good.length ? good : list).map((p) => ({ name: placeLabel(p), kind: KIND[p.type ?? ""] || "place", place: `${p.lat},${p.lon}` }))
    .filter((o) => !seen.has(o.name) && seen.add(o.name)).slice(0, 4);
  // Nothing fits: say so and offer what is close, instead of sending someone to the wrong place.
  if (!good.length) throw new UserError(msg(lang, "notFound", { name }), { searched: name, options: offer });
  if (exact && !one && !words(read).every((w) => costIn(w, good[0]) <= 0.3)) throw new UserError(msg(lang, "notSure", { name }));
  if (strict && !one && !explained(read, good[0], spot)) throw new UserError(msg(lang, "notSure", { name }));
  return { ...offer[0], searched: name, options: offer.slice(1) };
}
