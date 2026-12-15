// "Catch it": how fast must you go to make a change or reach a platform? Pure maths, no AI.

import { $, esc, fmtSec, metersBetween } from "./util.js";
import { isWalk, previousRide } from "./transport.js";
import { t } from "./i18n.js";
import { state, currentTrip } from "./state.js";

/** Speeds a normal adult manages, in metres per second. */
// `label` is read in the current language each time it is used.
export const PACES = [
  { max: 1.3, key: "easy", icon: "🚶", color: "#1d7a3a" },
  { max: 1.8, key: "fast", icon: "🚶", color: "#7aa02c" },
  { max: 2.8, key: "jog", icon: "🏃", color: "#d99a00" },
  { max: 4.2, key: "run", icon: "🏃", color: "#d2601f" },
  { max: Infinity, key: "no", icon: "⛔", color: "#d62828" },
].map((p) => ({ ...p, get label() { return t(`pace.${this.key}`); } }));
const IMPOSSIBLE = PACES.length - 1;

const GET_OFF_SECONDS = 45;   // time to get out of the train
const SECONDS_PER_FLOOR = 25; // stairs / escalator
const DETOUR = 1.3;           // real paths are ~30% longer than a straight line

/** The pace needed to cover `meters` in `seconds`. `i` is the index in PACES (0 easy … 4 impossible). */
export function paceFor(meters, seconds) {
  if (seconds <= 0) return { i: IMPOSSIBLE, ...PACES[IMPOSSIBLE], kmh: null, meters, seconds };
  const speed = meters / seconds;
  const i = PACES.findIndex((p) => speed <= p.max);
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
  const seconds = (new Date(ride.dep) - new Date(legs[prev].arr)) / 1000 - GET_OFF_SECONDS - floors * SECONDS_PER_FLOOR;
  return { ...paceFor(meters, seconds), floors, line: ride.line };
}

/** The coloured speed gauge (HTML). */
function gauge(p) {
  const fill = p.kmh == null ? 1 : Math.min(1, p.meters / Math.max(1, p.seconds) / PACES[p.i].max);
  const left = Math.min(98, (p.i + fill) * 20);
  return `<div class="gauge">${PACES.map((x, i) => `<i class="${i <= p.i ? "on" : ""}" style="background:${x.color}"></i>`).join("")}
      <b class="mk" style="left:calc(${left}% - 2px)"></b></div>
    <div class="gnames">${PACES.map((x) => `<span>${x.label}</span>`).join("")}</div>`;
}

/** The pace card shown on tight changes (HTML). */
export function paceCard(p) {
  const detail = p.i === IMPOSSIBLE
    ? esc(t("pace.cant", { line: p.line }))
    : `${t("pace.for", { time: fmtSec(Math.max(0, p.seconds)), m: Math.round(p.meters) })}${p.floors ? t("pace.floors", { n: p.floors }) : ""}`;
  return `<div class="pace">
    <div class="ptop"><span class="plabel" style="color:${p.color}">${p.icon} ${p.label}</span>
      <span class="pnum">${p.kmh != null && p.i < IMPOSSIBLE ? t("pace.kmh", { kmh: p.kmh }) : ""}</span></div>
    ${gauge(p)}<div class="small" style="margin-top:4px">${detail}</div></div>`;
}

// ---- your speed from GPS (used by coach.js) ----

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
