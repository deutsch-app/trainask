// Turning a sentence into a trip request: { from, to, time, arriveBy, prefer, dticket, lateOk, early }.
//
// To save AI tokens we try, in order:
//   1. the quick reader (plain code, free) for simple questions like "from X to Y"
//   2. the AI, only when the question has times/wishes, or the quick reader's places look wrong
//   3. a cache, so the same question never goes to the AI twice in a day

import { readTripWithAI, hasAI } from "./ai.js";
import { berlinNow, whenFrom } from "./dates.js";
import { DTICKET_WORDS } from "./routing.js";
import { msg, UserError } from "./i18n.js";
import { onlySaid } from "./places.js";

// Questions can be German or English.
// Words that mean the question is more than "from X to Y" / "von X nach Y" – those go to the AI.
// (?<!\p{L}) … (?!\p{L}) are word edges that also work with ä, ö, ü, ß.
const NEEDS_AI = new RegExp("(?<!\\p{L})(" + [
  // English
  "tomorrow", "today", "tonight", "morning", "evening", "afternoon", "night", "at\\s*\\d", "by", "before", "after",
  "arriv\\p{L}*", "leav\\p{L}*", "fast\\p{L}*", "quick\\p{L}*", "chang\\p{L}*", "transfer\\p{L}*", "direct\\p{L}*",
  "regional\\p{L}*", "ticket\\p{L}*", "cheap\\p{L}*", "late", "spare", "early", "reach\\p{L}*",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  // German
  "heute", "morgen\\p{L}*", "übermorgen", "abends?", "nachmittags?", "mittags?", "vormittags?", "nachts?", "früh\\p{L}*",
  "um\\s*\\d", "gegen\\s*\\d", "bis", "vor", "spätestens", "ankunft", "ankommen", "anzukommen", "abfahrt", "losfahren",
  "schnell\\p{L}*", "umsteig\\p{L}*", "direkt\\p{L}*", "günstig\\p{L}*", "billig\\p{L}*", "spät\\p{L}*", "verspät\\p{L}*",
  "montags?", "dienstags?", "mittwochs?", "donnerstags?", "freitags?", "samstags?", "sonntags?", "wochenende",
  // times in both
  "\\d{1,2}[:.]\\d{2}", "\\d{1,2}\\s*(am|pm|uhr|h)",
].join("|") + ")(?!\\p{L})", "iu");

// "to Y" in English, "nach Y" / "zum Y" / "zur Y" / "zu Y" in German
const TO_WORDS = "to|nach|zum|zur|zu|in\\s+die|in\\s+den";
const HAS_TO = new RegExp(`(^|\\s)(${TO_WORDS})\\s+\\S`, "i");

