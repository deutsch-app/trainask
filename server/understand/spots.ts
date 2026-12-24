// Which words of a question are places? "macfi darmsatd" -> McFit, Darmstadt. Knows towns, the stops around you and around
// the towns named, shops with many branches and words like "Hbf" or "Flughafen", and forgives spelling mistakes. No AI.
// Pure: spotsAround.ts brings the stops.

import { typos } from "./match.ts";
import { KINDS, SHOPS, TOWNS } from "./names.ts";

export const HBF = /^(hbf|hauptbahnhof)$/i;

export const flat = (x: string) => x.toLowerCase().replace(/['’`´]/g, "").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/str\.?(?![a-z])/g, "strasse").replace(/&/g, " ");
const parts = (x: string) => flat(x).split(/[^a-z0-9]+/).filter(Boolean);
export type SpotKind = "town" | "shop" | "kind" | "stop" | "station";
/** Something to compare with. place: "lat,lon" of a stop. */
export interface Entry { name: string; kind: SpotKind; words: string[]; key: string; place?: string }
interface Token { raw: string; start: number; end: number; words: string[] }
/** A place in a text: a, b its first and last word; start, end its letters. wrong: mistakes in it. guess: another place may be meant. */
export interface Spot extends Entry { a: number; b: number; start: number; end: number; wrong: number; guess: boolean; typed: string }
/** said: its full name. town: "McFit" + "Darmstadt" */
export interface JoinedSpot extends Spot { said: string; town?: string }
const UMLAUT: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue" };
/** Something to compare with. "Köln" is there twice: as "koln" and as "koeln". called: its shorter name. */
export function entry(name: string, kind: SpotKind, { called = name, ...more }: { called?: string; place?: string } = {}): Entry[] {
  const spelled = called.replace(/[äöü]/gi, (c) => UMLAUT[c.toLowerCase()]);
  return [...new Set([called, spelled])].map((n) => { const words = parts(n); return { ...more, name, kind, words, key: words.join("") }; });
}
const FIXED = [...TOWNS.flatMap((n) => entry(n, "town")), ...SHOPS.flatMap((n) => entry(n, "shop")), ...KINDS.flatMap((n) => entry(n, "kind"))];

/** Mistakes allowed in a word of this length. */
const allowed = (n: number) => (n < 4 ? 0 : n < 7 ? 1 : n < 12 ? 2 : 3);
const sorted = (x: string) => [...x].sort().join("");
/** How many mistakes turn the typed word into this one? null: it's another word. */
let seen = new Map<string, number | null>(); // of this text: "darmstadt" is in the names of 300 stops
function mistakes(typed: string, word: string): number | null {
  if (typed === word) return 0;
  const key = `${typed} ${word}`;
  let n = seen.get(key);
  if (n === undefined) seen.set(key, n = count(typed, word));
  return n;
}
function count(typed: string, word: string): number | null {
  const most = allowed(Math.max(typed.length, word.length));
  if (!most || /\d/.test(typed + word) || Math.abs(typed.length - word.length) > most) return null;
  if (word.length === 4 || typed.length === 4) { if (typed.length === 4 && word.length === 4 ? sorted(typed) !== sorted(word) || typed[0] !== word[0] : Math.min(typed.length, word.length) < 4 || typed[0] !== word[0]) return null; } // "ikae", but "mainz" is not "main"
  const n = typos(typed, word);
  return n > most || (typed[0] !== word[0] && n > 1) ? null : n;
}
/** The typed words against a place: word by word, or written apart or together ("luisen plaz"). */
function compare(words: string[], e: Entry): number | null {
  const key = words.join("");
  if (key === e.key) return 0;
  if (words.length === e.words.length) {
    let sum = 0;
    for (let i = 0; i < words.length; i++) { const n = mistakes(words[i], e.words[i]); if (n == null) return null; sum += n; }
    return sum;
  }
  if (Math.min(key.length, e.key.length) < 7 || Math.abs(words.length - e.words.length) > 1) return null;
  const n = mistakes(key, e.key);
  return n != null && n <= 2 ? n : null;
}

const TO = /^(to|nach|zum|zur|zu|nahc|ncah|nch|nac|ins?)$/i, FROM = /^(from|von|vom|ab|form|vno|fom)$/i;
const FILL = /^(ich|wir|i|we|im|will|wollen|möchte|moechte|muss|must|want|wanna|need|have|go|going|get|fahren|gehen|kommen|komme|bring|take|show|find|suche|brauche|mich|mir|me|us|uns|wie|how|do|can|bitte|please|jetzt|now|the|a|an|der|die|das|den|dem|and|und|in|bei|at|near|am|im|ok|hey|hi|hallo|hello|route|weg|way)$/i;

/** Only names, up to six words: no "to", no "from", no "I want". */
export const isBare = (text: string): boolean => { const all = tokens(text); return all.length <= 6 && !/[,;:\n]/.test(text) && !all.some((x) => TO.test(x.raw) || FROM.test(x.raw) || FILL.test(x.raw)); };

/** Words of a short question that the AI left out without a trace: "xyzzy darmstadt" -> Darmstadt Hbf. A translated one left a new word. */
export function leftOut(text: string, names: (string | null)[]): string | null {
  const typed = tokens(text).filter((x) => !FILL.test(x.raw)), got = names.flatMap((n) => (n ? parts(n) : [])), like = (a: string, b: string) => a.startsWith(b) || b.startsWith(a) || typos(a, b) <= Math.max(1, Math.round(Math.max(a.length, b.length) * 0.4));
  if (!isBare(text) || got.some((w) => !/^(hbf|hauptbahnhof|bahnhof|main)$/.test(w) && !typed.some((x) => x.words.some((y) => like(w, y))))) return null;
  const lost = typed.filter((x) => x.words.join("").length > 3 && !x.words.some((y) => got.some((w) => like(w, y)))).map((x) => x.raw);
  return lost.length ? lost.join(" ") : null;
}

/** The words with their places in the text. */
const tokens = (text: string): Token[] => [...text.matchAll(/[\p{L}\d][\p{L}\d'’&.]*/gu)].map((m) => ({ raw: m[0], start: m.index, end: m.index + m[0].replace(/[.'’]+$/, "").length, words: parts(m[0]) }));

