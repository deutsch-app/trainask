// Turning a sentence into a trip request.
//
// To save AI tokens we try, in order:
//   1. plain code, free: peel.ts, when.ts, spots.ts and the quick reader (quick.ts)
//   2. the AI, only when something is left over that plain code doesn't understand, or its places look wrong
//   3. a memory, so the same question never goes to the AI twice in a day

import type { Here, Ignored, Lang, Prefer } from "../../shared/contracts.ts";
import { logError } from "../log.ts";
import { msg, UserError } from "../messages.ts";
import { DTICKET_WORDS } from "../timetable/routing.ts";
import { hasAI, readTripWithAI, type AiAnswer, type Who } from "./ai.ts";
import { berlinNow } from "./dates.ts";
import { noMe, peel, tidyQuestion } from "./peel.ts";
import { HAS_TO, isLabel, needsAI, NEEDS_AI, NO_START, readSimple } from "./quick.ts";
import { HERE, repairAIAnswer, withTime } from "./repair.ts";
import { isBare, leftOut, placesIn, readPlaces } from "./spots.ts";
import { readAround } from "./spotsAround.ts";
import { readWhen } from "./when.ts";

/** Who asks, and from where. */
export interface Asker extends Who { here?: Here | null }
/** What was understood. from, to: names, nothing is looked up yet. */
export interface Question {
  from: string | null; to: string | null; time: string | null; arriveBy: boolean; prefer: Prefer | null; dticket: boolean;
  lateOk?: number | null; early?: number | null;
  ignored?: Ignored[];       // wishes we can't plan
  leftOut?: string;          // a word nobody knows
  trips?: Question[] | null; // several trips in one message: the person picks one
  two?: true;                // only two places, and nothing says which is the start
  pair?: { name: string; at: string | null } | null; // "McFit" next to a stop: maybe the McFit there
  usedQuickReader?: boolean; // no AI was asked, but there is one
  noAI?: true;               // the AI was needed but gave no answer
}
class NoAI extends Error { override name = "NoAI"; }

/** The AI's answer as of now: repaired, with real dates. */
function reading(raw: AiAnswer, text: string): Question {
  const one = (x: AiAnswer): Question => { const { day: _day, clock: _clock, ...q } = withTime(repairAIAnswer(x, text), text); return q; };
  const trips = (Array.isArray(raw.trips) ? raw.trips : []).map(one).filter((q) => q.to);
  return { ...one(raw), ...(trips.length > 1 ? { trips } : {}) };
}

// Same question on the same day -> no new AI call. Its words are remembered, never a moment worked out from them.
const saved = new Map<string, AiAnswer>();
async function readWithAI(text: string, who: Asker): Promise<Question> {
  const key = `${berlinNow().slice(0, 10)}|${text.trim().toLowerCase()}`, known = saved.get(key);
  const raw = known ?? await readTripWithAI(text, who), q = reading(raw, text);
  if (known || (!q.to && !q.from && !q.time)) return q; // don't remember a broken answer
  if (saved.size > 500) saved.delete(saved.keys().next().value!);
  saved.set(key, raw);
  return q;
}
/** The AI's turn after all: the places plain code read weren't found. */
export async function readAgain(text: string, who: Asker): Promise<Question> {
  const p = peel(tidyQuestion(text));
  return p.put(await readWithAI(p.text, who));
}
/** For tests. */
export const forgetReadings = (): void => saved.clear();

