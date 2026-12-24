// Turning a sentence into a trip request: { from, to, time, arriveBy, prefer, dticket, lateOk, early }.
//
// To save AI tokens we try, in order:
//   1. the quick reader (plain code, free) for simple questions like "from X to Y"
//   2. the AI, only when the question has times/wishes, or the quick reader's places look wrong
//   3. a cache, so the same question never goes to the AI twice in a day

import { readTripWithAI, hasAI } from "./ai.js";
import { berlinNow, whenFrom, inAWhile, readWhen } from "./dates.js";
import { DTICKET_WORDS } from "./routing.js";
import { msg, UserError } from "./i18n.js";
import { onlySaid, typos } from "./places.js";
import { readPlaces, readAround, isBare, leftOut, placesIn } from "./spots.js";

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
  "between", "zwischen", "noon", "halb", "half\\s+past", "viertel\\s+(?:vor|nach)", "quarter\\s+(?:to|past)",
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
const TWO_TRIPS = new RegExp(`(^|\\s)(${TO_WORDS})\\s.+(?:[,;]|\\s(?:und|and|dann|then|danach|anschließend))\\s+(?:dann\\s+|then\\s+|danach\\s+|weiter\\s+|on\\s+)*(?:${TO_WORDS})\\s`, "i");
const looksBroken = (q) => [q.from, q.to].some((x) => x && (x.split(/\s+/).length > 6 || /^(i|we|ich|wir)\b|\b(want|will|möchte)\b/i.test(x)));

export function needsAI(text) {
  return (!HAS_TO.test(text) && !WANT.test(text.trim())) || NEEDS_AI.test(text) || COMPLEX.test(text) || TWO_TRIPS.test(text) || looksBroken(readSimple(text));
}

/**
 * The quick reader: understands simple questions without AI, in English or German:
 *   "from X to Y", "X to Y", "to Y", "i want to go to Y", "how do i get to Y", "take me to Y",
 *   "von X nach Y", "X nach Y", "nach Y", "ich will nach Y", "wie komme ich zum Y", "bring mich zur Y".
 */
// "jetzt nach Mainz", "next train to Mainz", "hey can you bring me to Mainz": nothing here is a start, though Zug and Train are towns
const NO_START = new RegExp(`^(?:(?:${[
  "hey|hi|hello|hallo|ok|okay|bitte|please|jetzt|now|sofort|schnell|can|could|you|kannst|könntest|du|i|we|me|us|ich|wir|mich|uns|bring|take|get|need|want",
  "a|an|the|der|die|das|den|dem|ein|eine|einen|next|nächste[rnms]?|naechste[rnms]?|best|beste[rnms]?|direct|direkte[rnms]?|return|trip|fahrt|reise|ticket",
  "wann|wo|wie|when|where|which|what|welche[rsnm]?|gibt|gibts|es|there|is|are|does|do|goes|go|leaves?|leaving|runs?|departs?|fährt|fahren|geht|gehen|kommt|kommen|zurück|back|mir|mal|noch|nochmal|show|zeig|zeige|find|finde|such|suche",
  "zug|züge|bus|busse|(?:[su]-?\\s?)?bahn|tram|straßenbahn|strassenbahn|trains?|connections?|verbindung(?:en)?|route|weg|way",
].join("|")})(?:[\\s,!.]+|$))+$`, "iu");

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
  if (from && !/^(from|von|ab)\s/i.test(t) && NO_START.test(from)) from = null;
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

