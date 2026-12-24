// The timeline of one connection: where to stand, what to board, where to get off, how tight each change is.

import { $, esc, hm, dur, mins, dayLabel, changesText, towards, bare, short, isPhone, notChecked } from "./util.js";
import { kindOf, kindName, isWalk, isRoad, stopWordInline, levelText, stepTextOr, sign, lineBadge, previousRide, iconOf, vehiclesWord, colorOf, tripKey } from "./transport.js";
import { bigMap, getView, onView } from "./views.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { state, currentTrip, liveTrip } from "./state.js";
import { changePace, paceLine } from "./pace.js";
import { tapLeg, untapLeg } from "./map.js";
import { openVehicle } from "./vehicle.js";
import { clock, isCancelled, firstRide, leaving, leaveText, countdown } from "./results.js";
import { loadSplits } from "./split.js";
import { loadIfMissed, missedLine } from "./ifmissed.js";

const WAYS = { STAIRS: "walk.stairs", ELEVATOR: "walk.lift", ESCALATOR: "walk.escalator" };
/** "stairs", "lift" … on this walk, each once. Only what the planner knows: nothing here doesn't mean "no stairs". */
export const waysOn = (walk) => [...new Set((walk.steps || []).map((s) => WAYS[s.dir]).filter(Boolean))].map((key) => t(key));

const floorsOf = (s) => (s.fromLevel != null && s.toLevel != null ? s.toLevel - s.fromLevel : 0);
/**
 * The planner's directions, made short: it sends a piece for every few metres of path (38 of them for 395 m). Pieces of the same
 * street become one, and unnamed ones join what comes before. Inside a station only stairs, lifts and floors help you.
 */
export function tidySteps(raw = []) {
  const steps = raw.map((s) => (/\p{L}{3}/u.test(s.street) ? s : { ...s, street: "" })); // "HF 016" or "5a" is a mark in the map data, nobody knows it as a name
  const inside = !steps.some((s) => s.street), out = [];
  const plain = (s) => !WAYS[s.dir] && !s.street && !floorsOf(s) && /^(CONTINUE|DEPART)?$/.test(s.dir);
  let gap = 0; // metres since the last stairs
  for (const s of steps.filter((x) => x.dir || x.street)) {
    const last = out.at(-1), way = WAYS[s.dir];
    if (way && last && last.dir === s.dir && (inside || gap <= 10) && floorsOf(last) * floorsOf(s) >= 0) { // the next flight of the same stairs
      Object.assign(last, { meters: last.meters + s.meters, toLevel: s.toLevel ?? last.toLevel, fromLevel: last.fromLevel ?? s.fromLevel });
      gap = 0;
    } else if (inside && !way && !floorsOf(s)) gap += s.meters;
    else if (last && !WAYS[last.dir] && !floorsOf(last) && (plain(s) || (s.street && s.street === last.street && /^(CONTINUE|)$/.test(s.dir)))) {
      Object.assign(last, { meters: last.meters + s.meters, dir: last.dir === "CONTINUE" ? "" : last.dir }); // "Continue": nobody knows if it's straight on
    } else if (plain(s) && s.meters <= 10 && last && WAYS[last.dir]) gap += s.meters; // a landing
    else { out.push({ ...s }); gap = 0; }
  }
  return out.length > 1 ? out : [];
}

