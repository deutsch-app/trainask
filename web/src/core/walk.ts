// Walks between rides: a title, and the planner's directions made short.

import type { Leg, Step } from "../../../shared/contracts.ts";
import { t } from "./i18n/index.ts";
import { isWalk, kindName, levelText } from "./transport.ts";

const WAYS = { STAIRS: "walk.stairs", ELEVATOR: "walk.lift", ESCALATOR: "walk.escalator" } as const;
const wayOf = (dir: string) => (Object.hasOwn(WAYS, dir) ? WAYS[dir as keyof typeof WAYS] : null);
/** "stairs", "lift" … on this walk, each once. Only what the planner knows: nothing here doesn't mean "no stairs". */
export const waysOn = (walk: { steps?: Step[] }): string[] => [...new Set((walk.steps ?? []).map((s) => wayOf(s.dir)).filter((x) => x !== null))].map((key) => t(key));

const floorsOf = (s: Step) => (s.fromLevel != null && s.toLevel != null ? s.toLevel - s.fromLevel : 0);
/**
 * It sends a piece for every few metres of path (38 of them for 395 m). Pieces of the same street become one, and unnamed ones
 * join what comes before. Inside a station only stairs, lifts and floors help you.
 */
export function tidySteps(raw: Step[] = []): Step[] {
  const steps = raw.map((s) => (/\p{L}{3}/u.test(s.street) ? s : { ...s, street: "" })); // "HF 016" or "5a" is a mark in the map data, nobody knows it as a name
  const inside = !steps.some((s) => s.street), out: Step[] = [];
  const plain = (s: Step) => !wayOf(s.dir) && !s.street && !floorsOf(s) && /^(CONTINUE|DEPART)?$/.test(s.dir);
  let gap = 0; // metres since the last stairs
  for (const s of steps.filter((x) => x.dir || x.street)) {
    const last = out.at(-1), way = wayOf(s.dir);
    if (way && last && last.dir === s.dir && (inside || gap <= 10) && floorsOf(last) * floorsOf(s) >= 0) { // the next flight of the same stairs
      Object.assign(last, { meters: last.meters + s.meters, toLevel: s.toLevel ?? last.toLevel, fromLevel: last.fromLevel ?? s.fromLevel });
      gap = 0;
    } else if (inside && !way && !floorsOf(s)) gap += s.meters;
    else if (last && !wayOf(last.dir) && !floorsOf(last) && (plain(s) || (s.street && s.street === last.street && /^(CONTINUE|)$/.test(s.dir)))) {
      Object.assign(last, { meters: last.meters + s.meters, dir: last.dir === "CONTINUE" ? "" : last.dir }); // "Continue": nobody knows if it's straight on
    } else if (plain(s) && s.meters <= 10 && last && wayOf(last.dir)) gap += s.meters; // a landing
    else { out.push({ ...s }); gap = 0; }
  }
  return out.length > 1 ? out : [];
}

/** Title and subtitle for a walk: "Change to U-Bahn U4" / "Walk to Darmstadt Hbf". */
export function walkTitle(legs: Leg[], li: number): [title: string, sub: string] {
  const walk = legs[li]!, prev = legs[li - 1], next = legs[li + 1];
  const distance = [`${walk.minutes} min`, walk.meters && `${walk.meters} m`, ...waysOn(walk)].filter(Boolean).join(" · ");
  if (prev && next && !isWalk(prev) && !isWalk(next)) {
    const floors = prev.toLevel != null && next.fromLevel != null && prev.toLevel !== next.fromLevel
      ? ` · ${t(next.fromLevel < prev.toLevel ? "walk.down" : "walk.up", { level: levelText(next.fromLevel) })}` : "";
    return [t("walk.change", { kind: kindName(next.mode), line: next.line }), distance + floors];
  }
  if (next) return [t("walk.to", { to: next.from || walk.to }), distance];
  return [t("walk.dest"), distance];
}
