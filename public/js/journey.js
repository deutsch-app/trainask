// The step-by-step timeline of the chosen connection: walks, rides, platforms, changes.

import { $, esc, hm, dur, mins, dayLabel, changesText, isPhone } from "./util.js";
import { kindName, colorOf, isWalk, isRoad, stopWord, stopWordInline, vehiclesWord, levelText, stepTextOr, delayBadge, sign, previousRide } from "./transport.js";
import { t } from "./i18n.js";
import { state, currentTrip } from "./state.js";
import { changePace, paceCard } from "./pace.js";
import { focusLeg, showWholeRoute, setHint, flyTo } from "./map.js";
import { getSnap, setSnap } from "./sheet.js";
import { openSwitch } from "./switch.js";
import { openVehicle } from "./vehicle.js";

// ---- texts shared with guide mode ----

/** Title and subtitle for a walk: "Change to U-Bahn U4" / "Walk 4 min · go down to level -3". */
export function walkTitle(legs, li) {
  const walk = legs[li], prev = legs[li - 1], next = legs[li + 1];
  const distance = `${walk.minutes} min${walk.meters ? ` · ${walk.meters} m` : ""}`;
  if (prev && next && !isWalk(prev) && !isWalk(next)) {
    let sub = next.from && next.from !== walk.from ? t("walk.subTo", { n: walk.minutes, to: esc(next.from) }) : t("walk.sub", { n: walk.minutes });
    if (prev.toLevel != null && next.fromLevel != null && prev.toLevel !== next.fromLevel) {
      sub += " · " + t(next.fromLevel < prev.toLevel ? "walk.down" : "walk.up", { level: levelText(next.fromLevel) });
    }
    return [t("walk.change", { kind: kindName(next.mode), line: esc(next.line) }), sub];
  }
  if (next) return [t("walk.to", { to: esc(next.from || walk.to) }), distance];
  return [t("walk.dest"), distance];
}

/** Minutes left over at a change (after walking), or null if it isn't a change. */
function spareMinutes(legs, li) {
  const prev = previousRide(legs, li);
  if (isWalk(legs[li]) || prev < 0) return null;
  let walking = 0;
  for (let j = prev + 1; j < li; j++) walking += legs[j].minutes;
  return mins(legs[prev].arr, legs[li].dep) - walking;
}

/** Under a ride: pace card for tight changes, or a short note. */
function changeNote(legs, li) {
  const pace = changePace(legs, li);
  if (pace && pace.i >= 1) return paceCard(pace);
  const spare = spareMinutes(legs, li);
  if (spare == null) return "";
  if (spare <= 2) return `<div class="warn">${t("change.tight", { n: Math.max(spare, 0) })}</div>`;
  if (spare >= 20) return `<div class="small" style="margin-top:6px">${t("change.spare", { n: spare })}</div>`;
  return "";
}

// ---- cards ----

function stepRail(leg, li, ctx, lineStyle) {
  return `<div class="st${ctx.animate ? " anim" : ""}" style="--d:${li * 60}ms">
    <div class="rail"><div class="time">${hm(leg.dep)}</div><div class="line${lineStyle ? "" : " w"}"${lineStyle ? ` style="${lineStyle}"` : ""}></div></div>`;
}
const cardClass = (li, ctx) => `card${state.activeLeg === li ? " on" : ""}${ctx.flash.includes(li) ? " flash" : ""}`;