/** Title and subtitle for a walk: "Change to U-Bahn U4" / "Walk to Darmstadt Hbf". Plain text. */
export function walkTitle(legs, li) {
  const walk = legs[li], prev = legs[li - 1], next = legs[li + 1];
  const distance = [`${walk.minutes} min`, walk.meters && `${walk.meters} m`, ...waysOn(walk)].filter(Boolean).join(" · ");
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
/** Below the bar: what happens if you miss this change (nothing if it isn't known). */
function missed(legs, li) {
  const line = missedLine(legs, li);
  return line ? `<p class="missed${line[1] ? " late" : ""}">${icon("clock", 18)}<span>${esc(line[0])}</span></p>` : "";
}
/** Before a ride: do you have to hurry at this change? */
function changeNote(legs, li) {
  const pace = changePace(legs, li);
  return (isWalk(legs[li - 1] || legs[li]) ? "" : gauge(legs, li) + missed(legs, li)) + (pace && pace.i >= 1 ? paceLine(pace) : "");
}

function walkRow(legs, li, cls) {
  const walk = legs[li], [title, sub] = walkTitle(legs, li);
  const steps = tidySteps(walk.steps);
  return `<li class="leg walk ${cls}" data-leg="${li}"><i class="l-rail"></i>
    <div class="l-body"><button type="button" class="l-tap" data-act="map" data-leg="${li}">${icon("walk", 22)}<span><b>${esc(title)}</b><small>${esc(sub)}</small></span></button>${legs[li + 1] && !isWalk(legs[li + 1]) ? gauge(legs, li + 1) + missed(legs, li + 1) : ""}
    ${steps.length ? `<details><summary>${t("walk.steps", { n: steps.length })}</summary><ol class="steps">${steps.map((s) => {
      const floors = s.toLevel != null && s.fromLevel != null && s.toLevel !== s.fromLevel && Number.isInteger(s.toLevel) ? ` → ${levelText(s.toLevel)}` : "";
      return `<li>${esc(stepTextOr(s.dir))}${s.street ? `, ${esc(s.street)}` : ""}${s.meters ? ` <small>${s.meters} m</small>` : ""}${floors}</li>`;
    }).join("")}</ol></details>` : ""}</div></li>`;
}

const REASON = { from: "cancel.from", to: "cancel.to" };
/** "S3 is cancelled" / "S3 doesn't stop at Langen today". */
export const cancelText = (leg) => t(REASON[leg.cancelReason] || "live.cancelled", { line: leg.line, stop: leg.cancelReason === "to" ? leg.to : leg.from });

/** "This train splits": which part is yours. The data doesn't say front or rear, so neither do we. */
const splitNote = ({ split }) => (split ? `<p class="note warn splits">${icon("split", 20)}<span><b>${esc(t("sp.title", { at: short(split.at) }))}</b> ${esc(t("sp.text", { to: short(split.to), other: split.others.map(short).join(" / ") }))}</span></p>` : "");

function rideRow(legs, li, cls) {
  const ride = legs[li], way = towards(ride);
  const moved = ride.trackPlanned && ride.track && ride.trackPlanned !== ride.track;
  const stops = ride.stops || [];
  return `<li class="leg ride ${cls}${ride.cancelled ? " off" : ""}" data-leg="${li}" style="--c:${colorOf(ride.mode)}"><i class="l-rail"></i>
    <div class="l-body">
      ${ride.cancelled ? `<p class="note bad">${icon("alert", 20)}<span><b>${esc(cancelText(ride))}</b></span></p>` : changeNote(legs, li) + splitNote(ride)}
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

/** "Tight: if you still catch the 8 here …" after the ride that overtakes it. */
function chanceRow(trip, leg) {
  const c = trip.chance;
  return !c || c.off || isWalk(leg) || leg.tripId !== c.with ? "" : `<li class="leg walk chance"><i class="l-rail"></i><div class="l-body"><p class="missed">${icon("alert", 18)}<span>${t(c.live ? "ah.trip" : "ah.maybe", { stop: esc(short(c.stop)), line: esc(c.line), time: hm(c.dep), end: hm(c.end) })}</span></p></div></li>`;
}

/** The timeline (HTML). current: the step you're at – everything before it is faded. */
export function timeline(trip, current = -1) {
  const legs = trip.legs, last = legs[legs.length - 1];
  return `<ol class="tl">${legs.map((leg, li) => (isWalk(leg) ? walkRow : rideRow)(legs, li, current < 0 ? "" : li < current ? "past" : li === current ? "now" : "") + chanceRow(trip, leg)).join("")}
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
    <p>${day ? `${esc(day)} · ` : ""}${dur(trip.minutes)} · ${changesText(trip.transfers)}${notChecked(trip) ? `<br>${t("unchecked")}` : ""}</p>`);
  put("t-list", timeline(trip, mine ? state.where?.li ?? -1 : -1));
  $("t-start").classList.toggle("other", off);
  $("t-start").querySelector("span").textContent = t(mine ? "trip.back" : off ? "trip.cancelled" : "trip.start");
  leaveLine();
}

/** Above "Start trip": when you have to go. */
function leaveLine() {
  const trip = currentTrip(), el = $("t-leave"), when = trip && trip !== liveTrip() && !isCancelled(trip) ? leaving(trip) : { is: "departed" };
  el.hidden = when.is === "departed";
  if (el.hidden) return;
  const text = when.is === "in" ? t("tr.leaveIn", { n: when.n }) : when.is === "now" ? t("tr.leaveNow") : when.is === "tight" ? countdown(trip) : leaveText(trip);
  const line = text[0].toUpperCase() + text.slice(1);
  if (el.textContent !== line) el.textContent = line;
  el.classList.toggle("late", when.is === "tight");
}

let soon = null;
/** Once you really look at a trip: does a train split, and what if you miss a tight change? One question after another. */
function lookAhead() {
  clearTimeout(soon);
  if (getView() !== "trip") return;
  soon = setTimeout(async () => {
    const trip = currentTrip(), here = () => getView() === "trip" && !document.hidden && tripKey(currentTrip() || { legs: [] }) === tripKey(trip);
    if (!trip || document.hidden || isCancelled(trip)) return;
    const redraw = () => { if (here()) renderTrip(); };
    await loadSplits(trip, redraw);
    if (here()) await loadIfMissed(currentTrip(), here, redraw);
  }, 1200);
}

export function onTimelineClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const li = +b.dataset.leg, leg = (getView() === "live" ? liveTrip() : currentTrip()).legs[li];
  if (b.dataset.act === "veh") return openVehicle(leg);
  bigMap(true);
  requestAnimationFrame(() => tapLeg(leg, li));
}

export function initJourney() {
  $("t-list").addEventListener("click", onTimelineClick);
  onView(lookAhead);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) lookAhead(); });
  setInterval(() => { if (getView() === "trip" && !document.hidden) leaveLine(); }, 15000);
  addEventListener("keydown", (e) => { // computers: back to the whole route after tapping a step
    if (e.key === "Escape" && !isPhone() && !document.querySelector("dialog[open]") && !e.target.closest?.("input,textarea,select")) untapLeg();
  });
}