/**
 * The places in a text, in their order: [{ name, kind, start, end, wrong, guess, …stop }]. wrong: mistakes in it.
 * guess: so many for such a short word that another place may be meant ("macfi").
 */
export function placesIn(text: string, stops: Entry[] = []): Spot[] {
  interface Hit { a: number; b: number; e: Entry; wrong: number; guess: boolean; score: number }
  const all = tokens(text), known = [...FIXED, ...stops], found: Hit[] = [];
  seen = new Map();
  for (let a = 0; a < all.length; a++) {
    if (TO.test(all[a].raw) || FROM.test(all[a].raw) || FILL.test(all[a].raw)) continue;
    for (let b = a; b < Math.min(all.length, a + 5); b++) {
      if (TO.test(all[b].raw) || FROM.test(all[b].raw)) break;
      if (b > a && /[,;:\n]/.test(text.slice(all[b - 1].end, all[b].start))) break;
      if (FILL.test(all[b].raw)) continue;
      const words = all.slice(a, b + 1).flatMap((x) => x.words), n = words.join("").length;
      for (const e of known) {
        let wrong = compare(words, e), guess = false;
        if (wrong == null && e.kind === "shop" && words.length === 1 && n >= 5 && n <= 6 && e.key.length >= 5 && words[0][0] === e.key[0] && typos(words[0], e.key) === 2) { wrong = 2; guess = true; }
        if (wrong != null) found.push({ a, b, e, wrong, guess, score: n - wrong * 2 - (guess ? 2 : 0) + (e.kind === "town" ? 0.3 : 0) });
      }
    }
  }
  const out: Hit[] = [];
  for (const f of found.sort((x, y) => y.score - x.score || x.wrong - y.wrong)) if (!out.some((o) => f.a <= o.b && f.b >= o.a)) out.push(f);
  return out.sort((x, y) => x.a - y.a).map(({ a, b, e, wrong, guess }) => ({ ...e, a, b, start: all[a].start, end: all[b].end, wrong, guess, typed: text.slice(all[a].start, all[b].end) }));
}