// "from Mainz", "ich bin in Mainz": only the start. "i want to travel": not even that. The page asks where to.
const START = /^(?:(?:start(?:ing)?\s+)?(?:from|von|ab)|start(?:ing)?(?:\s+(?:in|at))?|(?:i\s+am|i'?m|we\s+are|we're|ich\s+bin|wir\s+sind)\s+(?:(?:now|currently|jetzt|gerade)\s+)?(?:in|at|am|an|im|bei|beim))\s+(.+)$/iu;
const GO = /(?<!\p{L})(?:go|travel|leave|fahren|losfahren|reisen|trip|reise|fahrt)(?!\p{L})/iu;
const NO_PLACE = /(?<!\p{L})(?:to|go|travel|leave|have|would|like|wanna|must|somewhere|irgendwo(?:hin)?|will|möchte|muss|müssen|wollen|losfahren|reisen|los|weg|a|with|mit)(?!\p{L})/giu;
/** { from, to: null } if the question names no destination, else null. */
async function noEnd(text: string, here?: Here | null): Promise<{ from: string | null; to: null } | null> {
  const t = text.replace(/[\s,;.?!]+$/, "");
  if (!t || HERE.test(t) || HERE.test(t.match(START)?.[1] || "") || (GO.test(t) && NO_START.test(t.replace(NO_PLACE, " ").trim() || "go"))) return { from: null, to: null };
  const m = NEEDS_AI.test(t) ? null : t.match(START), q = m && !HAS_TO.test(m[1]) ? await readAround(m[1], here) : null;
  return q && !q.two && !q.from && q.to ? { from: q.to, to: null } : null;
}
/**
 * Understand a question as cheaply as possible.
 * Returns { ..., usedQuickReader: true } when no AI was used (so the caller can still fall back to the AI).
 * noAI: the AI was needed but gave no answer (on the result, or on the error).
 */