/** Only a label, nothing to look up on the map: the page knows the address, we don't. */
export const isLabel = (name) => /^((my|to|at|nach|zu[mr]?|im|ins?|von|the|der|die|das|dem|meine[mr]?)\s+)*(home|haus|hause|zuhause|daheim|work|job|office|arbeit|arbeitsplatz|büro)$/iu.test(String(name || "").trim()) && !/^((the|das|im|zum|der|die|dem|ins?)\s+)?haus$/i.test(String(name).trim());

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
  const plain = (x) => String(x).toLowerCase().replace(/[^\p{L}\d]/gu, ""), all = q.to && plain(q.to) === plain(text) && readWhen(text);
  if (all) Object.assign(q, { to: all.text || null, time: all.time, arriveBy: all.arriveBy }); // the AI gave the whole question back as a place
  if (typeof q.to === "string" && HERE.test(q.to.replace(/[\s,;.?!]+$/, "").trim())) q.to = null; // you are there already
  if (typeof q.to === "string" && LABEL.test(q.to.trim())) q.to = placeAfterLabel(text) || q.to; // "work" -> the place named
  if (!q.from) { // start said at the end ("to X from Y") but the AI dropped it
    // only for one short sentence – in a long text "from …" is usually something else ("memories from my childhood")
    const m = text.match(/(?:^|\s)(?:to|nach|zum|zur|zu)\s[^.!?;\n]+?\s(?:from|von|ab)\s+([^.!?;\n]+?)[\s.!?]*$/i);
    const start = m && m[1].replace(/\s+/g, " ");
    if (start && start.split(" ").length <= 6 && !HERE.test(start)) q.from = start;
  }
  for (const end of ["from", "to"]) if (typeof q[end] === "string") q[end] = onlySaid(q[end], text);
  const bare = (x) => String(x).toLowerCase().replace(/[\s,]+(hbf|hauptbahnhof)$/, "").trim();
  if (q.from && q.to && bare(q.from) === bare(q.to)) q.from = null; // "be in Ulm at 9": nobody goes from Ulm to Ulm
  const none = !HAS_TO.test(text) && (all || q.from || q.day || q.clock || text.trim().split(/\s+/).length > 3); // no destination, or no trip at all ("hello how are you"): the page asks
  if (!none && (!q.to || !String(q.to).trim())) {
    const simple = readSimple(text);
    const only = simple.to && readWhen(simple.to)?.text;
    q.to = only === "" || /^(?:go|travel|leave|fahren|reisen)$/i.test(simple.to || "") ? null : simple.to; // "i want to go tomorrow"
    q.from ||= simple.from;
  }
  return q;
}

/** AI reading + repair + real dates. */
function withTime(q, text) {
  if (q.clock && (q.early > 0 || q.lateOk > 0 || /(?:^|\s)(?:be|arrive)\s+(?:in|at|there)\s|(?<!\p{L})(?:da\s+sein|ankommen)(?!\p{L})/iu.test(text))) q.arriveBy = true; // only an arrival can be early or late
  if (q.day === "today" && new Date(whenFrom("today", q.clock) || Date.now()) < Date.now() - 30 * 60000 && !/today|tonight|heute|this\s/i.test(text)) q.day = null; // the AI added "today": 8:00 said at noon is tomorrow's
  q.time = whenFrom(q.day, q.clock) || (q.time && !isNaN(new Date(q.time)) ? q.time : null);
  if (q.time && q.arriveBy && q.early > 0) q.time = new Date(new Date(q.time) - q.early * 60000).toISOString(); // "be there 10 min early"
  return q;
}

async function readWithAI(text, who) {
  const raw = await readTripWithAI(text, who);
  const q = withTime(repairAIAnswer(raw, text), text);
  delete q.trips;
  // Several trips in one message ("to X … and to Y …"): keep them all, the user picks one.
  const trips = (raw.trips || []).filter((x) => x.to).map((x) => withTime(repairAIAnswer(x, text), text));
  if (trips.length > 1) q.trips = trips;
  return q;
}