function walkCard(legs, li, ctx) {
  const walk = legs[li], next = legs[li + 1], open = state.activeLeg === li;
  const [title, sub] = walkTitle(legs, li);
  const steps = walk.steps.filter((s) => s.dir || s.street);

  const target = next?.track ? `<div class="where">${sign(stopWord(next), next.track)}<p>${t("walk.headFor")} <b>${stopWordInline(next)} ${esc(next.track)}</b>` +
    `${next.fromLevel ? `, ${levelText(next.fromLevel)}` : ""}` +
    `${isRoad(next) ? ` – ${t("walk.side", { vehicles: vehiclesWord(next) })} <b>${esc(next.headsign)}</b>` : ""}.</p></div>` : "";

  const directions = open && steps.length ? `<ol class="steps">${steps.map((s) => {
    const floors = s.toLevel != null && s.fromLevel != null && s.toLevel !== s.fromLevel ? ` → ${levelText(s.toLevel)}` : "";
    return `<li>${esc(stepTextOr(s.dir))}${s.street ? ` – ${esc(s.street)}` : ""}${s.meters ? ` <span class="small">${s.meters} m</span>` : ""}${floors}</li>`;
  }).join("")}</ol>` : "";

  const osmLink = walk.fromPos && walk.toPos
    ? `<a href="https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${walk.fromPos.join("%2C")}%3B${walk.toPos.join("%2C")}" target="_blank" rel="noopener">${t("walk.osm")}</a>` : "";

  return `${stepRail(walk, li, ctx)}
    <div class="${cardClass(li, ctx)}" data-leg="${li}">
      <div class="top"><span class="pill w">🚶 ${walk.minutes} min</span></div>
      <h3 style="margin-top:8px">${title}</h3><div class="sub">${sub}</div>${target}${directions}
      <div class="acts"><button type="button" data-act="walk" data-leg="${li}">${t("walk.showMap")}</button>${osmLink}
        ${!open && steps.length ? `<button type="button" data-leg="${li}">${t("walk.steps", { n: steps.length })}</button>` : ""}</div>
    </div></div>`;
}

function rideCard(legs, li, ctx) {
  const ride = legs[li], open = state.activeLeg === li, kind = kindName(ride.mode);
  const changed = ride.trackPlanned && ride.trackPlanned !== ride.track ? ` <span class="chg">${t("ride.changed", { track: esc(ride.trackPlanned) })}</span>` : "";
  const towards = esc(ride.headsign || ride.to);
  const where = isRoad(ride)
    ? `<p>${t("ride.roadSide", { vehicles: vehiclesWord(ride), to: towards, changed })}</p>`
    : `<p>${t("ride.board", { kind, to: towards })}${ride.fromLevel ? ` · ${levelText(ride.fromLevel)}` : ""}.${changed}</p>`;

  const stops = open && ride.stops.length ? `<ol class="stops">${ride.stops.map((s, si) =>
    `<li data-stop="${li}:${si}"><b>${hm(s.time)}</b><i style="border-color:${colorOf(ride.mode)}"></i><span>${esc(s.name)}${ride.realTime ? delayBadge(s.time, s.planned) : ""}</span></li>`).join("")}</ol>` : "";

  return `${stepRail(ride, li, ctx, `background:${colorOf(ride.mode)}`)}
    <div class="${cardClass(li, ctx)}" data-leg="${li}">
      <div class="top"><span class="pill" style="background:${colorOf(ride.mode)}">${esc(ride.line)}</span>
        <span class="small">${esc(kind)} · ${dur(ride.minutes)}</span>
        ${ride.realTime ? `<span class="small">${delayBadge(ride.dep, ride.depPlanned)}</span>` : ""}
        ${ride.cancelled ? `<span class="late">${t("ride.cancelled")}</span>` : ""}</div>
      <h3 style="margin-top:8px">${esc(ride.from)}</h3>
      <div class="where">${ride.track ? sign(stopWord(ride), ride.track) : ""}${where}</div>
      ${changeNote(legs, li)}
      ${stops}
      <div class="sub" style="margin-top:8px">${t("ride.getOff", { to: esc(ride.to), time: hm(ride.arr) })}${ride.realTime ? delayBadge(ride.arr, ride.arrPlanned) : ""}${ride.toTrack ? ` · ${stopWordInline(ride)} ${esc(ride.toTrack)}` : ""}</div>
      <div class="acts"><button type="button" data-act="board" data-leg="${li}">${t("ride.where")}</button>
        ${ride.tripId ? `<button type="button" data-act="veh" data-leg="${li}">${t("veh.btn")}</button>` : ""}
        <button type="button" data-act="switch" data-leg="${li}">${t("switch.btn", { kind: kind })}</button>
        ${!open && ride.stops.length ? `<button type="button" data-leg="${li}">${t("ride.stops", { n: ride.stops.length })}</button>` : ""}</div>
    </div></div>`;
}

// ---- header + whole timeline ----