// "i need a pharmacy", "looking for mcfit", "wo ist das Rathaus": what follows is the destination
const WANT = /^(?:(?:i|we)(?:\s+am|'m|\s+are|'re)?\s+(?:need|want|looking for|searching for)|looking for|searching for|where(?:'s|\s+is)|(?:ich|wir)\s+(?:brauchen?|suchen?|will|wollen)|wo\s+ist|suche)\s+(?!to\s|nach\s|zu[mr]?\s)(?:here\s+|hier\s+)?(?:(?:an?|the|some|einen?|die|der|das|den)\s+)?(?=\S+(?:\s+\S+){0,3}$)/i;

// Signs the sentence is more than the quick reader can handle safely:
//   "to X from Y" (start said last), "work: …", "my location", "home", long rambling place names.
const COMPLEX = new RegExp(`[:;]|(^|\\s)(${TO_WORDS})\\s.+\\s(from|von|ab)\\s|\\b(work|office|home|my location|arbeit|büro|zuhause|nach hause|mein standort)\\b`, "i");
const looksBroken = (q) => [q.from, q.to].some((x) => x && (x.split(/\s+/).length > 6 || /^(i|we|ich|wir)\b|\b(want|will|möchte)\b/i.test(x)));

export function needsAI(text) {
  return (!HAS_TO.test(text) && !WANT.test(text.trim())) || NEEDS_AI.test(text) || COMPLEX.test(text) || looksBroken(readSimple(text));
}

/**
 * The quick reader: understands simple questions without AI, in English or German:
 *   "from X to Y", "X to Y", "to Y", "i want to go to Y", "how do i get to Y", "take me to Y",
 *   "von X nach Y", "X nach Y", "nach Y", "ich will nach Y", "wie komme ich zum Y", "bring mich zur Y".
 */
export function readSimple(text) {
  let t = text.replace(/[?.!]+$/, "").trim().replace(WANT, "");

  // openers like "i want to go", "how do i get", "take me" / "ich will", "wie komme ich", "bring mich"
  t = t
    .replace(/^(i|we)\s+(want|need|have|would like|wanna|must)\s+(to\s+)?(go|get|travel|be|reach|drive|ride)\s+/i, "")
    .replace(/^(please\s+)?(take me|bring me|get me|how (do|can|should) i (get|go|travel)|route|directions)\s+/i, "")
    .replace(/^(ich|wir)\s+(will|wollen|möchte|möchten|muss|müssen|würde|würden|fahre|fahren|gehe|gehen)\s+(gerne?\s+|heute\s+|jetzt\s+)?/i, "")
    .replace(/^(bitte\s+)?(bring|bringt|führ|fahr)\s+(mich|uns)\s+/i, "")
    .replace(/^(wie\s+(komme|kommen|gelange|fahre)\s+(ich|wir)|route|weg)\s+/i, "")
    .replace(/\s+(fahren|gehen|kommen|reisen|gelangen|kommen\s*\?)$/i, "");

  // filler like "… i have to reach on monday" / "…, ich muss um 9 da sein" – only cut it if a "to <place>" part is still left
  const FILLER = /[,;]?\s+(i|we|ich|wir)\s+(have|need|want|must|should|would|muss|müssen|will|möchte|sollte)(?![\p{L}]).*$/iu;
  const withoutFiller = t.replace(FILLER, "");
  if (HAS_TO.test(withoutFiller)) t = withoutFiller;

  // cut trailing time words and questions off a place name
  const tidy = (x) => x && x
    .replace(FILLER, "")
    .replace(/[,;]?\s+(on|at|by|before|tomorrow|today|tonight|which|what|how|when|please|asap|morgen|übermorgen|heute|um|gegen|bitte|welche[rsn]?|wann|wie|jetzt|sofort)(?![\p{L}]).*$/iu, "")
    .replace(/[,;]?\s+\d{1,2}\s*(am|pm|uhr)(?![\p{L}]).*$/iu, "")
    .replace(/\s+(mit|with|using)\s+(dem\s+|the\s+)?(deutschland\s*-?ticket|d-?ticket)$/i, "")
    .trim();

  const base = {
    time: null,
    arriveBy: /arriv|before|by\s+\d|ankunft|ankommen|anzukommen|da\s+sein|spätestens|bis\s+\d/i.test(t),
    prefer: null,
    dticket: DTICKET_WORDS.test(t),
  };
  const m = t.match(new RegExp(
    `^(?:(?:from|von|ab)?\\s*(.+?)\\s+)?(?:${TO_WORDS})\\s+(.+?)(?:\\s+(?:at|tomorrow|today|now|arriv\\w*|by|before|um|morgen|heute|jetzt|bis|ankunft)(?![\\p{L}]).*)?$`, "iu"));
  if (!m) return { ...base, from: null, to: tidy(t) };

  let from = tidy(m[1]?.replace(/^(from|von|ab)\s+/i, "")) || null;
  if (from && /^(here|my location|me|hier|meinem standort|mein standort)$/i.test(from)) from = null;
  return { ...base, from, to: tidy(m[2]) };
}

// "work", "home", "my location" … are labels, not places. If the AI returns one as the destination,
// take the place named with it: "to work my location: Monkey Drive Printing from …" -> "Monkey Drive Printing".
const LABEL = /^(my\s+)?(work|office|job|home|location|my location|arbeit|büro|zuhause|mein standort|meine arbeit)$/i;
function placeAfterLabel(text) {
  const m = text.match(/:\s*(.+?)(?:\s+(?:from|von|ab)\s+.*)?$/i)
    || text.match(/\b(?:work|office|job|arbeit|büro)\b[\s,]+(?:is|ist|at|bei|also|=)\s+(.+?)(?:\s+(?:from|von|ab)\s+.*)?$/i);
  return m ? m[1].replace(/[,.;]+$/, "").trim() : null;
}

/** Safety net: if the AI's answer is missing or misplaces something, repair it from the sentence. */
// "here" / "my current location (in Darmstadt)" = where the phone is
const HERE = /^(here|hier|(my )?(current )?location|(my )?current position|mein( aktueller)? standort|aktueller standort|meine?( aktuelle)? position)(\s+(in|im)\s+[\p{L} .-]+)?$/iu;

export function repairAIAnswer(q, text) {
  q = q && typeof q === "object" ? { ...q } : {};
  q.to = q.to || q.destination || q.dest || null;
  q.from = q.from ?? q.origin ?? null;
  if (typeof q.from === "string" && (/^(null|none)$/i.test(q.from.trim()) || HERE.test(q.from.trim()))) q.from = null;
  // "from my current location in Darmstadt" -> the AI may answer "Darmstadt Hbf", but they mean where the phone is
  const hereIn = text.match(/(?:current location|my location|aktuellen? standort|mein(?:em)? standort)\s+(?:in|im)\s+([\p{L}-]+)/iu);
  if (hereIn && typeof q.from === "string" && q.from.toLowerCase().startsWith(hereIn[1].toLowerCase())) q.from = null;
  if (!q.to && q.from && /^\s*(to|nach|zum|zur|zu)\s/i.test(text)) [q.to, q.from] = [q.from, null]; // put in the wrong field
  if (typeof q.to === "string" && LABEL.test(q.to.trim())) q.to = placeAfterLabel(text) || q.to; // "work" -> the place named
  if (!q.from) { // start said at the end ("to X from Y") but the AI dropped it
    // only for one short sentence – in a long text "from …" is usually something else ("memories from my childhood")
    const m = text.match(/(?:^|\s)(?:to|nach|zum|zur|zu)\s[^.!?;\n]+?\s(?:from|von|ab)\s+([^.!?;\n]+?)[\s.!?]*$/i);
    const start = m && m[1].replace(/\s+/g, " ");
    if (start && start.split(" ").length <= 6 && !HERE.test(start)) q.from = start;
  }
  for (const end of ["from", "to"]) if (typeof q[end] === "string") q[end] = onlySaid(q[end], text);
  const none = "to" in q && q.to === null && !HAS_TO.test(text) && text.trim().split(/\s+/).length > 3; // the AI says there is no trip in it ("hello how are you")
  if (!none && (!q.to || !String(q.to).trim())) {
    const simple = readSimple(text);
    q.to = simple.to;
    q.from ||= simple.from;
  }
  return q;
}

/** AI reading + repair + real dates. */
function withTime(q) {
  q.time = whenFrom(q.day, q.clock) || (q.time && !isNaN(new Date(q.time)) ? q.time : null);
  if (q.time && q.arriveBy && q.early > 0) q.time = new Date(new Date(q.time) - q.early * 60000).toISOString(); // "be there 10 min early"
  return q;
}

async function readWithAI(text, who) {
  const raw = await readTripWithAI(text, who);
  const q = withTime(repairAIAnswer(raw, text));
  delete q.trips;
  // Several trips in one message ("to X … and to Y …"): keep them all, the user picks one.
  const trips = (raw.trips || []).filter((x) => x.to).map((x) => withTime(repairAIAnswer(x, text)));
  if (trips.length > 1) q.trips = trips;
  return q;
}

// Same question on the same day -> same answer, no new AI call.
const cache = new Map();
export async function readWithAICached(text, who) {
  const key = berlinNow().slice(0, 10) + "|" + text.trim().toLowerCase();
  if (cache.has(key)) return { ...cache.get(key) };
  const q = await readWithAI(text, who);
  if (!q.to) return q; // don't remember a broken answer
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(key, q);
  return { ...q };
}

/**
 * Understand a question as cheaply as possible.
 * Returns { ..., usedQuickReader: true } when no AI was used (so the caller can still fall back to the AI).
 * noAI: the AI was needed but gave no answer (on the result, or on the error).
 * @param {object} who  { userKey, report }: the visitor's own AI key, see ai.js
 */
export async function understand(text, lang = "de", who = {}) {
  const ai = hasAI(who.userKey);
  const simple = () => ({ ...readSimple(text), usedQuickReader: ai }); // no AI to ask later: search places less strictly right away
  if (!needsAI(text)) return simple();
  try {
    if (!ai) throw new Error("no key");
    return await readWithAICached(text, who);
  } catch (e) {
    console.error("AI not available:", e.message);
    if (NEEDS_AI.test(text) || (!HAS_TO.test(text) && text.trim().split(/\s+/).length > 3)) throw Object.assign(new UserError(msg(lang, "busy")), { noAI: true }); // a time or a wish would be lost: better say so
    return { ...simple(), noAI: true };
  }
}
