// spots.ts with the stops around you and around the towns in the question, and with a look at the map
// before a name is called misspelled.

import type { Here, Pos, SpotsAnswer } from "../../shared/contracts.ts";
import { memory } from "../memory.ts";
import { UserError } from "../messages.ts";
import { KINDS } from "./names.ts";
import { findPlace, geocode } from "./places.ts";
import { entry, flat, HBF, isBare, joined, placesIn, readPlaces, type Entry, type JoinedSpot, type Reading } from "./spots.ts";
import { stopsAround } from "./suggest.ts";

const middle = memory<Pos | null>(24 * 60 * 60_000, 300);
const townAt = (name: string) => middle(name, async () => { const p = (await geocode(`${name} Hbf`, { type: "STOP" }))[0] || (await geocode(name))[0]; return p ? [p.lat, p.lon] : null; });
const ready = memory<Entry[]>(60 * 60_000, 60);
/** The stops around a point, also under their name without the town ("Darmstadt Luisenplatz" -> "Luisenplatz"). */
const entriesAround = ([lat, lon]: Pos) => ready(`${lat.toFixed(2)},${lon.toFixed(2)}`, async () => {
  const stops = await stopsAround({ lat, lon }), count = new Map<string, number>();
  for (const s of stops) { const w = s.name.split(/[ ,]/)[0]; count.set(w, (count.get(w) || 0) + 1); }
  return stops.flatMap((s) => {
    const o = { place: `${s.lat},${s.lon}` }, first = s.name.split(/[ ,]/)[0], rest = s.name.slice(first.length).replace(/^[\s,-]+/, "");
    const short = count.get(first)! >= 4 && flat(rest).replace(/[^a-z]/g, "").length >= 5 && !KINDS.some((k) => flat(k) === flat(rest)) ? entry(s.name, "stop", { ...o, called: rest }) : [];
    return [...entry(s.name, HBF.test(rest) ? "station" : "stop", o), ...short];
  });
});
/** Everything worth comparing this text with: around you, and around the towns in it. */
export async function stopsFor(text: string, here: Here | null | undefined): Promise<Entry[]> {
  const towns = [...new Set(placesIn(text).filter((s) => s.kind === "town" && !s.guess).map((s) => s.name))].slice(0, 2);
  const at = [here ? ([here.lat, here.lon] as Pos) : null, ...(await Promise.all(towns.map((n) => townAt(n).catch(() => null))))].filter((x) => !!x);
  return (await Promise.all(at.map((x) => entriesAround(x).catch(() => [])))).flat();
}

/** "Alsbach" is no misspelled "Ansbach": there is a place with exactly this name. */
const exists = (name: string) => findPlace(name.trim(), { exact: true }).then(() => true, (e: unknown) => !(e instanceof UserError)); // no answer: better say nothing
/** readPlaces with the stops around, but a real place keeps its name, however close it is to another one. */
export async function readAround(text: string, here?: Here | null): Promise<Reading | null> {
  const stops = await stopsFor(text, here), wrong = joined(placesIn(text, stops), text).filter((s) => s.wrong);
  const real = (await Promise.all(wrong.map(async (s) => ((await exists(s.typed)) ? s : null)))).filter((s) => !!s), q = readPlaces(text, stops);
  if (q) for (const s of real) for (const end of ["from", "to"] as const) if (q[end] === s.said) q[end] = s.typed;
  return q;
}
/** The name of a place without its spelling mistakes, or null if there are none (or it isn't one we know). */
export async function corrected(name: string, here?: Here | null): Promise<string | null> {
  const q = readPlaces(name, await stopsFor(name, here));
  return q && q.wrong && !q.from ? q.to : null;
}
/** The places in a question nobody understood, to choose from: "engale darmsatd hbf" -> ["Darmstadt Hbf"]. */
export const mentioned = async (text: string, here?: Here | null): Promise<string[]> => [...new Set(joined(placesIn(text, await stopsFor(text, here)), text).filter((s) => !s.guess).map((s) => s.said))].slice(0, 3);

/** Which letters of the text are places, and its name without mistakes: shown while you type. */
export async function markPlaces(text: string, here: Here | null): Promise<SpotsAnswer> {
  if (text.trim().length < 3) return { marks: [], read: null };
  const stops = await stopsFor(text, here), q = readPlaces(text, stops);
  let right = q && q.wrong && !q.two && !q.from && !(await exists(text)) ? q.to : null;
  if (!q && isBare(text)) { // "engale darmsatd hbf": one misspelled place among words nobody knows
    const [one, more] = joined(placesIn(text, stops), text) as (JoinedSpot | undefined)[];
    if (one?.wrong && !one.guess && !more && one.typed.length > 5 && !(await exists(one.typed))) right = one.said;
  }
  return { marks: joined(placesIn(text, stops), text).filter((s) => !s.guess || right).map((s): [number, number] => [s.start, s.end]), read: right };
}
