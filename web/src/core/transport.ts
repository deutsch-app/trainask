// Words, colours and small helpers about trains, buses and walking.

import type { Leg, Mode, Ride, Walk } from "../../../shared/contracts.ts";
import { getLang, hasText, t } from "./i18n/index.ts";
import { mins } from "./time.ts";

export type Kind = "train" | "S-Bahn" | "U-Bahn" | "tram" | "bus" | "ferry" | "walk";
const KINDS: Partial<Record<string, Kind>> = {
  HIGHSPEED_RAIL: "train", LONG_DISTANCE: "train", NIGHT_RAIL: "train", REGIONAL_FAST_RAIL: "train", REGIONAL_RAIL: "train", RAIL: "train",
  SUBURBAN: "S-Bahn", SUBWAY: "U-Bahn", TRAM: "tram", BUS: "bus", COACH: "bus", FERRY: "ferry", WALK: "walk",
};
// The colours people in Germany know from station signs: S-Bahn green, U-Bahn blue, tram red, bus purple.
const COLORS: Record<Kind, string> = { train: "#cfdae1", "S-Bahn": "#3fae66", "U-Bahn": "#4593e6", tram: "#f04a5f", ferry: "#2fa3ae", bus: "#c069b1", walk: "#a9bcc8" }; // as lines on dark ground: map, timeline
export type VehicleIcon = "train" | "tram" | "bus" | "ferry" | "walk";
const ICONS: Record<Kind, VehicleIcon> = { train: "train", "S-Bahn": "train", "U-Bahn": "train", tram: "tram", bus: "bus", ferry: "ferry", walk: "walk" };

type Moving = { mode: Mode };
type Tracked = Moving & { track: string; trackPlanned?: string };

/** The kind of vehicle (internal key, not shown). */
export const kindOf = (mode: Mode): Kind => KINDS[mode] ?? "train";
/** The kind's name to show: "Zug" / "train", "Bus" / "bus" … */
export const kindName = (mode: Mode): string => t(`kind.${kindOf(mode)}`);
export const colorOf = (mode: Mode): string => COLORS[kindOf(mode)];
export const iconOf = (mode: Mode): VehicleIcon => ICONS[kindOf(mode)];

/** "Bstg. 7" -> "7": the sign already says what it is. */
export const trackText = (track: string | null | undefined): string => String(track || "").replace(/^(Bstg|Bussteig|Steig|Gleis|Gl)(\.\s*|\s+|(?=\d))(?=\S)/i, "");
export const isWalk = (leg: Leg): leg is Walk => leg.mode === "WALK";
export const isRide = (leg: Leg): leg is Ride => leg.mode !== "WALK";
/** Boards at a street stop. */
export const isRoad = (leg: Moving): boolean => ["bus", "tram"].includes(kindOf(leg.mode));
export const stopWord = (leg: Moving): string => t(isRoad(leg) ? "stop.stop" : "stop.platform");
/** The same word inside a sentence ("platform 3" in English, "Gleis 3" in German: nouns stay capitalised). */
export const stopWordInline = (leg: Moving): string => (getLang() === "en" ? stopWord(leg).toLowerCase() : stopWord(leg));
/** "platform 3", or "" when nobody knows it. */
export const trackInline = (leg: Tracked): string => (leg.track ? `${stopWordInline(leg)} ${trackText(leg.track)}` : "");
export const vehiclesWord = (leg: Moving): string => t(kindOf(leg.mode) === "bus" ? "vehicles.bus" : "vehicles.tram");

/** "level -2 (underground)" / "street level" / "level 1 (upstairs)". */
export const levelText = (n: number | null): string => (n == null ? "" : n < 0 ? t("level.under", { n }) : n > 0 ? t("level.up", { n }) : t("level.street"));

/** Walking directions from the route planner, in plain words. Never empty: unknown directions become "Weiter" / "Continue". */
export const stepTextOr = (dir: string): string => { const key = `dir.${dir}`; return dir && hasText(key) ? t(key) : t("dir.other"); };

/** Minutes a ride leaves late (0 if on time). */
export const lateBy = (leg: { dep: string; depPlanned: string }): number => (leg.depPlanned && leg.dep ? Math.max(0, mins(leg.depPlanned, leg.dep)) : 0);

/** The platform is not the one in the timetable. */
export const trackMoved = (leg: Tracked, track = leg.track, was: string | null | undefined = leg.trackPlanned): boolean => !!(track && was && was !== track);

/** Index of the ride before leg `li` (skipping walks), or -1. */
export function previousRide(legs: Leg[], li: number): number {
  let j = li - 1;
  while (j >= 0 && isWalk(legs[j]!)) j--;
  return j;
}
/** Index of the ride after leg `li` (skipping walks), or -1. */
export const rideAfter = (legs: Leg[], li: number): number => legs.findIndex((l, i) => i > li && isRide(l));
