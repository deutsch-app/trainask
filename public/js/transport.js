// Words, colours and small helpers about trains, buses and walking.

import { esc, mins } from "./util.js";
import { t, getLang } from "./i18n.js";

const KINDS = {
  HIGHSPEED_RAIL: "train", LONG_DISTANCE: "train", NIGHT_RAIL: "train", REGIONAL_FAST_RAIL: "train", REGIONAL_RAIL: "train", RAIL: "train",
  SUBURBAN: "S-Bahn", SUBWAY: "U-Bahn", TRAM: "tram", BUS: "bus", COACH: "bus", FERRY: "ferry", WALK: "walk",
};
// The colours people in Germany know from station signs: S-Bahn green, U-Bahn blue, tram red, bus purple.
const COLORS = { train: "#cfdae1", "S-Bahn": "#3fae66", "U-Bahn": "#4593e6", tram: "#f04a5f", ferry: "#2fa3ae", bus: "#c069b1", walk: "#a9bcc8" }; // as lines on dark ground: map, timeline
const CLASSES = { train: "k-train", "S-Bahn": "k-s", "U-Bahn": "k-u", tram: "k-tram", bus: "k-bus", ferry: "k-ferry" };
const ICONS = { train: "train", "S-Bahn": "train", "U-Bahn": "train", tram: "tram", bus: "bus", ferry: "ferry", walk: "walk" };

/** "train" | "S-Bahn" | "U-Bahn" | "tram" | "bus" | "ferry" | "walk" (internal key, not shown) */
export const kindOf = (mode) => KINDS[mode] || "train";
/** The kind's name to show: "Zug" / "train", "Bus" / "bus" … */
export const kindName = (mode) => t(`kind.${kindOf(mode)}`);
export const colorOf = (mode) => COLORS[kindOf(mode)];
export const iconOf = (mode) => ICONS[kindOf(mode)] || "train";
/** The line's sign, e.g. a green "S3" (HTML). */
export const lineBadge = (leg) => `<span class="ln ${CLASSES[kindOf(leg.mode)] || "k-train"}">${esc(leg.line)}</span>`;

/** "Bstg. 7" -> "7": the sign already says what it is. */
export const trackText = (track) => String(track || "").replace(/^(Bstg|Bussteig|Steig|Gleis|Gl)(\.\s*|\s+|(?=\d))(?=\S)/i, "");
export const isWalk = (leg) => leg.mode === "WALK";
export const isRoad = (leg) => ["bus", "tram"].includes(kindOf(leg.mode)); // boards at a street stop
export const stopWord = (leg) => t(isRoad(leg) ? "stop.stop" : "stop.platform");
/** The same word inside a sentence ("platform 3" in English, "Gleis 3" in German – nouns stay capitalised). */
export const stopWordInline = (leg) => (getLang() === "en" ? stopWord(leg).toLowerCase() : stopWord(leg));
export const vehiclesWord = (leg) => t(kindOf(leg.mode) === "bus" ? "vehicles.bus" : "vehicles.tram");

/** "level -2 (underground)" / "street level" / "level 1 (upstairs)". */
export const levelText = (n) => (n == null ? "" : n < 0 ? t("level.under", { n }) : n > 0 ? t("level.up", { n }) : t("level.street"));

const knownDir = (dir) => !!dir && t(`dir.${dir}`) !== `dir.${dir}`;
/** Walking directions from the route planner, in plain words. Never empty: unknown directions become "Weiter" / "Continue". */
export const stepTextOr = (dir) => (knownDir(dir) ? t(`dir.${dir}`) : t("dir.other"));

/** Minutes a ride leaves late (0 if on time). */
export const lateBy = (leg) => (leg.depPlanned && leg.dep ? Math.max(0, mins(leg.depPlanned, leg.dep)) : 0);

/** The platform is not the one in the timetable. */
export const trackMoved = (leg, track = leg.track, was = leg.trackPlanned) => !!(track && was && was !== track);

/** A platform / stop sign (HTML). */
export const sign = (leg, track = leg.track, was = leg.trackPlanned) => (track
  ? `<span class="plat${trackMoved(leg, track, was) ? " moved" : ""}"><small>${esc(stopWord(leg))}</small><b>${esc(trackText(track))}</b>${trackMoved(leg, track, was) ? `<small class="new">${t("new")}</small>` : ""}</span>` : "");

/** Index of the ride before leg `li` (skipping walks), or -1. */
export function previousRide(legs, li) {
  let j = li - 1;
  while (j >= 0 && isWalk(legs[j])) j--;
  return j;
}

/** Same connection = same trains. Used to find "our" trip again in a live update. */
export const legKey = (leg) => leg.tripId || `${leg.line}@${leg.depPlanned || leg.dep}`;
export const tripKey = (trip) => trip.legs.filter((l) => !isWalk(l)).map(legKey).join("|");