/** "McFit Darmstadt" and "McFit in Darmstadt" are one place. */
export function joined(spots: Spot[], text: string): JoinedSpot[] {
  const next = (last: Spot, s: Spot) => /^[\s,]*((in|im|bei|at|near)\s+)?$/i.test(text.slice(last.end, s.start));
  const out: JoinedSpot[] = [];
  for (const s of spots) {
    const last = out.at(-1), town: [Spot, Spot] | null = last && !last.town && next(last, s) && (last.kind === "town") !== (s.kind === "town") && !/station/.test(last.kind + s.kind) ? (s.kind === "town" ? [last, s] : [s, last]) : null;
    if (!last || !town) { out.push({ ...s, said: s.name }); continue; }
    const [thing, city] = town, stop = thing.kind === "stop";
    if (stop && !thing.name.includes(city.name)) { out.push({ ...s, said: s.name }); continue; } // Luisenplatz of your town and "Mainz" are two places
    out[out.length - 1] = { ...thing, a: last.a, b: s.b, start: last.start, end: s.end, town: city.name, wrong: last.wrong + s.wrong, guess: last.guess || s.guess, typed: `${last.typed} ${s.typed}`,
      said: stop ? thing.name : thing.kind === "shop" ? `${thing.name}, ${city.name}` : HBF.test(thing.name) ? `${city.name} Hbf` : `${thing.name} ${city.name}` };
  }
  return out;
}

export interface Reading { from: string | null; to: string; wrong: boolean; plain: boolean; two?: true; pair?: { name: string; at: string | null } | null }
/**
 * What the question says if every word of it is a place, "from", "to" or small talk; else null (the AI's turn).
 * { from, to }: names. wrong: something is misspelled. two: nothing says which of the two is the start.
 * pair: "McFit" next to a stop may also be the McFit there.
 */
export function readPlaces(text: string, stops: Entry[] = []): Reading | null {
  const all = tokens(text), spots = joined(placesIn(text, stops), text);
  if (!spots.length || spots.length > 2) return null;
  const inside = (i: number) => spots.some((s) => i >= s.a && i <= s.b), free = all.filter((_, i) => !inside(i));
  if (!free.every((x) => TO.test(x.raw) || FROM.test(x.raw) || FILL.test(x.raw))) return null;
  const role = (s: JoinedSpot): "from" | "to" | null => { for (let i = s.a - 1; i >= 0 && !inside(i); i--) { if (FROM.test(all[i].raw)) return "from"; if (TO.test(all[i].raw) && !/^ins?$/i.test(all[i].raw)) return "to"; } return null; };
  const [x, y] = spots as [JoinedSpot, JoinedSpot | undefined], rx = role(x), wrong = spots.some((s) => s.wrong);
  if (!y) return rx === "from" ? null : { from: null, to: x.said, wrong, plain: !rx };
  const ry = role(y);
  if ((rx === ry && rx) || (rx === "to" && !ry)) return null; // "to X to Y", "to X Y": the AI's turn
  if (rx === "from" || ry === "to") return { from: x.said, to: y.said, wrong, plain: !(rx && ry) };
  if (rx === "to" || ry === "from") return { from: y.said, to: x.said, wrong, plain: !(rx && ry) };
  const [thing, there] = [[x, y], [y, x]].find(([p, q]) => /shop|kind/.test(p.kind) && !p.town && /stop|station/.test(q.kind)) || [];
  return { from: x.said, to: y.said, wrong, plain: true, two: true, pair: thing && there ? { name: `${thing.said}, ${there.said}`, at: there.place || null } : null };
}
