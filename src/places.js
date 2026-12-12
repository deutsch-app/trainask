// Finding places ("Neckarstraße 15, Darmstadt", "Frankfurt Hbf", a company …) with the route planner's map search.

import { routerGet } from "./routing.js";
import { msg } from "./i18n.js";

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
const km = (a, b) => {
  const r = Math.PI / 180;
  return Math.hypot((b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), (b[0] - a[0]) * r) * 6371;
};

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
    const center = near.split(",").map(Number);
    // keep the search engine's ranking, but push results far away (over 150 km) down
    list = list
      .map((p, i) => ({ p, score: i + (km(center, [p.lat, p.lon]) > 150 ? 5 : 0) }))
      .sort((a, b) => a.score - b.score)
      .map((x) => x.p);
  }
  if (!list.length) {
    throw new Error(msg(lang, "notFound", { name }));
  }

  const options = list.slice(0, 4).map((p) => ({ name: placeLabel(p), kind: KIND[p.type] || "place", place: `${p.lat},${p.lon}` }));
  if (strict && !looksRight(name, options[0].name)) throw new Error(msg(lang, "notSure", { name }));
  return { ...options[0], searched: name, options: options.slice(1) };
}
