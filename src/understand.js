// Turning a sentence into a trip request: { from, to, time, arriveBy, prefer, dticket, lateOk, early }.
//
// To save AI tokens we try, in order:
//   1. the quick reader (plain code, free) for simple questions like "from X to Y"
//   2. the AI, only when the question has times/wishes, or the quick reader's places look wrong
//   3. a cache, so the same question never goes to the AI twice in a day

import { config } from "./config.js";
import { readTripWithAI } from "./ai.js";
import { berlinNow, whenFrom } from "./dates.js";
import { DTICKET_WORDS } from "./routing.js";

// Words that mean the question is more than "from X to Y" – those go to the AI.
const NEEDS_AI = /\b(tomorrow|today|tonight|morning|evening|afternoon|night|at\s*\d|\d{1,2}[:.]\d{2}|\d{1,2}\s*(am|pm|uhr)|by|before|after|arriv\w*|leav\w*|fast\w*|quick\w*|chang\w*|transfer\w*|direct\w*|regional\w*|ticket\w*|cheap\w*|late|spare|early|reach\w*|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morgen|heute|ankunft|nach|von|umsteig\w*)\b/i;
const HAS_TO = /(^|\s)to\s+\S/i;

export function needsAI(text) {
  return !HAS_TO.test(text) || NEEDS_AI.test(text);
}

/**
 * The quick reader: understands "from X to Y", "X to Y", "to Y", "i want to go to Y",
 * "how do i get to Y", "take me to Y" – no AI needed.
 */
export function readSimple(text) {
  let t = text.replace(/[?.!]+$/, "").trim();

  // openers like "i want to go", "how do i get", "take me"
  t = t
    .replace(/^(i|we)\s+(want|need|have|would like|wanna|must)\s+(to\s+)?(go|get|travel|be|reach|drive|ride)\s+/i, "")
    .replace(/^(please\s+)?(take me|bring me|get me|how (do|can|should) i (get|go|travel)|route|directions)\s+/i, "");

  // filler like "… i have to reach on monday" – only cut it if a "to <place>" part is still left
  const withoutFiller = t.replace(/[,;]?\s+(i|we)\s+(have|need|want|must|should|would)\b.*$/i, "");
  if (HAS_TO.test(withoutFiller)) t = withoutFiller;

  // cut trailing time words and questions off a place name
  const tidy = (x) => x && x
    .replace(/[,;]?\s+(i|we)\s+(have|need|want|must|should|would)\b.*$/i, "")
    .replace(/[,;]?\s+(on|at|by|before|tomorrow|today|tonight|which|what|how|when|please|asap|morgen|heute|um)\b.*$/i, "")
    .replace(/[,;]?\s+\d{1,2}\s*(am|pm|uhr)\b.*$/i, "")
    .trim();

  const base = { time: null, arriveBy: /arriv|before|by\s+\d/i.test(t), prefer: null, dticket: DTICKET_WORDS.test(t) };
  const m = t.match(/^(?:(?:from\s+)?(.+?)\s+)?to\s+(.+?)(?:\s+(?:at|tomorrow|today|now|arriv\w*|by|before)\b.*)?$/i);
  if (!m) return { ...base, from: null, to: tidy(t) };

  let from = tidy(m[1]) || null;
  if (from && /^(here|my location|me)$/i.test(from)) from = null;
  const to = tidy(m[2]).replace(/\s+(with|using)\s+(the\s+)?(deutschland\s*ticket|d-?ticket)$/i, "");
  return { ...base, from, to };
}

/** Safety net: if the AI's answer is missing or misplaces something, repair it from the sentence. */
export function repairAIAnswer(q, text) {
  q = q && typeof q === "object" ? { ...q } : {};
  q.to = q.to || q.destination || q.dest || null;
  q.from = q.from ?? q.origin ?? null;
  if (typeof q.from === "string" && /^(null|none|here|current location|my location)$/i.test(q.from.trim())) q.from = null;
  if (!q.to && q.from && /^\s*to\b/i.test(text)) [q.to, q.from] = [q.from, null]; // put in the wrong field
  if (!q.to || !String(q.to).trim()) {
    const simple = readSimple(text);
    q.to = simple.to;
    q.from ||= simple.from;
  }
  return q;
}

/** AI reading + repair + real dates. */
async function readWithAI(text) {
  const q = repairAIAnswer(await readTripWithAI(text), text);
  q.time = whenFrom(q.day, q.clock) || (q.time && !isNaN(new Date(q.time)) ? q.time : null);
  if (q.time && q.arriveBy && q.early > 0) q.time = new Date(new Date(q.time) - q.early * 60000).toISOString(); // "be there 10 min early"
  return q;
}

// Same question on the same day -> same answer, no new AI call.
const cache = new Map();
export async function readWithAICached(text) {
  const key = berlinNow().slice(0, 10) + "|" + text.trim().toLowerCase();
  if (cache.has(key)) return { ...cache.get(key) };
  const q = await readWithAI(text);
  if (!q.to) return q; // don't remember a broken answer
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(key, q);
  return { ...q };
}

/**
 * Understand a question as cheaply as possible.
 * Returns { ..., usedQuickReader: true } when no AI was used (so the caller can still fall back to the AI).
 */
export async function understand(text) {
  if (!config.ai.provider) return readSimple(text);
  if (!needsAI(text)) return { ...readSimple(text), usedQuickReader: true };
  return readWithAICached(text);
}
