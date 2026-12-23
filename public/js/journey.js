// The timeline of one connection: where to stand, what to board, where to get off, how tight each change is.

import { $, esc, hm, dur, mins, dayLabel, changesText, towards, bare } from "./util.js";
import { kindOf, kindName, isWalk, isRoad, stopWordInline, levelText, stepTextOr, sign, lineBadge, previousRide, iconOf, vehiclesWord, colorOf } from "./transport.js";
import { bigMap, getView } from "./views.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { state, currentTrip, liveTrip } from "./state.js";
import { changePace, paceLine } from "./pace.js";
import { focusLeg } from "./map.js";
import { openVehicle } from "./vehicle.js";
import { clock, isCancelled, firstRide } from "./results.js";

/** Title and subtitle for a walk: "Change to U-Bahn U4" / "Walk to Darmstadt Hbf". Plain text. */
export function walkTitle(legs, li) {
  const walk = legs[li], prev = legs[li - 1], next = legs[li + 1];
  const distance = `${walk.minutes} min${walk.meters ? ` · ${walk.meters} m` : ""}`;
  if (prev && next && !isWalk(prev) && !isWalk(next)) {
    const floors = prev.toLevel != null && next.fromLevel != null && prev.toLevel !== next.fromLevel
      ? ` · ${t(next.fromLevel < prev.toLevel ? "walk.down" : "walk.up", { level: levelText(next.fromLevel) })}` : "";
    return [t("walk.change", { kind: kindName(next.mode), line: next.line }), distance + floors];
  }
  if (next) return [t("walk.to", { to: next.from || walk.to }), distance];
  return [t("walk.dest"), distance];
}

/** Minutes left over at a change (after walking), or null if it isn't a change. */
export function spareMinutes(legs, li) {
  const prev = previousRide(legs, li);
  if (isWalk(legs[li]) || prev < 0) return null;
  let walking = 0;
  for (let j = prev + 1; j < li; j++) walking += legs[j].minutes;
  return mins(legs[prev].arr, legs[li].dep) - walking;
}

/** The change before ride `li` as a bar: how much of the gap you walk, and how much is left over (HTML). */
function gauge(legs, li) {
  const spare = spareMinutes(legs, li);
  if (spare == null) return "";
  const gap = Math.max(1, mins(legs[previousRide(legs, li)].arr, legs[li].dep)), way = Math.max(0, gap - spare);
  const text = spare < 0 ? t("tr.short", { n: -spare }) : `${way ? `${t("tr.way", { n: way })}, ` : ""}<b>${t("tr.spare", { n: spare })}</b>`;
  return `<span class="gauge${spare <= 2 ? " tight" : ""}"><span class="g-bar" aria-hidden="true"><i style="width:${Math.min(100, (way / gap) * 100).toFixed(1)}%"></i></span><small>${text}</small></span>`;
}
/** Before a ride: do you have to hurry at this change? */
function changeNote(legs, li) {
  const pace = changePace(legs, li);
  return (isWalk(legs[li - 1] || legs[li]) ? "" : gauge(legs, li)) + (pace && pace.i >= 1 ? paceLine(pace) : "");
}

function walkRow(legs, li, cls) {
  const walk = legs[li], [title, sub] = walkTitle(legs, li);
  const steps = (walk.steps || []).filter((s) => s.dir || s.street);
  return `<li class="leg walk ${cls}" data-leg="${li}"><i class="l-rail"></i>
    <div class="l-body"><button type="button" class="l-tap" data-act="map" data-leg="${li}">${icon("walk", 22)}<span><b>${esc(title)}</b><small>${esc(sub)}</small></span></button>${legs[li + 1] && !isWalk(legs[li + 1]) ? gauge(legs, li + 1) : ""}
    ${steps.length > 1 ? `<details><summary>${t("walk.steps", { n: steps.length })}</summary><ol class="steps">${steps.map((s) => {
      const floors = s.toLevel != null && s.fromLevel != null && s.toLevel !== s.fromLevel ? ` → ${levelText(s.toLevel)}` : "";
      return `<li>${esc(stepTextOr(s.dir))}${s.street ? `, ${esc(s.street)}` : ""}${s.meters ? ` <small>${s.meters} m</small>` : ""}${floors}</li>`;
    }).join("")}</ol></details>` : ""}</div></li>`;
}

const REASON = { from: "cancel.from", to: "cancel.to" };
/** "S3 is cancelled" / "S3 doesn't stop at Langen today". */
export const cancelText = (leg) => t(REASON[leg.cancelReason] || "live.cancelled", { line: leg.line, stop: leg.cancelReason === "to" ? leg.to : leg.from });

