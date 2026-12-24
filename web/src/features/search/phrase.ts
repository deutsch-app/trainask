// Reading and changing the question while it is typed: which part names a station, and putting a chosen one in. Pure.

import type { Picks, Place } from "../../../../shared/contracts.ts";
import { t } from "../../core/i18n/index.ts";

export const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const EDGE = "(?<![\\p{L}\\d])", END = "(?![\\p{L}\\d])";
const WAY = new RegExp(`${EDGE}(nach|zum|zur|zu|to|von|ab|from)\\s+`, "giu");
const TO = `${EDGE}(?:nach|zum|zur|zu|to)\\s+(?=\\S)`;
// a time, a wish or a detour: no station name goes on like this
const NO_NAME = new RegExp(`\\d{1,2}[:.]\\d{2}|\\d\\s*(uhr|am|pm|h|min\\p{L}*|std|stunden?|hours?)${END}|${EDGE}(um|at|bis|by|gegen|in|before|vor)\\s+(etwa\\s+|about\\s+)?(\\d|einer|half|an?\\s)|${EDGE}(heute|morgen|übermorgen|today|tomorrow|tonight|jetzt|now|(mon|diens|donners|frei|sams|sonn)tags?|mittwochs?|(mon|tues|wednes|thurs|fri|satur|sun)day|d-?ticket|deutschlandticket|direkte?r?|direct|ohne|without|via|über|und|and|hause|home|zuhause|arbeit|work|büro|office)${END}`, "iu");
const OPENER = /^(ich|wir|i|i'm|we|how|wie|wo|wann|when|where|what|was|welche[rs]?|take|bring|get|show|zeig|please|bitte|letzte[rn]?|last|next|nächste[rn]?|der|die|das|the)\s/i;

export type Role = "from" | "to";
export interface Part { before: string; word: string; part: string; role: Role }

/**
 * "von Darmstadt nach mai" -> { before: "von Darmstadt nach ", word: "nach", part: "mai", role: "to" }: the part you are typing
 * right now, and whether it is the start or the destination. null: no station name, so no suggestions.
 */
export function partOf(text: string): Part | null {
  if (/\n/.test(text)) return null;
  const last = [...text.matchAll(WAY)].at(-1), at = last ? last.index + last[0].length : text.length - text.trimStart().length;
  const part = text.slice(at).trim(), word = last?.[1] ?? "";
  if (part.length < 2 || part.length > 40 || NO_NAME.test(part) || (!last && OPENER.test(part)) || /(^|\s)(nach|zu[mr]?|to|von|ab|from)$/i.test(part)) return null;
  return { before: text.slice(0, at), word, part, role: /^(von|ab|from)$/i.test(word) ? "from" : "to" };
}

/** The question with the chosen station in it. ready: it says where to go, so it can be asked. */
export function putStop(text: string, name: string): { text: string; role: Role; ready: boolean } | null {
  const p = partOf(text);
  if (!p) return null;
  if (p.role === "to") return { text: p.word ? p.before + name : t("q.to", { to: name }), role: "to", ready: true };
  const english = /^from$/i.test(p.word), swap = p.before.match(/^\s*(?:nach|zu[mr]?|to)\s+(.+?)[,\s]+(?:von|ab|from)\s+$/i); // "nach Mainz von dar": the usual order needs no AI
  if (swap) return { text: english ? `from ${name} to ${swap[1]}` : `von ${name} nach ${swap[1]}`, role: "from", ready: true };
  const rest = p.before.slice(0, p.before.toLowerCase().lastIndexOf(p.word.toLowerCase())).trim();
  if (new RegExp(TO, "iu").test(rest) || (rest && !OPENER.test(`${rest} `))) return { text: p.before + name, role: "from", ready: true };
  return { text: `${p.before}${name} ${english ? "to" : "nach"} `, role: "from", ready: false };
}

/** The stations tapped in the box. null: tapped, but a big one without coordinates: found by its name. */
export interface Tapped { fromPick?: Place | null; toPick?: Place | null }

/** Stations tapped earlier count only while the question still names exactly them, as the start or as the destination. */
export function validPicks({ fromPick, toPick }: Tapped, text: string): Picks {
  const said = (pick: Place, words: string) => new RegExp(`${EDGE}(?:${words})\\s+${escaped(pick.name)}${END}`, "iu").test(text);
  const one = (text.match(new RegExp(TO, "giu")) ?? []).length === 1; // two destinations: which one was tapped?
  return { ...(fromPick && said(fromPick, "von|ab|from") && { fromPick }), ...(toPick && one && said(toPick, "nach|zum|zur|zu|to") && { toPick }) };
}

/** What is typed now, if it can be a station: not what follows one you tapped ("… Darmstadt Hbf tomor"). */
export function typedStop(text: string, tapped: Tapped): string | null {
  const part = partOf(text)?.part ?? null;
  return part && [tapped.fromPick, tapped.toPick].some((p) => p && part.startsWith(p.name)) ? null : part;
}
