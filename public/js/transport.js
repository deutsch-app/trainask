// Words, colours and small helpers about trains, buses and walking.

import { esc, mins } from "./util.js";
import { t, getLang } from "./i18n.js";

const KINDS = {
  HIGHSPEED_RAIL: "train", LONG_DISTANCE: "train", NIGHT_RAIL: "train", REGIONAL_FAST_RAIL: "train", REGIONAL_RAIL: "train", RAIL: "train",
  SUBURBAN: "S-Bahn", SUBWAY: "U-Bahn", TRAM: "tram", BUS: "bus", COACH: "bus", FERRY: "ferry", WALK: "walk",
};
const COLORS = { train: "#2563eb", "S-Bahn": "#0e9ac0", "U-Bahn": "#0e9ac0", tram: "#0e9ac0", ferry: "#0e9ac0", bus: "#1f8a4c", walk: "#8a847d" };

/** "train" | "S-Bahn" | "U-Bahn" | "tram" | "bus" | "ferry" | "walk" (internal key, not shown) */
export const kindOf = (mode) => KINDS[mode] || "train";
/** The kind's name to show: "Zug" / "train", "Bus" / "bus" … */
export const kindName = (mode) => t(`kind.${kindOf(mode)}`);
export const colorOf = (mode) => COLORS[kindOf(mode)];

export const isWalk = (leg) => leg.mode === "WALK";
export const isRoad = (leg) => ["bus", "tram"].includes(kindOf(leg.mode)); // boards at a street stop
export const stopWord = (leg) => t(isRoad(leg) ? "stop.stop" : "stop.platform");
/** The same word inside a sentence ("platform 3" in English, "Gleis 3" in German – nouns stay capitalised). */
export const stopWordInline = (leg) => (getLang() === "en" ? stopWord(leg).toLowerCase() : stopWord(leg));
export const vehiclesWord = (leg) => t(kindOf(leg.mode) === "bus" ? "vehicles.bus" : "vehicles.tram");

/** "level -2 (underground)" / "street level" / "level 1 (upstairs)". */
export const levelText = (n) => (n == null ? "" : n < 0 ? t("level.under", { n }) : n > 0 ? t("level.up", { n }) : t("level.street"));

const knownDir = (dir) => !!dir && t(`dir.${dir}`) !== `dir.${dir}`;
/** Walking directions from the route planner, in plain words ("" if the direction is unknown). */
export const stepText = (dir) => (knownDir(dir) ? t(`dir.${dir}`) : "");
/** Same, but never empty: unknown directions become "Weiter" / "Continue". */
export const stepTextOr = (dir) => (knownDir(dir) ? t(`dir.${dir}`) : t("dir.other"));

/** " +5" in red, or " on time" in green (HTML). */
export function delayBadge(actual, planned) {
  if (!planned || !actual) return "";
  const d = mins(planned, actual);
  return d > 0 ? ` <span class="late">+${d}</span>` : ` <span class="ontime">${t("ontime")}</span>`;
}

/** Minutes a ride leaves late (0 if on time). */
export const lateBy = (leg) => (leg.depPlanned && leg.dep ? Math.max(0, mins(leg.depPlanned, leg.dep)) : 0);

/** A big platform / stop sign (HTML). */
export const sign = (label, value) => `<div class="sign"><small>${esc(label.toUpperCase())}</small><b>${esc(value)}</b></div>`;

/** Index of the ride before leg `li` (skipping walks), or -1. */
export function previousRide(legs, li) {
  let j = li - 1;
  while (j >= 0 && isWalk(legs[j])) j--;
  return j;
}

/** Same connection = same trains. Used to find "our" trip again in a live update. */
export const legKey = (leg) => leg.tripId || `${leg.line}@${leg.depPlanned || leg.dep}`;
export const tripKey = (trip) => trip.legs.filter((l) => !isWalk(l)).map(legKey).join("|");