export async function understand(text: string, lang: Lang = "de", who: Asker = {}): Promise<Question> {
  const p = peel(tidyQuestion(text)), plain = await readFree(p.text, lang, who);
  return p.put(plain || await read(p.text, lang, who));
}
// wishes said in the usual words
const WISHES: [RegExp, Partial<Question>][] = [
  [/(?<!\p{L})(?:(?:mit|with|using)\s+(?:dem\s+|the\s+|my\s+|meinem\s+)?)?(?:deutschland\s*-?\s*ticket|d-?ticket)(?!\p{L})/iu, { dticket: true }],
  [/(?<!\p{L})(?:(?:mit\s+)?(?:möglichst\s+|so\s+)?wenig(?:en|e|er)?\s+(?:wie\s+möglich\s+)?(?:umsteigen|umstiegen?)|(?:with\s+)?(?:the\s+|as\s+)?few(?:est|er)?\s+(?:changes|transfers)(?:\s+as\s+possible)?)(?!\p{L})/iu, { prefer: "fewest_changes" }],
  [/(?<!\p{L})(?:möglichst\s+schnell|so\s+schnell\s+wie\s+möglich|am\s+schnellsten|as\s+fast\s+as\s+possible|(?:the\s+)?fastest(?:\s+way)?)(?!\p{L})/iu, { prefer: "fastest" }],
];
// "ich muss in Mainz sein", "i have to be in Frankfurt", "must reach ulm": with an hour that's when you arrive
const BE_THERE = [/^(?:(?:ich|wir)\s+)?(?:(?:muss|müssen|will|wollen|möchten?|sollte?n?)\s+)?(?:in|im|am|an|bei|beim)\s+(.+?)\s+(?:da\s+)?(?:sein|ankommen)$/iu, /^(?:(?:i|we)\s+)?(?:(?:must|should|(?:have|need|want|got)\s+to|gotta|wanna)\s+)?(?:(?:be|arrive)\s+(?:in|at)|reach)\s+(.+)$/iu];
/** A question with a time or a wish in the usual words and places we know: read without the AI. null: that isn't enough. */
async function readFree(text: string, lang: Lang, who: Asker): Promise<Question | null> {
  let rest = text;
  const more: Partial<Question> = {};
  for (const [re, wish] of WISHES) if (re.test(rest)) { rest = rest.replace(re, " ").replace(/\s+/g, " ").replace(/\s+,/g, ",").replace(/^[\s,;.]+|[\s,;]+$/g, ""); Object.assign(more, wish); }
  const when = readWhen(rest);
  if (when) { rest = when.text; Object.assign(more, { time: when.time, arriveBy: when.arriveBy }); }
  const there = when?.clock && when.time ? BE_THERE.map((re) => rest.match(re)).find((m) => !!m) : null;
  if (there && !readPlaces(there[1]) && !(await readAround(there[1], who.here))) return null; // "… in Ulm for a meeting"
  if (there) { rest = `nach ${there[1]}`; more.arriveBy = true; }
  if (rest === text) return null;
  rest = noMe(rest);
  const q = await read(rest, lang, who, true);
  if (q) for (const x of [q, ...(q.trips || [])]) Object.assign(x, more);
  return q;
}
/** A word the AI left out is named on the page. Was it the place we know ("xyzzy" kept, "darmstadt" gone)? Then the whole question is looked up. */
function honest(q: Question, text: string): Question {
  const lost = q.to && !q.trips ? leftOut(text, [q.from, q.to]) : null;
  return !lost ? q : placesIn(lost).length ? { ...q, from: null, to: text } : { ...q, leftOut: lost };
}
/** Two places and nothing says which one is the start: you choose. Without a location the last two are left out. */
const either = (trip: (from: string | null, to: string) => Question, from: string, to: string): Pick<Question, "two" | "trips"> => ({ two: true, trips: [trip(from, to), trip(to, from), trip(null, from), trip(null, to)] });
/** free: only what needs no AI, else null. */
async function read(text: string, lang: Lang, who: Asker): Promise<Question>;
async function read(text: string, lang: Lang, who: Asker, free: true): Promise<Question | null>;
async function read(text: string, lang: Lang, who: Asker, free = false): Promise<Question | null> {
  const ai = hasAI(who.userKey);
  const simple = (): Question => ({ ...readSimple(text), usedQuickReader: ai }); // no AI to ask later: search places less strictly right away
  const start = await noEnd(text, who.here);
  if (start) return { ...readSimple(""), dticket: DTICKET_WORDS.test(text), ...start };
  if (!text || (!/[:;,]/.test(text) && !NEEDS_AI.test(text) && isLabel(readSimple(text).to))) return { ...readSimple(text), to: null }; // "take me home": the AI doesn't know where that is either
  if (!NEEDS_AI.test(text) && !/[:;\n]/.test(text) && text.length < 90) { // only places, maybe misspelled, maybe without "nach": the AI often sees no trip in that
    const plainly = readPlaces(text), known = !needsAI(text) && isLabel(readSimple(text).from);
    const q = known || (plainly && !plainly.wrong) ? plainly : await readAround(text, who.here); // clean names need no look at the map
    const one = (from: string | null, to: string): Question => ({ ...readSimple(""), dticket: false, from, to, usedQuickReader: ai });
    if (q?.two) return { ...one(q.from, q.to), pair: q.pair, ...either(one, q.from!, q.to) };
    if (q && (q.plain || q.wrong)) return one(q.from, q.from || q.wrong || needsAI(text) ? q.to : readSimple(text).to);
  }
  if (!needsAI(text)) return simple();
  if (free) return null;
  try {
    if (!ai) throw new NoAI();
    const q = await readWithAI(text, who);
    // "engale darmstadt hbf": the AI takes a guess at which one is the start
    return q.from && q.to && !q.trips && !NEEDS_AI.test(text) && isBare(text) ? { ...q, ...either((from, to) => ({ ...q, from, to }), q.from, q.to) } : honest(q, text);
  } catch (e) {
    logError("AI not available", e);
    if (NEEDS_AI.test(text) || (!HAS_TO.test(text) && text.trim().split(/\s+/).length > 3)) throw new UserError(msg(lang, "busy"), { noAI: true }); // a time or a wish would be lost: better say so
    return { ...simple(), noAI: true };
  }
}