function rideRow(legs, li, cls) {
  const ride = legs[li], way = towards(ride);
  const moved = ride.trackPlanned && ride.track && ride.trackPlanned !== ride.track;
  const stops = ride.stops || [];
  return `<li class="leg ride ${cls}${ride.cancelled ? " off" : ""}" data-leg="${li}" style="--c:${colorOf(ride.mode)}"><i class="l-rail"></i>
    <div class="l-body">
      ${ride.cancelled ? `<p class="note bad">${icon("alert", 20)}<span><b>${esc(cancelText(ride))}</b></span></p>` : changeNote(legs, li)}
      <div class="l-stop"><time>${clock(ride.dep, ride.depPlanned)}</time><b>${esc(ride.from)}</b>${sign(ride)}</div>
      ${moved ? `<p class="note bad">${icon("swap", 20)}<span>${t("ride.changed", { word: stopWordInline(ride), track: esc(ride.track), was: esc(ride.trackPlanned) })}</span></p>` : ""}
      <div class="l-line">${lineBadge(ride)}${way === ride.line ? "" : `<span>${icon("go", 16)} ${esc(way)}</span>`}</div>
      ${isRoad(ride) && way !== ride.line ? `<small class="l-side">${t("ride.roadSide", { vehicles: vehiclesWord(ride), to: esc(way) })}</small>` : ride.fromLevel ? `<small class="l-side">${levelText(ride.fromLevel)}</small>` : ""}
      ${(ride.alerts || []).slice(0, 2).map((a) => `<details class="notice"><summary>${icon("alert", 18)} ${esc(a.title || t("notice"))}</summary><p>${esc(a.text || "")}</p></details>`).join("")}
      <div class="l-more"><details><summary>${stops.length ? t("ride.stops", { n: stops.length + 1 }) : t("ride.nonstop")} · ${dur(ride.minutes)}</summary>
        ${stops.length ? `<ol class="stops">${stops.map((s) => `<li class="${s.cancelled ? "gone" : ""}"><time>${hm(s.time)}</time>${esc(s.name)}${s.cancelled ? ` <span class="late">${t("cancel.stop")}</span>` : ""}</li>`).join("")}</ol>` : ""}</details>
        ${ride.tripId ? `<button type="button" class="link" data-act="veh" data-leg="${li}">${icon(iconOf(ride.mode), 18)}${t({ bus: "veh.btnBus", ferry: "veh.btnFerry" }[kindOf(ride.mode)] || "veh.btn")}</button>` : ""}</div>
      <div class="l-stop end"><time>${clock(ride.arr, ride.arrPlanned)}</time><b>${esc(ride.to)}</b>${sign(ride, ride.toTrack, null)}</div>
    </div></li>`;
}

/** The timeline (HTML). current: the step you're at – everything before it is faded. */
export function timeline(trip, current = -1) {
  const legs = trip.legs, last = legs[legs.length - 1];
  return `<ol class="tl">${legs.map((leg, li) => (isWalk(leg) ? walkRow : rideRow)(legs, li, current < 0 ? "" : li < current ? "past" : li === current ? "now" : "")).join("")}
    <li class="leg goal"><i class="l-rail"></i><div class="l-body"><div class="l-stop"><time>${hm(trip.end)}</time><b>${esc(goalName(last))}</b>${icon("flag", 22)}</div></div></li></ol>`;
}
/** The planner calls the end of a trip "END": use the place you asked for. */
export const goalName = (last) => (last.to && !/^(END|START)$/.test(last.to) ? last.to : state.lastQuery?.to?.name || t("map.dest"));

/** Fill in missing walk times and the planner's "START"/"END" names. */
export function tidyTrip(trip) {
  const last = trip.legs[trip.legs.length - 1], name = state.lastQuery?.to?.name;
  if (name && (!last.to || /^(END|START)$/.test(last.to))) last.to = name;
  // "Hauptbahnhof" without a town, and you asked for "Stuttgart Hbf": now we know the town (for towards() only, the tracker compares the real names)
  const end = trip.legs.findLast((l) => !isWalk(l));
  if (end && bare(end.headsign) && bare(end.to) && !bare(name) && /(Hauptbahnhof|Hbf\.?|Bahnhof)$/i.test(name)) end.last = name;
  trip.legs.forEach((leg, li) => {
    if (!leg.dep) leg.dep = li === 0 ? trip.start : trip.legs[li - 1].arr;
    if (!leg.arr) leg.arr = trip.legs[li + 1]?.dep || trip.end;
  });
  return trip;
}

const shown = {};
/** New HTML only when it changed: opened details, focus and running animations stay. */
const put = (id, html) => { if (shown[id] !== html) { shown[id] = html; $(id).innerHTML = html; } };

/** The trip screen. */
export function renderTrip() {
  const trip = currentTrip();
  if (!trip) return;
  tidyTrip(trip);
  const day = dayLabel(trip.start), mine = trip === liveTrip(), off = isCancelled(trip) && !mine;
  const first = firstRide(trip);
  put("t-head", `<h1><b class="t-dep">${hm(first.dep)}</b> <span>${icon("go", 24)}</span> <b class="t-arr">${hm(trip.end)}</b></h1>
    <p>${day ? `${esc(day)} · ` : ""}${dur(trip.minutes)} · ${changesText(trip.transfers)}${trip.checked === false ? `<br>${t("unchecked")}` : ""}</p>`);
  put("t-list", timeline(trip, mine ? state.where?.li ?? -1 : -1));
  $("t-start").classList.toggle("other", off);
  $("t-start").querySelector("span").textContent = t(mine ? "trip.back" : off ? "trip.cancelled" : "trip.start");
}

export function onTimelineClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const li = +b.dataset.leg, leg = (getView() === "live" ? liveTrip() : currentTrip()).legs[li];
  if (b.dataset.act === "veh") return openVehicle(leg);
  bigMap(true);
  requestAnimationFrame(() => focusLeg(leg, li, "walk"));
}

export function initJourney() {
  $("t-list").addEventListener("click", onTimelineClick);
}
