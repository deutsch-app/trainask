// The station somebody means by a name.

import type { Lang, Place } from "../../shared/contracts.ts";
import { memory } from "../memory.ts";
import { core } from "./match.ts";
import { findPlace, type Found } from "./places.ts";

/** The place with this name, never another one: "Koeln" is Köln, but "Soest" stays Soest. An unclear name is an error. */
async function placeCalled(name: string, lang: Lang): Promise<Found> {
  const spelled = name.replace(/([aou])e/gi, (_, v: string) => `${v}\u0308`.normalize("NFC"));
  const found = await Promise.allSettled([...new Set([name, spelled])].map((n) => findPlace(n, { strict: true, lang })));
  const good = found.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const best = good.find((p) => core(p.name) === core(name)) ?? good[0];
  if (best) return best;
  throw (found[0] as PromiseRejectedResult).reason;
}

const known = memory<Place>(10 * 60_000, 500);
/** "München" is a city, but on a station board you mean its station. */
export const stationCalled = (name: string, lang: Lang): Promise<Place> => known(`${name.trim().toLowerCase()}|${lang}`, async () => {
  const p = await placeCalled(name, lang);
  if (p.kind === "station") return p;
  // a city: its main station, not just any stop that has the city's name (the airport, say)
  const main = await findPlace(`${p.name} Hbf`, { strict: true, near: p.place, lang }).catch(() => null);
  return main?.kind === "station" ? main : p.options.find((o) => o.kind === "station") || p;
});
