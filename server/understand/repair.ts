// The AI's answer, checked against what was typed, and its day and clock words as a real moment.

import type { Prefer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import type { AiTrip } from "./ai.ts";
import { whenFrom } from "./dates.ts";
import { onlySaid } from "./match.ts";
import { HAS_TO, readSimple } from "./quick.ts";
import { readWhen } from "./when.ts";

/** The AI's answer in the shape we count on. day, clock: words as it wrote them. */
export interface Repaired {
  from: string | null; to: string | null; day: string | null; clock: string | null; time: string | null;
  arriveBy: boolean; lateOk: number | null; early: number | null; prefer: Prefer | null; dticket: boolean;
}
const word = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const yes = (x: unknown): boolean => /^(true|yes|ja|1)$/i.test(String(x));
/** "08:30", "ca. 18:00-19:00", "9", 9, "9 p.m." -> "HH:MM"; a time that doesn't exist is none. */
function time(x: unknown): string | null {
  const said = typeof x === "number" ? String(x) : word(x) ?? "";
  const m = said.match(/(?<!\d)(\d{1,2})[:.](\d{2})(?!\d)(?:\s*([ap])\.?m\b)?/i) ?? said.match(/^\s*(?:(?:ca\.?|um|at|about)\s*)?(\d{1,2})(?!\d)()(?:\s*([ap])\.?m\b)?/i);
  if (!m) return null;
  const half = m[3]?.toLowerCase(), h = half ? Number(m[1]) % 12 + (half === "p" ? 12 : 0) : Number(m[1]), min = Number(m[2] || 0);
  return (h < 24 && min < 60) || (h === 24 && !min) ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : null; // 24:00 is the midnight after
}
const minutes = (x: unknown): number | null => { const n = typeof x === "string" ? Number.parseInt(x, 10) : x; return typeof n === "number" && Number.isFinite(n) ? Math.min(Math.max(n, 0), 600) : null; };

// "work", "home", "my location" … are labels, not places. If the AI returns one as the destination,
// take the place named with it: "to work my location: Monkey Drive Printing from …" -> "Monkey Drive Printing".
const LABEL = /^(my\s+)?(work|office|job|home|location|my location|arbeit|büro|zuhause|mein standort|meine arbeit)$/i;
function placeAfterLabel(text: string): string | null {
  const m = text.match(/:\s*(.+?)(?:\s+(?:from|von|ab)\s+.*)?$/i)
    || text.match(/\b(?:work|office|job|arbeit|büro)\b[\s,]+(?:is|ist|at|bei|also|=)\s+(.+?)(?:\s+(?:from|von|ab)\s+.*)?$/i);
  return m ? m[1].replace(/[,.;]+$/, "").trim() : null;
}

// "here" / "my current location (in Darmstadt)" = where the phone is
export const HERE = /^(here|hier|(my )?(current )?location|(my )?current position|mein( aktueller)? standort|aktueller standort|meine?( aktuelle)? position)(\s+(in|im)\s+[\p{L} .-]+)?$/iu;


/** If the AI's answer is missing or misplaces something, repair it from the sentence. */
export function repairAIAnswer(said: AiTrip, text: string): Repaired {
  const wish = check.prefer(said.prefer), day = word(said.day), clock = time(said.clock);
  const q: Repaired = {
    from: word(said.from ?? said.origin), to: word(said.to || said.destination || said.dest), day, clock, time: word(said.time),
    arriveBy: yes(said.arriveBy), lateOk: minutes(said.lateOk), early: minutes(said.early), prefer: wish, dticket: yes(said.dticket),
  };
  if (q.from && (/^(null|none)$/i.test(q.from.trim()) || HERE.test(q.from.trim()))) q.from = null;
  // "from my current location in Darmstadt" -> the AI may answer "Darmstadt Hbf", but they mean where the phone is
  const hereIn = text.match(/(?:current location|my location|aktuellen? standort|mein(?:em)? standort)\s+(?:in|im)\s+([\p{L}-]+)/iu);
  if (hereIn && q.from && q.from.toLowerCase().startsWith(hereIn[1].toLowerCase())) q.from = null;
  if (!q.to && q.from && /^\s*(to|nach|zum|zur|zu)\s/i.test(text)) [q.to, q.from] = [q.from, null]; // put in the wrong field
  const plain = (x: string) => x.toLowerCase().replace(/[^\p{L}\d]/gu, ""), all = q.to && plain(q.to) === plain(text) ? readWhen(text) : null;
  if (all) Object.assign(q, { to: all.text || null, time: all.time, arriveBy: all.arriveBy }); // the AI gave the whole question back as a place
  if (q.to && HERE.test(q.to.replace(/[\s,;.?!]+$/, "").trim())) q.to = null; // you are there already
  if (q.to && LABEL.test(q.to.trim())) q.to = placeAfterLabel(text) || q.to; // "work" -> the place named
  if (!q.from) { // start said at the end ("to X from Y") but the AI dropped it
    // only for one short sentence – in a long text "from …" is usually something else ("memories from my childhood")
    const m = text.match(/(?:^|\s)(?:to|nach|zum|zur|zu)\s[^.!?;\n]+?\s(?:from|von|ab)\s+([^.!?;\n]+?)[\s.!?]*$/i);
    const start = m && m[1].replace(/\s+/g, " ");
    if (start && start.split(" ").length <= 6 && !HERE.test(start)) q.from = start;
  }
  if (q.from) q.from = onlySaid(q.from, text);
  if (q.to) q.to = onlySaid(q.to, text);
  const bare = (x: string) => x.toLowerCase().replace(/[\s,]+(hbf|hauptbahnhof)$/, "").trim();
  if (q.from && q.to && bare(q.from) === bare(q.to)) q.from = null; // "be in Ulm at 9": nobody goes from Ulm to Ulm
  const none = !HAS_TO.test(text) && (all || q.from || q.day || q.clock || text.trim().split(/\s+/).length > 3); // no destination, or no trip at all ("hello how are you"): the page asks
  if (!none && !q.to?.trim()) {
    const simple = readSimple(text);
    const only = readWhen(simple.to)?.text;
    q.to = only === "" || /^(?:go|travel|leave|fahren|reisen)$/i.test(simple.to) ? null : simple.to || null; // "i want to go tomorrow"
    q.from ||= simple.from;
  }
  return q;
}

/** Day and clock words -> the real moment, as of now. Never keep the result: "between 8 and 9" asked again at 14:00 means tomorrow. */
export function withTime(q: Repaired, text: string): Repaired {
  if (q.clock && ((q.early ?? 0) > 0 || (q.lateOk ?? 0) > 0 || /(?:^|\s)(?:be|arrive)\s+(?:in|at|there)\s|(?<!\p{L})(?:da\s+sein|ankommen)(?!\p{L})/iu.test(text))) q.arriveBy = true; // only an arrival can be early or late
  if (q.day === "today" && Date.parse(whenFrom("today", q.clock) ?? new Date().toISOString()) < Date.now() - 30 * 60000 && !/today|tonight|heute|this\s/i.test(text)) q.day = null; // the AI added "today": 8:00 said at noon is tomorrow's
  q.time = whenFrom(q.day, q.clock) || (q.time && !Number.isNaN(Date.parse(q.time)) ? q.time : null);
  if (q.time && q.arriveBy && q.early && q.early > 0) q.time = new Date(Date.parse(q.time) - q.early * 60000).toISOString(); // "be there 10 min early"
  return q;
}
