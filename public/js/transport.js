// Words, colours and small helpers about trains, buses and walking.

import { esc, mins } from "./util.js";

const KINDS = {
  HIGHSPEED_RAIL: "train", LONG_DISTANCE: "train", NIGHT_RAIL: "train", REGIONAL_FAST_RAIL: "train", REGIONAL_RAIL: "train", RAIL: "train",
  SUBURBAN: "S-Bahn", SUBWAY: "U-Bahn", TRAM: "tram", BUS: "bus", COACH: "bus", FERRY: "ferry", WALK: "walk",
};
const COLORS = { train: "#d23c1f", "S-Bahn": "#2f6fd6", "U-Bahn": "#2f6fd6", tram: "#2f6fd6", ferry: "#2f6fd6", bus: "#1f8a4c", walk: "#8a847d" };

/** "train" | "S-Bahn" | "U-Bahn" | "tram" | "bus" | "ferry" | "walk" */
export const kindOf = (mode) => KINDS[mode] || "train";
export const colorOf = (mode) => COLORS[kindOf(mode)];

export const isWalk = (leg) => leg.mode === "WALK";
export const isRoad = (leg) => ["bus", "tram"].includes(kindOf(leg.mode)); // boards at a street stop
export const stopWord = (leg) => (isRoad(leg) ? "Stop" : "Platform");
export const vehiclesWord = (leg) => (kindOf(leg.mode) === "bus" ? "buses" : "trams");

/** "level -2 (underground)" / "street level" / "level 1 (upstairs)". */
export const levelText = (n) => (n == null ? "" : n < 0 ? `level ${n} (underground)` : n > 0 ? `level ${n} (upstairs)` : "street level");

/** Walking directions from the route planner, in plain words. */
export const STEP_TEXT = {
  DEPART: "Start", CONTINUE: "Go straight", LEFT: "Turn left", RIGHT: "Turn right", SLIGHTLY_LEFT: "Keep left", SLIGHTLY_RIGHT: "Keep right",
  HARD_LEFT: "Turn sharp left", HARD_RIGHT: "Turn sharp right", UTURN_LEFT: "Turn around", UTURN_RIGHT: "Turn around",
  CIRCLE_CLOCKWISE: "Go around", CIRCLE_COUNTERCLOCKWISE: "Go around", ELEVATOR: "Take the lift", STAIRS: "Take the stairs",
  ESCALATOR: "Take the escalator", FOLLOW_SIGNS: "Follow the signs",
};

/** " +5" in red, or " on time" in green (HTML). */
export function delayBadge(actual, planned) {
  if (!planned || !actual) return "";
  const d = mins(planned, actual);
  return d > 0 ? ` <span class="late">+${d}</span>` : ` <span class="ontime">on time</span>`;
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