// ---- things plain code reads better than the AI, taken out before anyone looks for places ----
const END = "(?=\\s+(?:nach|zu[mr]?|to|from|von|ab|at|by|um|in|bis|gegen|and|und|with|mit|ohne|without|via|über|morgen|heute|jetzt|tomorrow|today|tonight|now|please|bitte)(?!\\p{L})|\\s*[,;.?!]|\\s*$)";
const NO_ICE = /(?<!\p{L})(?:(?:aber\s+|but\s+)?(?:ohne|without|kein(?:e[nr]?)?|no|nicht\s+(?:mit|im)|not\s+(?:by|with|on|via))\s+(?:an?\s+|the\s+|de[nm]\s+|einen\s+|einem\s+)?ices?|(?:nur|only)\s+(?:mit\s+|with\s+|by\s+)?(?:dem\s+)?regional(?:verkehr|züge?n?|bahn(?:en)?)?(?:\s+trains?)?|regional\s+(?:trains?\s+)?only)(?!\p{L})/iu;
const BACK = /(?<!\p{L})(?:(?:hin\s+|there\s+)?(?:und|and)\s+(?:(?:wieder|then)\s+)?(?:zurück|back(?:\s+again)?))(?!\p{L})/iu;
const LAST = /(?<!\p{L})(?:(?:when\s+(?:is|does)|wann\s+(?:ist|fährt|geht|kommt))\s+)?(?:(?:mit\s+|with\s+)?(?:dem\s+|der\s+|die\s+|the\s+))?(?:letzte[nr]?|last)\s+(?:zug|bus|bahn|s-bahn|u-bahn|tram|straßenbahn|train|connection|verbindung)(?!\p{L})/iu;
// "tomorrowe", "mrogen", "firday": a misspelled day is a day, not a part of a place name. Freital and Eveking are real places.
const DAY_WORDS = ["tomorrow", "today", "morning", "evening", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "heute", "morgen", "übermorgen", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag", "sonntag"];
const fixDays = (text) => text.replace(/(?<![\p{L}\d-])\p{L}{5,12}(?![\p{L}\d-])/gu, (w) => {
  const x = w.toLowerCase();
  if (DAY_WORDS.includes(x) || DAY_WORDS.includes(x.replace(/s$/, "")) || /^(freital|eveking)$/.test(x)) return w;
  return DAY_WORDS.find((d) => d[0] === x[0] && typos(x, d) <= (d.length >= 8 ? 2 : 1)) || w;
});
// "from my location to X", "to X from here": that's where you are anyway
const ME = "(?:(?:my\\s+)?(?:current\\s+)?location|(?:mein(?:em)?\\s+)?(?:aktuelle[rnm]?\\s+)?standort|here|hier)";
const ME_FIRST = new RegExp(`^(?:(?:from|von|ab)\\s+)?${ME}[\\s,]+(?=(?:to|nach|zu[mr]?)\\s)`, "iu"), ME_LAST = new RegExp(`(?<=(?:^|\\s)(?:to|nach|zu[mr]?)\\s.+)[\\s,]+(?:from|von|ab)\\s+${ME}[?.!\\s]*$`, "iu");
// "ich bin in X und will nach Y" -> "von X nach Y"
const AT_X = /^(?:i\s+am|i'?m|we\s+are|we're|ich\s+bin|wir\s+sind)\s+(?:(?:now|currently|jetzt|gerade)\s+)?(?:in|at|am|an|im|bei|beim)\s+([^,;:]+?)[\s,]+(?:(?:und|and)\s+)?(?:(?:ich|wir|i|we)\s+)?(?:will|wollen|muss|müssen|möchten?|(?:want|need|have|would\s+like|wanna|must)(?:\s+to)?(?:\s+(?:go|get|travel))?)\s+(?=(?:nach|zu[mr]?|to)\s)/iu;
const noMe = (text) => text.replace(ME_FIRST, "").replace(ME_LAST, "").replace(AT_X, "von $1 ");
// "from Mainz", "ich bin in Mainz": only the start. "i want to travel": not even that. The page asks where to.
const START = /^(?:(?:start(?:ing)?\s+)?(?:from|von|ab)|start(?:ing)?(?:\s+(?:in|at))?|(?:i\s+am|i'?m|we\s+are|we're|ich\s+bin|wir\s+sind)\s+(?:(?:now|currently|jetzt|gerade)\s+)?(?:in|at|am|an|im|bei|beim))\s+(.+)$/iu;
const GO = /(?<!\p{L})(?:go|travel|leave|fahren|losfahren|reisen|trip|reise|fahrt)(?!\p{L})/iu;
const NO_PLACE = /(?<!\p{L})(?:to|go|travel|leave|have|would|like|wanna|must|somewhere|irgendwo(?:hin)?|will|möchte|muss|müssen|wollen|losfahren|reisen|los|weg|a|with|mit)(?!\p{L})/giu;
/** { from, to: null } if the question names no destination, else null. */
async function noEnd(text, here) {
  const t = text.replace(/[\s,;.?!]+$/, "");
  if (!t || HERE.test(t) || HERE.test(t.match(START)?.[1] || "") || (GO.test(t) && NO_START.test(t.replace(NO_PLACE, " ").trim() || "go"))) return { from: null, to: null };
  const m = !NEEDS_AI.test(t) && t.match(START), q = m && !HAS_TO.test(m[1]) && (await readAround(m[1], here));
  return q && !q.two && !q.from && q.to ? { from: q.to, to: null } : null;
}
const VIA = new RegExp(`(?<!\\p{L})(?:via|über)\\s+(?!(?:nacht|mittag|weihnachten|ostern|pfingsten|silvester|neujahr|das|die|den|dem)(?!\\p{L})|\\d)\\p{L}[^,;?!]*?${END}`, "iu");

/**
 * The question without "in 20 min", "ohne ICE", "über Koblenz" …, and put(q) to add them to what was read from the rest.
 * What we can't plan is reported in q.ignored instead of being searched as part of a place name.
 */
export function peel(text) {
  const ignored = [], cut = (re, what) => { if (!re.test(rest)) return false; rest = rest.replace(re, " "); if (what) ignored.push(what); return true; };
  let rest = text;
  const later = inAWhile(rest);
  if (later) rest = later.text;
  const slow = cut(NO_ICE);
  cut(BACK, "back");
  cut(LAST, "last");
  // "über" is only a way there if a destination is named too
  if (/\s(nach|zu[mr]?|to)\s|^\s*(nach|zu[mr]?|to)\s/i.test(rest.replace(VIA, " "))) cut(VIA, "via");
  if (rest !== text) rest = rest.replace(/\s+/g, " ").replace(/\s+([,;.?!])/g, "$1").replace(/,(?:\s*,)+/g, ",").replace(/^[\s,;.]+|[\s,;]+$/g, "");
  const put = (q) => {
    for (const x of [q, ...(q.trips || [])]) {
      if (later) Object.assign(x, { time: new Date(Date.now() + later.minutes * 60000).toISOString(), arriveBy: false });
      if (slow) x.prefer = "no_highspeed";
      if (ignored.length) x.ignored = ignored;
    }
    return q;
  };
  return { text: rest, put };
}

// Same question on the same day -> same answer, no new AI call.
const cache = new Map();
const copy = (q) => ({ ...q, ...(q.trips ? { trips: q.trips.map((x) => ({ ...x })) } : {}) }); // "in 20 min" is added to the copy, never kept
export const readAgain = async (text, who) => { const p = peel(noMe(fixDays(text))); return p.put(await readWithAICached(p.text, who)); };
async function readWithAICached(text, who) {
  const key = berlinNow().slice(0, 10) + "|" + text.trim().toLowerCase();
  if (cache.has(key)) return copy(cache.get(key));
  const q = await readWithAI(text, who);
  if (!q.to && !q.from && !q.time) return q; // don't remember a broken answer
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(key, q);
  return copy(q);
}

/**
 * Understand a question as cheaply as possible.
 * Returns { ..., usedQuickReader: true } when no AI was used (so the caller can still fall back to the AI).
 * noAI: the AI was needed but gave no answer (on the result, or on the error).
 * @param {object} who  { userKey, report, here }: the visitor's own AI key, see ai.js; here: { lat, lon }
 */
export async function understand(text, lang = "de", who = {}) {
  text = noMe(fixDays(text));
  const p = peel(text), plain = await readFree(p.text, lang, who);
  return p.put(plain || await read(p.text, lang, who));
}
// wishes said in the usual words
const WISHES = [
  [/(?<!\p{L})(?:(?:mit|with|using)\s+(?:dem\s+|the\s+|my\s+|meinem\s+)?)?(?:deutschland\s*-?\s*ticket|d-?ticket)(?!\p{L})/iu, { dticket: true }],
  [/(?<!\p{L})(?:(?:mit\s+)?(?:möglichst\s+|so\s+)?wenig(?:en|e|er)?\s+(?:wie\s+möglich\s+)?(?:umsteigen|umstiegen?)|(?:with\s+)?(?:the\s+|as\s+)?few(?:est|er)?\s+(?:changes|transfers)(?:\s+as\s+possible)?)(?!\p{L})/iu, { prefer: "fewest_changes" }],
  [/(?<!\p{L})(?:möglichst\s+schnell|so\s+schnell\s+wie\s+möglich|am\s+schnellsten|as\s+fast\s+as\s+possible|(?:the\s+)?fastest(?:\s+way)?)(?!\p{L})/iu, { prefer: "fastest" }],
];
// "ich muss in Mainz sein", "i have to be in Frankfurt", "must reach ulm": with an hour that's when you arrive
const BE_THERE = [/^(?:(?:ich|wir)\s+)?(?:(?:muss|müssen|will|wollen|möchten?|sollte?n?)\s+)?(?:in|im|am|an|bei|beim)\s+(.+?)\s+(?:da\s+)?(?:sein|ankommen)$/iu, /^(?:(?:i|we)\s+)?(?:(?:must|should|(?:have|need|want|got)\s+to|gotta|wanna)\s+)?(?:(?:be|arrive)\s+(?:in|at)|reach)\s+(.+)$/iu];
/** A question with a time or a wish in the usual words and places we know: read without the AI. null: that isn't enough. */
async function readFree(text, lang, who) {
  let rest = text;
  const more = {};
  for (const [re, wish] of WISHES) if (re.test(rest)) { rest = rest.replace(re, " ").replace(/\s+/g, " ").replace(/\s+,/g, ",").replace(/^[\s,;.]+|[\s,;]+$/g, ""); Object.assign(more, wish); }
  const when = readWhen(rest);
  if (when) { rest = when.text; Object.assign(more, { time: when.time, arriveBy: when.arriveBy }); }
  const there = when?.clock && when.time && BE_THERE.map((re) => rest.match(re)).find(Boolean);
  if (there && !readPlaces(there[1]) && !(await readAround(there[1], who.here))) return null; // "… in Ulm for a meeting"
  if (there) { rest = `nach ${there[1]}`; more.arriveBy = true; }
  if (rest === text) return null;
  rest = noMe(rest);
  const q = await read(rest, lang, who, true);
  if (q) for (const x of [q, ...(q.trips || [])]) Object.assign(x, more);
  return q;
}
/** A word the AI left out is named on the page. Was it the place we know ("xyzzy" kept, "darmstadt" gone)? Then the whole question is looked up. */
function honest(q, text) {
  const lost = q.to && !q.trips ? leftOut(text, [q.from, q.to]) : null;
  return !lost ? q : placesIn(lost).length ? { ...q, from: null, to: text } : { ...q, leftOut: lost };
}
/** Two places and nothing says which one is the start: you choose. Without a location the last two are left out. */
const either = (trip, { from, to }) => ({ two: true, trips: [trip(from, to), trip(to, from), trip(null, from), trip(null, to)] });
/** free: only what needs no AI, else null. */
async function read(text, lang, who, free = false) {
  const ai = hasAI(who.userKey);
  const simple = () => ({ ...readSimple(text), usedQuickReader: ai }); // no AI to ask later: search places less strictly right away
  const start = await noEnd(text, who.here);
  if (start) return { ...readSimple(""), dticket: DTICKET_WORDS.test(text), ...start };
  if (!text || (!/[:;,]/.test(text) && !NEEDS_AI.test(text) && isLabel(readSimple(text).to))) return { ...readSimple(text), to: null }; // "take me home": the AI doesn't know where that is either
  if (!NEEDS_AI.test(text) && !/[:;\n]/.test(text) && text.length < 90) { // only places, maybe misspelled, maybe without "nach": the AI often sees no trip in that
    const plainly = readPlaces(text), known = !needsAI(text) && isLabel(readSimple(text).from);
    const q = known || (plainly && !plainly.wrong) ? plainly : await readAround(text, who.here); // clean names need no look at the map
    const one = (from, to) => ({ ...readSimple(""), dticket: false, from, to, usedQuickReader: ai });
    if (q?.two) return { ...one(q.from, q.to), pair: q.pair, ...either(one, q) };
    if (q && (q.plain || q.wrong)) return one(q.from, q.from || q.wrong || needsAI(text) ? q.to : readSimple(text).to);
  }
  if (!needsAI(text)) return simple();
  if (free) return null;
  try {
    if (!ai) throw new Error("no key");
    const q = await readWithAICached(text, who);
    // "engale darmstadt hbf": the AI takes a guess at which one is the start
    return q.from && q.to && !q.trips && !NEEDS_AI.test(text) && isBare(text) ? { ...q, ...either((from, to) => ({ ...q, from, to }), q) } : honest(q, text);
  } catch (e) {
    console.error("AI not available:", e.message);
    if (NEEDS_AI.test(text) || (!HAS_TO.test(text) && text.trim().split(/\s+/).length > 3)) throw Object.assign(new UserError(msg(lang, "busy")), { noAI: true }); // a time or a wish would be lost: better say so
    return { ...simple(), noAI: true };
  }
}