function renderHeader(trip) {
  const u = state.lastUnderstood, day = dayLabel(trip.start);
  if (u?.arriveBy && u.time) {
    const early = mins(trip.end, u.time);
    const vs = early > 0 ? ` · ${t("head.early", { n: early })}` : early < 0 ? ` · <span class="late">${t("head.late", { n: -early })}</span>` : "";
    $("jtitle").innerHTML = `${t("head.by", { time: hm(u.time) })}${dayLabel(u.time) ? " " + esc(dayLabel(u.time)) : ""}<br>` +
      `<span style="font-size:15px;font-weight:500">${t("head.leaveArrive", { dep: hm(trip.start), arr: hm(trip.end) })}${vs}</span>`;
  } else {
    $("jtitle").textContent = `${day ? day[0].toUpperCase() + day.slice(1) + " · " : ""}${hm(trip.start)} → ${hm(trip.end)}`;
  }
  $("jsub").textContent = `${dur(trip.minutes)} · ${changesText(trip.transfers)} · ${t("head.tap")}`;
}

/**
 * Draw the timeline.
 * @param {object} options  fresh: play the slide-in animation; flash: leg indexes that just changed (live update)
 */
export function renderJourney({ fresh = false, flash = [] } = {}) {
  const trip = currentTrip();
  const ctx = { animate: fresh, flash };
  trip.legs.forEach((leg, li) => { if (!leg.dep) leg.dep = li === 0 ? trip.start : trip.legs[li - 1].arr; }); // walks may come without a time
  renderHeader(trip);
  const last = trip.legs[trip.legs.length - 1];
  $("tl").innerHTML = trip.legs.map((leg, li) => (isWalk(leg) ? walkCard : rideCard)(trip.legs, li, ctx)).join("") +
    `<div class="arrive"><div class="time" style="font-weight:800">${hm(trip.end)}</div>
      <div class="card"><h3>🏁 ${t("arrived")}</h3><div class="sub" style="color:inherit;opacity:.75">${esc(last.to)}</div></div></div>`;
  $("journey").hidden = false;
}

/** Highlight a step (tap again to un-highlight). fromMap: the user tapped the route on the map. */
export function selectLeg(li, fromMap = false) {
  state.activeLeg = state.activeLeg === li && !fromMap ? null : li;
  renderJourney();
  if (state.activeLeg == null) return showWholeRoute();

  if (isPhone() && (getSnap() === "full" || fromMap)) setSnap("half");
  const leg = currentTrip().legs[li];
  focusLeg(leg, li, isWalk(leg) ? "walk" : "path");
  setHint(isWalk(leg) ? walkTitle(currentTrip().legs, li)[0] : `<b>${esc(leg.line)}</b> ${esc(leg.from)} → ${esc(leg.to)}`);
  if (fromMap) document.querySelector(`.card[data-leg="${li}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

function onTimelineClick(e) {
  if (e.target.closest("a")) return; // normal links
  const legs = currentTrip().legs;
  const lowerSheet = () => { if (isPhone() && getSnap() === "full") setSnap("half"); };

  const stop = e.target.closest("[data-stop]");
  if (stop) {
    const [li, si] = stop.dataset.stop.split(":").map(Number);
    const s = legs[li].stops[si];
    lowerSheet();
    if (s.pos) { flyTo(s.pos, 17); setHint(`${esc(s.name)} · ${hm(s.time)}`); }
    return;
  }

  const action = e.target.closest("[data-act]");
  if (action) {
    const li = +action.dataset.leg, leg = legs[li];
    if (action.dataset.act === "switch") return openSwitch(li);
    if (action.dataset.act === "veh") return openVehicle(leg);
    lowerSheet();
    focusLeg(leg, li, action.dataset.act);
    setHint(action.dataset.act === "board"
      ? `${t("hint.board", { line: esc(leg.line), to: esc(leg.headsign || leg.to) })}${leg.track ? ` · ${stopWord(leg)} ${esc(leg.track)}` : ""}`
      : walkTitle(legs, li)[0]);
    return;
  }

  const target = e.target.closest("button[data-leg]") || e.target.closest(".card[data-leg]");
  if (target) selectLeg(+target.dataset.leg);
}

export function initJourney() {
  $("tl").addEventListener("click", onTimelineClick);
}
