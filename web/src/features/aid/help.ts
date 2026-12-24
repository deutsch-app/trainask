// The questions of the help sheet and their German sentences. Always German: they are for the people around you.

import type { Mode } from "../../../../shared/contracts.ts";
import { short, towards } from "../../core/format.ts";
import { t } from "../../core/i18n/index.ts";
import { kindOf, type Kind } from "../../core/transport.ts";
import type { RideState } from "../../core/where.ts";

export type Question = "right" | "where" | "off" | "help";
export const RIDING: RideState[] = ["onboard", "alight"];
export const BEFORE: RideState[] = ["heading", "atStop", "boarding"];

const VEHICLE: Partial<Record<Kind, "bus" | "tram" | "ferry">> = { bus: "bus", tram: "tram", ferry: "ferry" }; // everything else is "dieser Zug", also S-Bahn and U-Bahn
const LINE: Partial<Record<Kind, "bus" | "tram" | "ferry" | "s">> = { ...VEHICLE, "S-Bahn": "s", "U-Bahn": "s" }; // "der RE60", "die S3", "der Bus 23"
/** "Bus 23" is already "der Bus {line}". */
const lineName = (line: string) => line.replace(/^(Bus|Tram|STR|Straßenbahn|Fähre)\s+(?=\S)/i, "");

/** What we need of a ride to talk about it. */
export interface Asked { mode: Mode; line: string; headsign: string; last?: string; to: string }

/** The questions that make sense now. */
export function questions(ride: object | null, now: RideState | undefined): Question[] {
  if (!ride || !now) return ["help"];
  const out: Question[] = ["off", "help"];
  if (BEFORE.includes(now)) out.unshift("where");
  if (["atStop", "boarding", ...RIDING].includes(now)) out.unshift("right");
  return out;
}

export function sentence(what: Question, ride: Asked | null): string {
  if (!ride || what === "help") return t("hc.say.help");
  const kind = kindOf(ride.mode);
  return t(`hc.say.${what}`, {
    vehicle: t(`hc.v.${VEHICLE[kind] ?? "train"}`), line: t(`hc.l.${LINE[kind] ?? "train"}`, { line: lineName(ride.line) }), to: short(ride.to), way: short(towards(ride)),
  });
}

/** Can this device read German aloud? An empty list only means that the voices aren't loaded yet. */
export function canSpeak(): boolean {
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return false;
  const voices = speechSynthesis.getVoices();
  return !voices.length || voices.some((v) => /^de/i.test(v.lang));
}
export const quiet = (): void => { try { speechSynthesis.cancel(); } catch { /* no voice on this device */ } };
export function speak(text: string): void {
  try {
    quiet();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "de-DE";
    u.rate = 0.9;
    speechSynthesis.speak(u);
  } catch { /* no voice on this device */ }
}
