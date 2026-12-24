// Which stations fit what is typed: forgiving about umlauts, "Hauptbahnhof" and one mistake per word. Pure.

import type { StopHint } from "../../../../shared/contracts.ts";
import { metersBetween } from "../../core/geo.ts";
import { escaped } from "./phrase.ts";

const plain = (x: string) => x.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/strasse/g, "str").replace(/([aou])e/g, "$1").replace(/hauptbahnhof/g, "hbf").replace(/[^a-z0-9]+/g, " ").trim();
const wordsOf = (x: string) => plain(x).split(" ").filter(Boolean);

/** Does the typed word start this one? From four letters on with one mistake ("luisnplatz"), never in the first letter. */
function begins(typed: string, word: string): boolean {
  if (word.startsWith(typed)) return true;
  if (typed.length < 4) return false;
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i++;
  if (!i) return false;
  const rest = (a: number, b: number) => word.slice(b).startsWith(typed.slice(a));
  return rest(i + 1, i) || rest(i, i + 1) || rest(i + 1, i + 1) || (typed[i] === word[i + 1] && typed[i + 1] === word[i] && rest(i + 2, i + 2));
}

/** Is every typed word a whole word of the name? "Mainz" is not "Mainzer Straße". */
export function isWhole(typed: string, stop: StopHint): boolean {
  const names = wordsOf(stop.name), want = wordsOf(typed);
  return want.length > 0 && want.every((w) => names.includes(w));
}

/** The stops that fit, best first: every typed word starts a word of the name; exact before misspelled, close before far. guesses = false: without the misspelled ones. */
export function matching(stops: StopHint[], typed: string, guesses = true): StopHint[] {
  const want = wordsOf(typed);
  if (!want.length) return [];
  return stops.flatMap((s) => {
    const names = wordsOf(s.name);
    if (!want.every((w) => names.some((x) => begins(w, x)))) return [];
    const exact = want.every((w) => names.some((x) => x.startsWith(w)));
    return exact || guesses ? [{ s, score: (exact ? 0 : 50) + (s.km ?? 20) - (s.rail ? 0.5 : 0) }] : [];
  }).sort((a, b) => a.score - b.score).map((x) => x.s);
}

/** The same station under two names ("Darmstadt Hbf", "Darmstadt Hauptbahnhof"). */
function isSame(a: StopHint, b: StopHint): boolean {
  if (plain(a.name) === plain(b.name)) return true;
  if (!a.rail || !b.rail || a.lat == null || a.lon == null || b.lat == null || b.lon == null || metersBetween([a.lat, a.lon], [b.lat, b.lon]) > 300) return false;
  const [few, many] = [a, b].map((s) => wordsOf(s.name).filter((w) => !/^(hbf|bahnhof|bhf)$/.test(w))).sort((m, n) => m.length - n.length) as [string[], string[]];
  return few.every((w) => many.includes(w));
}

/** The list under the box. close: the stops around, far: what the server found. An empty box shows the closest ones if there is a title for them (head). */
export function listFor(typed: string | null, close: StopHint[], far: StopHint[], most: number, head = false): StopHint[] {
  let all: StopHint[] = [];
  if (typed) {
    const here = matching(close, typed, false);
    all = [...here.slice(0, 4), ...matching(far, typed, false), ...here.slice(4), ...matching(close, typed), ...far]; // always room for a big station further away; guesses last
    const start = plain(typed), main = (s: StopHint) => Number(s.rail && /hbf/.test(plain(s.name)) && plain(s.name).startsWith(start));
    all.sort((a, b) => main(b) - main(a)); // "darm": Darmstadt Hbf before the Darmstädter Straße round the corner
  } else if (typed === "" && head) all = close.slice(0, 4);
  const shown: StopHint[] = [];
  for (const s of all) if (shown.length < most && !shown.some((x) => isSame(x, s))) shown.push(s);
  return shown;
}

/** The name in three parts, the typed letters in the middle. */
export function typedPart(name: string, typed: string): [string, string, string] {
  const last = typed.split(/\s+/).filter(Boolean).at(-1)?.toLowerCase(), low = name.toLowerCase();
  const at = last ? low.search(new RegExp(`(^|[^\\p{L}])${escaped(last)}`, "u")) : -1;
  if (!last || at < 0) return [name, "", ""];
  const from = low.indexOf(last, at);
  return [name.slice(0, from), name.slice(from, from + last.length), name.slice(from + last.length)];
}
