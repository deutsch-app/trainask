// What plain code reads better than the AI is taken out before anyone looks for places: "in 20 min", "ohne ICE",
// "über Koblenz", "from my location". Misspelled days are corrected.

import type { Ignored, Prefer } from "../../shared/contracts.ts";
import { typos } from "./match.ts";
import { inAWhile } from "./when.ts";

const END = "(?=\\s+(?:nach|zu[mr]?|to|from|von|ab|at|by|um|in|bis|gegen|and|und|with|mit|ohne|without|via|über|morgen|heute|jetzt|tomorrow|today|tonight|now|please|bitte)(?!\\p{L})|\\s*[,;.?!]|\\s*$)";
const NO_ICE = /(?<!\p{L})(?:(?:aber\s+|but\s+)?(?:ohne|without|kein(?:e[nr]?)?|no|nicht\s+(?:mit|im)|not\s+(?:by|with|on|via))\s+(?:an?\s+|the\s+|de[nm]\s+|einen\s+|einem\s+)?ices?|(?:nur|only)\s+(?:mit\s+|with\s+|by\s+)?(?:dem\s+)?regional(?:verkehr|züge?n?|bahn(?:en)?)?(?:\s+trains?)?|regional\s+(?:trains?\s+)?only)(?!\p{L})/iu;
const BACK = /(?<!\p{L})(?:(?:hin\s+|there\s+)?(?:und|and)\s+(?:(?:wieder|then)\s+)?(?:zurück|back(?:\s+again)?))(?!\p{L})/iu;
const LAST = /(?<!\p{L})(?:(?:when\s+(?:is|does)|wann\s+(?:ist|fährt|geht|kommt))\s+)?(?:(?:mit\s+|with\s+)?(?:dem\s+|der\s+|die\s+|the\s+))?(?:letzte[nr]?|last)\s+(?:zug|bus|bahn|s-bahn|u-bahn|tram|straßenbahn|train|connection|verbindung)(?!\p{L})/iu;
const VIA = new RegExp(`(?<!\\p{L})(?:via|über)\\s+(?!(?:nacht|mittag|weihnachten|ostern|pfingsten|silvester|neujahr|das|die|den|dem)(?!\\p{L})|\\d)\\p{L}[^,;?!]*?${END}`, "iu");

interface Wishes { time?: string | null; arriveBy?: boolean; prefer?: Prefer | null; ignored?: Ignored[] }
export interface Peeled extends Wishes { trips?: Wishes[] | null }
/**
 * The question without "in 20 min", "ohne ICE", "über Koblenz" …, and put(q) to add them to what was read from the rest.
 * What we can't plan is reported in q.ignored instead of being searched as part of a place name.
 */
export function peel(text: string): { text: string; put: <T extends Peeled>(q: T) => T } {
  const ignored: Ignored[] = [], cut = (re: RegExp, what?: Ignored) => { if (!re.test(rest)) return false; rest = rest.replace(re, " "); if (what) ignored.push(what); return true; };
  let rest = text;
  const later = inAWhile(rest);
  if (later) rest = later.text;
  const slow = cut(NO_ICE);
  cut(BACK, "back");
  cut(LAST, "last");
  // "über" is only a way there if a destination is named too
  if (/\s(nach|zu[mr]?|to)\s|^\s*(nach|zu[mr]?|to)\s/i.test(rest.replace(VIA, " "))) cut(VIA, "via");
  if (rest !== text) rest = rest.replace(/\s+/g, " ").replace(/\s+([,;.?!])/g, "$1").replace(/,(?:\s*,)+/g, ",").replace(/^[\s,;.]+|[\s,;]+$/g, "");
  const put = <T extends Peeled>(q: T): T => {
    for (const x of [q, ...(q.trips || [])]) {
      if (later) { x.time = new Date(Date.now() + later.minutes * 60000).toISOString(); x.arriveBy = false; }
      if (slow) x.prefer = "no_highspeed";
      if (ignored.length) x.ignored = ignored;
    }
    return q;
  };
  return { text: rest, put };
}

// "tomorrowe", "mrogen", "firday": a misspelled day is a day, not a part of a place name. Freital and Eveking are real places.
const DAY_WORDS = ["tomorrow", "today", "morning", "evening", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "heute", "morgen", "übermorgen", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag", "sonntag"];
const fixDays = (text: string) => text.replace(/(?<![\p{L}\d-])\p{L}{5,12}(?![\p{L}\d-])/gu, (w) => {
  const x = w.toLowerCase();
  if (DAY_WORDS.includes(x) || DAY_WORDS.includes(x.replace(/s$/, "")) || /^(freital|eveking)$/.test(x)) return w;
  return DAY_WORDS.find((d) => d[0] === x[0] && typos(x, d) <= (d.length >= 8 ? 2 : 1)) || w;
});
// "from my location to X", "to X from here": that's where you are anyway
const ME = "(?:(?:my\\s+)?(?:current\\s+)?location|(?:mein(?:em)?\\s+)?(?:aktuelle[rnm]?\\s+)?standort|here|hier)";
const ME_FIRST = new RegExp(`^(?:(?:from|von|ab)\\s+)?${ME}[\\s,]+(?=(?:to|nach|zu[mr]?)\\s)`, "iu"), ME_LAST = new RegExp(`(?<=(?:^|\\s)(?:to|nach|zu[mr]?)\\s.+)[\\s,]+(?:from|von|ab)\\s+${ME}[?.!\\s]*$`, "iu");
// "ich bin in X und will nach Y" -> "von X nach Y"
const AT_X = /^(?:i\s+am|i'?m|we\s+are|we're|ich\s+bin|wir\s+sind)\s+(?:(?:now|currently|jetzt|gerade)\s+)?(?:in|at|am|an|im|bei|beim)\s+([^,;:]+?)[\s,]+(?:(?:und|and)\s+)?(?:(?:ich|wir|i|we)\s+)?(?:will|wollen|muss|müssen|möchten?|(?:want|need|have|would\s+like|wanna|must)(?:\s+to)?(?:\s+(?:go|get|travel))?)\s+(?=(?:nach|zu[mr]?|to)\s)/iu;
/** Without "from my location": that's where you are anyway. */
export const noMe = (text: string): string => text.replace(ME_FIRST, "").replace(ME_LAST, "").replace(AT_X, "von $1 ");
/** Ready to be read. */
export const tidyQuestion = (text: string): string => noMe(fixDays(text));
