// Finding places ("Neckarstraße 15, Darmstadt", "Frankfurt Hbf", a company …) with the route planner's map search.

import { routerGet } from "./routing.js";
import { msg, UserError } from "./i18n.js";

const KIND = { STOP: "station", ADDRESS: "address", PLACE: "place" };

/** A readable name for a search result, e.g. "Neckarstraße 15, Darmstadt" or "Frankfurt (Main) Hbf". */
export function placeLabel(p) {
  let name = p.name || "";
  if (p.type === "ADDRESS" && p.houseNumber && !name.includes(p.houseNumber)) name = `${p.street || name} ${p.houseNumber}`;
  const areas = Array.isArray(p.areas) ? p.areas : [];
  const city = (areas.find((a) => a.default) || areas.find((a) => a.adminLevel === 8) || areas[0] || {}).name;
  return city && p.type !== "STOP" && !name.includes(city) ? `${name}, ${city}` : name;
}

/** Does the found name look like what was typed? Catches typos when the quick reader (no AI) was used. */
const normalize = (x) => x.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/strasse/g, "str");
export function looksRight(typed, found) {
  const f = normalize(found);
  const words = normalize(typed).split(/[^a-z]+/).filter((w) => w.length >= 4);
  return !words.length || words.some((w) => f.includes(w));
}

// The map search is worldwide – keep results in and around Germany.
const inRegion = (p) => p.lat > 45 && p.lat < 56.5 && p.lon > 3.5 && p.lon < 18;
export const km = (a, b) => {
  const r = Math.PI / 180;
  return Math.hypot((b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), (b[0] - a[0]) * r) * 6371;
};

// The part of a name that says which place it is: "Köln Hbf" / "Koeln Hauptbahnhof" -> "koln"
export const core = (x) => normalize(x).replace(/([aou])e/g, "$1").replace(/hauptbahnhof|bahnhof|\b(hbf|bhf|bf)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Keep the search engine's ranking, but prefer places near `center` when the name exists more than once.
 * A place that doesn't have the typed name never wins just because it is closer (Köln Hbf must not become Bonn Hbf).
 */
export function rank(name, list, center) {
  const typed = core(name), words = typed.split(" ").filter(Boolean);
  const pos = (p) => [p.lat, p.lon];
  const missing = (p) => { const label = core(placeLabel(p)); return words.filter((w) => !label.includes(w)).length; };
  const fewest = Math.min(...list.map(missing));
  const exact = list.filter((p) => core(p.name || "") === typed);
  const onlyOne = typed && exact.every((p) => km(pos(p), pos(exact[0])) < 50); // one place with exactly this name
  return list
    .map((p, i) => ({ p, score: i + (missing(p) > fewest ? 20 : 0) + (km(center, pos(p)) > 150 && !(onlyOne && exact.includes(p)) ? 5 : 0) }))
    .sort((a, b) => a.score - b.score)
    .map((x) => x.p);
}

/**
 * Search a place.
 * @param {string} name     what to look for
 * @param {object} options
 * @param {boolean} options.strict  throw if the best match doesn't look like `name` (used without AI)
 * @param {string}  options.near    "lat,lon" – prefer results within 150 km of this point
 * @param {string}  options.lang    "de" | "en" – language of error messages
 * @returns {{name, kind, place: "lat,lon", searched, options: Array}} best match + "Did you mean…" alternatives
 */
export async function findPlace(name, { strict = false, near = null, lang = "de" } = {}) {
  const results = await routerGet(`/api/v1/geocode?text=${encodeURIComponent(name)}&language=de`);
  let list = Array.isArray(results) ? results.filter(inRegion) : [];

  if (near && list.length) {
    list = rank(name, list, near.split(",").map(Number));
  }
  if (!list.length) {
    throw new UserError(msg(lang, "notFound", { name }));
  }

  const options = list.slice(0, 4).map((p) => ({ name: placeLabel(p), kind: KIND[p.type] || "place", place: `${p.lat},${p.lon}` }));
  if (strict && !looksRight(name, options[0].name)) throw new UserError(msg(lang, "notSure", { name }));
  return { ...options[0], searched: name, options: options.slice(1) };
}
