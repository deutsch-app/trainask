// The quick reader: simple questions in plain code, and which ones are more than that.

import { DTICKET_WORDS } from "../timetable/routing.ts";

// Questions can be German or English.
// Words that mean the question is more than "from X to Y" / "von X nach Y" – those go to the AI.
// (?<!\p{L}) … (?!\p{L}) are word edges that also work with ä, ö, ü, ß.
export const NEEDS_AI = new RegExp("(?<!\\p{L})(" + [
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
export const HAS_TO = new RegExp(`(^|\\s)(${TO_WORDS})\\s+\\S`, "i");

// "i need a pharmacy", "looking for mcfit", "wo ist das Rathaus": what follows is the destination
const WANT = /^(?:(?:i|we)(?:\s+am|'m|\s+are|'re)?\s+(?:need|want|looking for|searching for)|looking for|searching for|where(?:'s|\s+is)|(?:ich|wir)\s+(?:brauchen?|suchen?|will|wollen)|wo\s+ist|suche)\s+(?!to\s|nach\s|zu[mr]?\s)(?:here\s+|hier\s+)?(?:(?:an?|the|some|einen?|die|der|das|den)\s+)?(?=\S+(?:\s+\S+){0,3}$)/i;

// Signs the sentence is more than the quick reader can handle safely:
//   "to X from Y" (start said last), "work: …", "my location", "home", long rambling place names.
const COMPLEX = new RegExp(`[:;]|(^|\\s)(${TO_WORDS})\\s.+\\s(from|von|ab)\\s|\\b(work|office|home|my location|arbeit|büro|zuhause|nach hause|mein standort)\\b`, "i");
const TWO_TRIPS = new RegExp(`(^|\\s)(${TO_WORDS})\\s.+(?:[,;]|\\s(?:und|and|dann|then|danach|anschließend))\\s+(?:dann\\s+|then\\s+|danach\\s+|weiter\\s+|on\\s+)*(?:${TO_WORDS})\\s`, "i");
const looksBroken = (q: Quick) => [q.from, q.to].some((x) => x && (x.split(/\s+/).length > 6 || /^(i|we|ich|wir)\b|\b(want|will|möchte)\b/i.test(x)));

export function needsAI(text: string): boolean {
  return (!HAS_TO.test(text) && !WANT.test(text.trim())) || NEEDS_AI.test(text) || COMPLEX.test(text) || TWO_TRIPS.test(text) || looksBroken(readSimple(text));
}

/**
 * The quick reader: understands simple questions without AI, in English or German:
 *   "from X to Y", "X to Y", "to Y", "i want to go to Y", "how do i get to Y", "take me to Y",
 *   "von X nach Y", "X nach Y", "nach Y", "ich will nach Y", "wie komme ich zum Y", "bring mich zur Y".
 */
// "jetzt nach Mainz", "next train to Mainz", "hey can you bring me to Mainz": nothing here is a start, though Zug and Train are towns
export const NO_START = new RegExp(`^(?:(?:${[
  "hey|hi|hello|hallo|ok|okay|bitte|please|jetzt|now|sofort|schnell|can|could|you|kannst|könntest|du|i|we|me|us|ich|wir|mich|uns|bring|take|get|need|want",
  "a|an|the|der|die|das|den|dem|ein|eine|einen|next|nächste[rnms]?|naechste[rnms]?|best|beste[rnms]?|direct|direkte[rnms]?|return|trip|fahrt|reise|ticket",
  "wann|wo|wie|when|where|which|what|welche[rsnm]?|gibt|gibts|es|there|is|are|does|do|goes|go|leaves?|leaving|runs?|departs?|fährt|fahren|geht|gehen|kommt|kommen|zurück|back|mir|mal|noch|nochmal|show|zeig|zeige|find|finde|such|suche",
  "zug|züge|bus|busse|(?:[su]-?\\s?)?bahn|tram|straßenbahn|strassenbahn|trains?|connections?|verbindung(?:en)?|route|weg|way",
].join("|")})(?:[\\s,!.]+|$))+$`, "iu");

export interface Quick { from: string | null; to: string; time: null; arriveBy: boolean; prefer: null; dticket: boolean }
export function readSimple(text: string): Quick {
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
  const tidy = (x: string) => x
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

  let from = tidy((m[1] ?? "").replace(/^(from|von|ab)\s+/i, "")) || null;
  if (from && !/^(from|von|ab)\s/i.test(t) && NO_START.test(from)) from = null;
  if (from && /^(here|my location|me|hier|meinem standort|mein standort)$/i.test(from)) from = null;
  return { ...base, from, to: tidy(m[2]) };
}

/** Only a label, nothing to look up on the map: the page knows the address, we don't. */
export const isLabel = (name: string | null | undefined): boolean => /^((my|to|at|nach|zu[mr]?|im|ins?|von|the|der|die|das|dem|meine[mr]?)\s+)*(home|haus|hause|zuhause|daheim|work|job|office|arbeit|arbeitsplatz|büro)$/iu.test((name || "").trim()) && !/^((the|das|im|zum|der|die|dem|ins?)\s+)?haus$/i.test((name || "").trim());
