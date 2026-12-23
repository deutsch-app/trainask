// "Catch it": how fast must you go to make a change or reach a platform? Pure maths, no AI.

import { esc, fmtSec, metersBetween } from "./util.js";
import { isWalk, previousRide } from "./transport.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { state } from "./state.js";

/** Speeds a normal adult manages, in metres per second. */
// `label` is read in the current language each time it is used.
export const PACES = [
  { max: 1.3, key: "easy", icon: "walk", color: "#1f7a3d" },
  { max: 1.8, key: "fast", icon: "walk", color: "#6d8f1f" },
  { max: 2.8, key: "jog", icon: "run", color: "#b87800" },
  { max: 4.2, key: "run", icon: "run", color: "#c2500f" },
  { max: Infinity, key: "no", icon: "x", color: "#c3122f" },
].map((p) => ({ ...p, get label() { return t(`pace.${this.key}`); } }));
const IMPOSSIBLE = PACES.length - 1;
const SLOW = [0.9, 1.25];     // "More time": an easy and a brisk walk with luggage, a pram or sore feet. There is no jog and no run

const getOff = () => (state.moreTime ? 75 : 45);          // seconds to get out of the train
const perFloor = () => (state.moreTime ? 60 : 25);        // stairs or escalator; with "more time" the lift
/** Normal walking speed in m/s. */
export const walkSpeed = () => (state.moreTime ? 0.9 : 1.25);
const DETOUR = 1.3;           // real paths are ~30% longer than a straight line

/** The pace needed to cover `meters` in `seconds`. `i` is the index in PACES (0 easy … 4 impossible). */
export function paceFor(meters, seconds) {
  if (seconds <= 0) return { i: IMPOSSIBLE, ...PACES[IMPOSSIBLE], kmh: null, meters, seconds };
  const speed = meters / seconds;
  const slow = SLOW.findIndex((max) => speed <= max);
  const i = state.moreTime ? (slow < 0 ? IMPOSSIBLE : slow) : PACES.findIndex((p) => speed <= p.max);
  return { i, ...PACES[i], kmh: Math.round(speed * 36) / 10, meters, seconds };
}

/** The pace needed for the change before ride `li`: walking distance, stairs, and the time between arriving and leaving. */
export function changePace(legs, li) {
  const ride = legs[li];
  if (!ride || isWalk(ride)) return null;
  const prev = previousRide(legs, li);
  if (prev < 0) return null;

  let meters = 0, walkMinutes = 0;
  for (let j = prev + 1; j < li; j++) { meters += legs[j].meters || 0; walkMinutes += legs[j].minutes; }
  if (!meters) meters = walkMinutes ? walkMinutes * 60 * 1.25 : 60; // no distance given: estimate

  const floors = Math.abs((ride.fromLevel ?? 0) - (legs[prev].toLevel ?? 0));
  const seconds = (new Date(ride.dep) - new Date(legs[prev].arr)) / 1000 - getOff() - floors * perFloor();
  return { ...paceFor(meters, seconds), floors, line: ride.line };
}

/** One line under a tight change: how fast, how far, how long (HTML). */
export function paceLine(p) {
  const detail = p.i === IMPOSSIBLE
    ? esc(t("pace.cant", { line: p.line }))
    : `${t("pace.for", { time: fmtSec(Math.max(0, p.seconds)), m: Math.round(p.meters) })}${p.floors ? t("pace.floors", { n: p.floors }) : ""}`;
  return `<p class="note ${p.i >= 3 ? "bad" : "warn"}">${icon(p.icon, 20)}<span><b>${p.label}</b> ${detail}</span></p>`;
}

// ---- your speed from GPS (used by ride.js) ----

/** Feed a new GPS fix in. Keeps a smoothed walking speed (mySpeed) and any speed (moveSpeed – shows when you're on a train). */
export function trackSpeed(fix, phoneSpeed) {
  let v = phoneSpeed;                                                      // m/s, many phones report it
  const last = state.lastFix;
  if ((v == null || v < 0) && last && fix.t - last.t > 1500) {
    v = metersBetween([last.lat, last.lon], [fix.lat, fix.lon]) / ((fix.t - last.t) / 1000);
  }
  if (v != null && v >= 0 && v < 12) state.mySpeed = state.mySpeed == null ? v : state.mySpeed * 0.6 + v * 0.4; // smooth GPS jumps
  if (v != null && v >= 0 && v < 90) state.moveSpeed = state.moveSpeed == null ? v : state.moveSpeed * 0.6 + v * 0.4;
  state.lastFix = fix;
}
