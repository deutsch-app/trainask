// The live coach box on the map. Uses your GPS to tell where you are on the trip (see tracker.js):
//   on the way to a train -> how fast to go; at the platform -> "right place"; on board -> next stop + where
//   to get off; missed it -> one tap for a new connection from where you are. Also moves "Guide me" along.

import { $, esc, hm, fmtSec, metersBetween, buzz } from "./util.js";
import { t } from "./i18n.js";
import { stopWord, tripKey, kindOf } from "./transport.js";
import { setMeIcon } from "./map.js";
import { state, currentTrip } from "./state.js";
import { paceFor, PACES } from "./pace.js";
import { whereAmI, nextStop } from "./tracker.js";
import { showAlert, findAnotherWay } from "./live.js";
import { followGuide } from "./guide.js";
import { updateNotify, initNotify } from "./notify.js";

const DETOUR = 1.3; // real paths are ~30% longer than a straight line
const IMPOSSIBLE = PACES.length - 1;
export const RIDE_ICON = { train: "🚆", "S-Bahn": "🚈", "U-Bahn": "🚇", tram: "🚊", bus: "🚌", ferry: "⛴️" };

/** How you travel right now, for your spot on the map: the vehicle you're on, or running / walking / (still) null. */
function travelIcon(where, legs) {
  if (where?.state === "onboard") return RIDE_ICON[kindOf(legs[where.li].mode)] || "🚆";
  if (state.moveSpeed > 7) return null;     // in some vehicle that isn't on your trip: keep the dot
  if (state.mySpeed > 2.2) return "🏃";       // ~8 km/h and faster
  if (state.mySpeed > 0.5) return "🚶";
  return null;
}
let lastWhere = "";          // so the guide only jumps / the alert only shows when something changes
const warnedMissed = new Set();

function box(color, icon, title, small) {
  return `<span class="cdot" style="background:${color}">${icon}</span><span>${title}<small>${small}</small></span>`;
}

/** On the way to the next ride: the pace you need (the old coach). */
function headingBox(ride, now) {
  const meters = metersBetween([state.pos.lat, state.pos.lon], ride.fromPos);
  const secondsLeft = (new Date(ride.dep) - now) / 1000;
  if (meters > 3000 || secondsLeft > 45 * 60) return null; // far away or not leaving soon
  const p = paceFor(meters * DETOUR, secondsLeft - 20);
  let yourPace = "";
  if (state.mySpeed > 0.4 && p.i < IMPOSSIBLE) {
    const spare = secondsLeft - 20 - (meters * DETOUR) / state.mySpeed;
    yourPace = spare >= 0
      ? `<br>${t("coach.ok", { kmh: (state.mySpeed * 3.6).toFixed(1), time: fmtSec(spare) })}`
      : `<br>${t("coach.late", { time: fmtSec(-spare) })}`;
  }
  const title = p.i === IMPOSSIBLE ? t("coach.tooLate", { line: esc(ride.line) }) : t("coach.go", { pace: p.label, line: esc(ride.line) });
  return box(p.color, p.icon, title, t("coach.left", { m: Math.round(meters), time: fmtSec(secondsLeft) }) + yourPace);
}

function atStopBox(ride, now) {
  const n = Math.max(0, Math.round((new Date(ride.dep) - now) / 60000));
  if (n > 45) return null;
  const where = ride.track ? ` · ${stopWord(ride)} ${esc(ride.track)}` : "";
  return box("#1d7a3a", "✓", t("coach.atStop", { line: esc(ride.line) }), t("coach.leavesIn", { time: hm(ride.dep), n }) + where);
}

function onboardBox(ride, now) {
  const n = Math.round((new Date(ride.arr) - now) / 60000);
  const next = nextStop(ride, now);
  if (!next || n <= 1) { // the next stop is yours
    return box("#2563eb", "🔔", t("coach.exitNow", { to: esc(ride.to) }), t("coach.exitIn", { to: esc(ride.to), time: hm(ride.arr), n: Math.max(0, n) }));
  }
  return box("#2f6fd6", "🚆", t("coach.onboard", { line: esc(ride.line) }),
    `${t("coach.next", { stop: esc(next.name), time: hm(next.time) })}<br>${t("coach.exitIn", { to: esc(ride.to), time: hm(ride.arr), n })}`);
}

function missedBox(ride) {
  return box("#d62828", "⛔", t("coach.missed", { line: esc(ride.line) }), t("coach.missedTap"));
}

export function updateCoach() {
  const el = $("coach");
  const hide = () => { el.hidden = true; el.classList.remove("tap"); };
  const now = Date.now();
  const gpsFresh = state.lastFix && now - state.lastFix.t < 60_000 && (state.accuracy ?? 0) < 300;
  const hasTrip = state.trips.length && state.lastQuery;
  if (!state.pos || !gpsFresh) { setMeIcon(null); if (hasTrip) updateNotify(currentTrip(), null, null, now); return hide(); }
  if (!state.trips.length || !state.lastQuery) { setMeIcon(travelIcon(null)); return hide(); }

  const trip = currentTrip(), legs = trip.legs;
  const where = whereAmI(legs, state.pos, now, { accuracy: state.accuracy ?? 30, speed: state.moveSpeed });
  setMeIcon(travelIcon(where, legs));
  updateNotify(trip, where, state.pos, now);
  if (where.li < 0) return hide();
  const ride = legs[where.li];

  // something changed: let "Guide me" follow you, and warn once if you missed it
  const key = `${tripKey(trip)}#${where.li}#${where.state}`;
  if (key !== lastWhere) {
    lastWhere = key;
    if (where.state === "onboard") followGuide(where.li, "path");
    else if (where.state === "atStop" || where.state === "heading") followGuide(where.li, "board");
    if (where.state === "missed" && !warnedMissed.has(key)) {
      warnedMissed.add(key);
      showAlert([{ level: "bad", urgent: true, text: t("live.missedTrain", { line: ride.line }) }], { offerNewRoute: true });
    }
  }

  const html = where.state === "onboard" ? onboardBox(ride, now)
    : where.state === "missed" ? missedBox(ride)
    : where.state === "atStop" ? atStopBox(ride, now)
    : ride.fromPos && !(state.moveSpeed > 7) ? headingBox(ride, now) // in a car/bus that isn't this trip: no pace advice
    : null;
  if (!html) return hide();

  if (where.state === "onboard" && el.dataset.state !== "onboard") buzz(20);
  el.dataset.state = where.state;
  el.classList.toggle("tap", where.state === "missed");
  el.innerHTML = html;
  el.hidden = false;
}

export function initCoach() {
  setInterval(updateCoach, 5000);
  initNotify(updateCoach);
  $("coach").addEventListener("click", () => { if ($("coach").classList.contains("tap")) findAnotherWay(); });
}
