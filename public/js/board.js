// THE BOARD: the big display during a trip, made like the one above a station platform.
// It answers one question at a time. Only builds HTML; ride.js decides when to redraw it.

import { esc, hm, dur, mins, metersBetween, short, towards, lateLook, changesText } from "./util.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { trackText, isWalk, isRoad, lineBadge, stopWord, stopWordInline, lateBy, previousRide, trackMoved } from "./transport.js";
import { PACES, changePace, walkSpeed } from "./pace.js";
import { createChase } from "./chase.js";
import { state } from "./state.js";
import { goalName, cancelText } from "./journey.js";
import { firstRide } from "./results.js";
import { pastStop } from "./live.js";
import { metersToPath } from "./tracker.js";
import { now, clockRate } from "./clock.js";
import { flaps } from "./flip.js";
import { railTrain, span, stopStrip } from "./rails.js";
import { mayClaim } from "./rights.js";
import { wayAhead, chanceNow } from "./ahead.js";

const DETOUR = 1.3; // real paths are ~30% longer than a straight line
const RIDING = ["onboard", "alight"];

const top = (ride, right = "") => `<div class="b-top">${lineBadge(ride)}<span class="b-to">${esc(short(towards(ride)))}</span><span class="b-time">${right}</span></div>`;
/** The real time; when late, the planned one small and crossed out above it. */
const realTime = (actual, planned, before = "") => (planned && mins(planned, actual) > 0 ? `<s class="was">${hm(planned)}</s> ${before}<em class="${lateLook(mins(planned, actual))}" data-flip="time">${flaps(hm(actual))}</em>` : `${before}<span data-flip="time">${flaps(hm(actual))}</span>`);
const depTime = (ride) => realTime(ride.dep, ride.depPlanned);
const fact = (big, unit, label) => `<div class="b-fact"><p class="b-num"><b data-flip="num">${flaps(big)}</b>${unit ? `<span>${unit}</span>` : ""}</p><p class="b-label">${label}</p></div>`;
const plat = (label, value, note = "") => (value ? `<div class="b-plat"><small>${esc(label)}</small><b data-flip="plat">${flaps(value)}</b>${note ? `<small class="new">${esc(note)}</small>` : ""}</div>` : "");
const strip = (ic, html, cls = "") => `<p class="b-strip ${cls}">${icon(ic, 22)}<span>${html}</span></p>`;
/** The stop in big letters. Long German words get smaller letters and a hyphen, never a cut in the middle. */
const stopName = (name) => `<p class="b-stop${/[^\s-]{13}/.test(name) ? " long" : ""}" lang="de">${esc(name)}</p>`;
const button = (act, label, cls = "main") => `<button type="button" class="b-btn ${cls}" data-do="${act}">${label}</button>`;
const sign = (ride) => plat(stopWord(ride), trackText(ride.track), trackMoved(ride) ? t("new") : "");
/** This train is divided on the way, and part of it goes somewhere else: until that stop is behind you (HTML, or ""). */
export function splitStrip(ride, where) {
  if (!ride.split?.at) return "";
  const riding = RIDING.includes(where.state), ahead = (ride.stops || []).slice(where.next ? ride.stops.findIndex((s) => s.name === where.next.name) : Infinity);
  if (riding && !ahead.some((s) => s.name === ride.split.at)) return "";
  return strip("split", t("b.split", { at: esc(short(ride.split.at)), to: esc(short(ride.split.to)) }), "warn split");
}
/** Buses only stop if someone wants to get off. Not before the bus has left the stop in front of yours (HTML, or ""). */
export const pressStop = (ride, where) => (ride.mode === "BUS" && where.stopsLeft === 1 && where.clear !== false && !where.ask && !where.doubt && !where.offRoute ? strip("bell", t("b.pressStop"), "stop") : "");
/** What went wrong with a ride: cancelled, or the change to it no longer works. */
export const trouble = (ride) => (ride.cancelled ? cancelText(ride) : t("b.changeBroken", { line: ride.line }));

/** Minutes left as a big number, or the clock time when it's more than an hour. */
function until(iso, label, labelAt, soon = t("b.leaving")) {
  const s = (Date.parse(iso) - now()) / 1000, m = Math.floor(s / 60);
  if (m >= 60) return fact(hm(iso), "", labelAt);
  return s < 60 ? fact(t("b.now"), "", soon) : fact(m, "min", label);
}

function nextRide(legs, li) {
  for (let i = li + 1; i < legs.length; i++) if (!isWalk(legs[i])) return legs[i];
  return null;
}

const awayFrom = (ride) => (state.pos && ride.fromPos ? metersBetween([state.pos.lat, state.pos.lon], ride.fromPos) : null);
/**
 * Are you really where you should wait? Close to the boarding point and not walking; for trains anywhere along the
 * platform counts (the front car can be 200 m from the station's point). Stays true until you walk well away.
 */
export function atSpot(ride, where) {
  const away = awayFrom(ride), key = ride.tripId || ride.line;
  if (away == null) { state.spot = null; return false; }
  const blur = Math.min(60, state.accuracy || 0);
  if (state.spot === key && away < 300) return true;
  const walking = ["walk", "run"].includes(where.movedAs);
  const platform = !isRoad(ride) && away < 250 && metersToPath([state.pos.lat, state.pos.lon], ride.path || []) < 25 + blur / 2;
  const there = !walking && (away < 60 + blur || platform);
  state.spot = there ? key : null;
  return there;
}
const placeOf = (ride) => `<strong>${ride.track ? `${esc(stopWord(ride))} ${esc(trackText(ride.track))}` : esc(ride.from)}</strong>`;
/** "Platform 6, 250 m ahead" / "Darmstadt Hbf, 250 m ahead". */
function notThere(ride) {
  const away = awayFrom(ride), place = placeOf(ride);
  return away == null ? place : t("b.ahead", { place, m: Math.max(10, Math.round((away * DETOUR) / 10) * 10) });
}

/** Waiting: how long, which platform, and whether you're in the right place. */
function waiting(ride, where) {
  return ["blue", top(ride, depTime(ride)) + `<div class="b-main">${until(ride.dep, t("b.untilLeaves"), t("b.leavesAt"))}${sign(ride)}</div>`
    + (!atSpot(ride, where) ? strip("walk", notThere(ride)) : (Date.parse(ride.dep) - now()) < 60_000 ? strip("go", `<strong>${t("b.getOn")}</strong>`, "warn") : isRoad(ride) ? strip("check", t("b.rightStop", { to: esc(ride.headsign || ride.to) }))
      : strip("pin", `${t("al.sayStation")} ${t(ride.track ? "al.checkTrack" : "al.checkSign", { track: `<strong>${esc(trackText(ride.track))}</strong>` })}`)) + splitStrip(ride, where)]; // GPS can't tell two platforms apart: never "right place"
}

const chase = createChase();
let gaveUp = "";  // the ride that can't be made any more: the advice stays when its time has come, you're still on the way

/** Running after it only hurts: say so, and show the way that works. i: the pace it would take (4 = none will do). */
function hopeless(ride, i) {
  return ["blue", top(ride, depTime(ride)) + lead(t(i === 4 ? "run.calm" : "run.calmWalk", { line: esc(ride.line) })) + other(state.alt)
    + (i === 4 ? `<p class="b-gps">${t("b.mayBeLate")}</p>` : "")
    + (state.moreTime || Date.parse(ride.dep) < now() ? "" : `<div class="b-acts">${button("run-try", t("run.try"), "ghost")}</div>`), { calm: true }];
}
/** Its time has come and you're still far away: no question whether you're on it. */
const tooFar = (ride, where) => where.state === "heading" && gaveUp === (ride.tripId || ride.line) && where.movedAs !== "vehicle" && Date.parse(ride.dep) <= now() && awayFrom(ride) > 300;

function heading(ride, legs, where) {
  if (atSpot(ride, where)) return waiting(ride, where); // already there: no "run", also not in the front car far from the stop's point
  if (tooFar(ride, where)) return hopeless(ride, 4);
  const li = where.li, secs = (Date.parse(ride.dep) - now()) / 1000, stop = esc(ride.from);
  const straight = state.pos && ride.fromPos ? metersBetween([state.pos.lat, state.pos.lon], ride.fromPos) : null;
  const near = straight != null && straight < 5000;
  const meters = near ? Math.round((straight * DETOUR) / 10) * 10 : null;
  const walkSecs = near ? meters / walkSpeed() : li > 0 && isWalk(legs[li - 1]) ? legs[li - 1].minutes * 60 : 0;
  const moving = ["walk", "run", "vehicle"].includes(where.movedAs);
  if (previousRide(legs, li) < 0 && !moving && secs - walkSecs - 60 >= 60) { // still at home: when do I have to go?
    const leave = new Date(Date.parse(ride.dep) - (walkSecs + 60) * 1000).toISOString();
    return ["blue", top(ride, depTime(ride)) + `<div class="b-main">${until(leave, t("b.leaveIn"), t("b.leaveAt"), t("b.leaveAt"))}${sign(ride)}</div>`
      + strip("walk", t("b.walkTo", { stop, n: Math.max(1, Math.round(walkSecs / 60)) }))];
  }
  let line = strip("walk", stop);
  const blur = state.accuracy || 0, rough = blur > Math.max(120, meters * 0.6);  // useless: not even a distance
  const vague = blur > 50 || !state.lastFix || now() - state.lastFix.t > 15_000 * Math.max(1, clockRate() / 10); // good for a distance, not for a speed
  const gone = !state.lastFix || now() - state.lastFix.t > 60_000 * Math.max(1, clockRate() / 10); // underground: you may be at the platform long ago
  if (gone) line = strip("walk", t("b.noGps", { place: `<strong>${ride.track ? `${esc(stopWordInline(ride))} ${esc(trackText(ride.track))}` : stop}</strong>` }));
  else if (near && secs > 0 && where.movedAs === "vehicle") line = strip("walk", t("b.toGo", { m: meters, stop })); // still in the bus or car
  else if (near && secs > 0 && rough) line = strip("walk", placeOf(ride)); // somewhere within half a kilometre: no distance, and never "hardly possible"
  else if (near && secs > 0) {
    const key = ride.tripId || ride.line;
    const c = chase.update({ key, meters, secs, speed: state.mySpeed, at: now(), vague, norun: state.norun || state.moreTime, force: state.tryRun === key && !state.moreTime });
    c.norun = state.norun;
    // a rough position: you may be much closer than it looks, then nobody can say "hardly possible"
    if (c.calm && blur > 50 && (Math.max(0, straight - blur) * DETOUR) / Math.max(1, secs - 20) < (state.moreTime || state.norun ? 1.3 : 2.8)) c.calm = false, c.i = 0, c.unsure = true;
    gaveUp = c.calm ? key : "";
    if (c.calm) return hopeless(ride, c.i);
    if (c.unsure) line = strip("walk", placeOf(ride));
    else if (c.i > 0 && !state.moreTime) { // "more time": a line of text, no race
      const place = ride.track ? `${stopWordInline(ride)} ${trackText(ride.track)}` : ride.from.replace(/,? ?Hauptbahnhof/, " Hbf");
      return ["run", top(ride, depTime(ride)), { ...c, key, place, sign: trackText(ride.track).match(/^\w{1,3}(?=\s|$)/)?.[0] || "" }];
    }
    line = strip(PACES[c.i].icon, `<strong>${PACES[c.i].label}</strong> ${t("b.toGo", { m: meters, stop })}`, c.i >= 2 ? "warn" : "");
  }
  return ["blue", top(ride, depTime(ride)) + `<div class="b-main">${until(ride.dep, t("b.untilLeaves"), t("b.leavesAt"))}${sign(ride)}</div>` + line];
}

/** Every stop of your ride for the strip, with the best known times: where you got on, those in between, yours. */
const calls = (ride) => [{ name: ride.from, dep: ride.dep }, ...(ride.stops || []).filter((s) => !s.cancelled && s.time).map((s) => ({ name: s.name, arr: s.time, dep: s.time })), { name: ride.to, arr: ride.arr, yours: true }];

/** What the app isn't sure about, as a friendly question (HTML, or ""). */
function question(ride, where) {
  if (where.offRoute) return strip("alert", t("b.offRoute"), "warn");
  if (where.doubt) return `<p class="b-label">${t(where.doubt.stop ? "ms.skipped" : "ms.early", { line: esc(ride.line), stop: esc(where.doubt.stop || "") })}</p><div class="b-acts two slim">${button("aboard", t("b.yesOn"))}${button("notmine", t("al.notMine"), "ghost")}</div>`;
  return where.ask ? `<p class="b-label">${t("b.areYouOn", { line: esc(ride.line) })}</p><div class="b-acts two slim">${button("aboard", t("b.yesOn"))}${button("missed", t("b.noMissed"), "ghost")}</div>` : "";
}

function onboard(ride, where) {
  const n = where.stopsLeft || 1, left = Math.round((Date.parse(ride.arr) - now()) / 60000);
  const all = Math.max(n, (ride.stops || []).filter((s) => !s.cancelled).length + 1), done = all - n;
  const late = ride.measured ? `<p class="b-gps">${icon("pin", 18)}${t("ms.late", { n: ride.measured })}</p>` : "";
  const mark = question(ride, where)
    || (where.next && n > 1 ? strip("go", `${t("b.next")} <strong>${esc(where.next.name)}</strong> ${hm(where.next.time)}`)
    : left > 5 ? strip("exit", `<strong>${t("b.nextIn", { n: left })}</strong>`)
    : strip("exit", `<strong>${t("b.nextIsYours")}</strong>`, "warn"));
  return ["blue", top(ride, realTime(ride.arr, ride.arrPlanned, `${t("arr")} `))
    + `<div class="b-main">${fact(n, t("b.stops", { n }), t("b.getOffAt", { stop: `<strong>${esc(ride.to)}</strong>` }))}${plat("min", String(Math.max(0, left)))}</div>`
    + `<div class="b-ride" role="img" aria-label="${esc(t("b.progress", { a: done, b: all }))}">${stopStrip({ ride, stops: calls(ride) })}</div>` + late + mark + splitStrip(ride, where)];
}

/** The change after ride `li`, before you get there: platform, minutes, metres, floors, pace (HTML). */
function changeCard(legs, li, risk) {
  const at = legs.findIndex((l, i) => i > li && !isWalk(l)), next = legs[at];
  if (!next) return strip("flag", t("b.lastRide"));
  const p = changePace(legs, at), spare = Math.max(0, mins(legs[li].arr, next.dep));
  const cell = (big, small, cls = "") => `<div class="${cls}"><dd>${big}</dd><dt>${small}</dt></div>`;
  const track = trackText(next.track);
  return `<div class="g-card"><p class="g-next"><span>${t("b.then")}</span>${lineBadge(next)}<b>${hm(next.dep)}</b><span class="g-to">${esc(short(towards(next)))}</span></p>
    <dl class="g-facts">${cell(track ? esc(track) : "?", esc(stopWord(next)) + (track && trackMoved(next) ? ` <em>${t("new")}</em>` : ""), "g-plat")}${cell(`${spare}<small> min</small>`, t("al.time"))}${cell(`~${Math.round(p.meters / 10) * 10}<small> m</small>`, t("al.way"))}${p.floors ? cell(p.floors, t(p.floors === 1 ? "al.floor" : "al.floors")) : ""}</dl>
    <p class="g-pace p${p.i}">${icon(risk ? "alert" : p.icon, 22)}<span>${risk ? t("ms.atRisk", { line: esc(next.line) }) : `<b>${p.label}</b>${track ? "" : `. ${t("al.checkSign")}`}`}</span></p></div>`;
}

/** Your stop is a few minutes away: a calm countdown and what comes after it. */
function ready(ride, legs, li, where) {
  const s = (Date.parse(ride.arr) - now()) / 1000, m = Math.max(0, Math.ceil(s / 60));
  return ["blue ready", top(ride, realTime(ride.arr, ride.arrPlanned, `${t("arr")} `))
    + `<div class="g-hero"><div class="g-ring"><i></i><i></i><b data-flip="num">${flaps(m > 0 ? String(m) : t("b.now"))}</b>${m > 0 ? "<span>min</span>" : ""}</div>
      <div class="g-what"><p class="g-word">${t("al.ready")}</p>${stopName(short(ride.to))}${ride.measured ? `<p class="b-gps">${icon("pin", 18)}${t("ms.late", { n: ride.measured })}</p>` : ""}</div></div>` + question(ride, where) + pressStop(ride, where) + splitStrip(ride, where) + changeCard(legs, li, where.risk)];
}

/** Your train leaves from somewhere else now. Stays until you say you're there, or you're on the train. */
function movedBoard(ride, moved, leaving) {
  const word = esc(stopWord(ride));
  return ["red moved", top(ride, depTime(ride))
    + `<p class="b-label big">${t("al.moved", { word: esc(stopWordInline(ride)), to: esc(moved.to), from: esc(moved.from) })}</p>
    <div class="m-signs"><div class="b-plat m-old"><small>${word}</small><b>${esc(moved.from)}</b></div>${icon("go", 34)}<div class="b-plat m-new"><small>${word}</small><b>${esc(moved.to)}</b></div>${until(ride.dep, t("b.untilLeaves"), t("b.leavesAt"))}</div>
    <div class="b-acts">${button("there", t("al.there"))}${leaving ? button("aboard", t("b.imOn"), "ghost") : ""}</div>`];
}

function alight(ride, legs, li, bad, where) {
  const next = nextRide(legs, li), left = Math.round((Date.parse(ride.arr) - now()) / 60000);
  return ["yellow", `<div class="b-top">${lineBadge(ride)}<span class="b-to">${left > 0 ? t("b.inMin", { n: left }) : t("b.now")}</span></div>
    <div class="b-main"><div class="b-fact"><p class="b-label big">${t("b.getOff")}</p>${stopName(ride.to)}</div></div>`
    + question(ride, where) + pressStop(ride, where)
    + (bad >= 0 ? strip("alert", esc(trouble(legs[bad]))) : next ? strip("swap", `${t("b.then")} ${lineBadge(next)} <strong>${hm(next.dep)}</strong>${next.track ? `, ${stopWordInline(next)} <strong>${esc(trackText(next.track))}</strong>${trackMoved(next) ? ` (${t("new")})` : ""}` : ` ${esc(short(towards(next)))}`}`) : strip("flag", t("b.lastRide")))];
}

/** What the way round costs you, first and big; what happened right below it. */
function lead(why) {
  const next = state.alt?.trips?.[0], end = state.live && state.run?.trips[state.run.sel]?.end;
  if (!next || !end) return `<p class="b-label big">${why}</p>`;
  const n = mins(end, next.end);
  return `<p class="b-label big b-cost">${n <= 0 ? t("b.arrives", { time: hm(next.end) }) : t(n > 20 ? "fin.costMore" : "fin.cost", { n })}</p><p class="b-label">${why}</p>`;
}

/** The planned arrival of a trip, before any delay. */
export function plannedEnd(trip) {
  const last = trip.legs.findLast((l) => !isWalk(l));
  return last?.arrPlanned ? new Date(Date.parse(trip.end) - (Date.parse(last.arr) - Date.parse(last.arrPlanned))).toISOString() : trip.end;
}

/** When you arrived: measured by GPS, if that is later than the live times. */
export const arrivedAt = (trip) => (state.reached > trip.end ? state.reached : trip.end);
/** You're there: your train at the buffer stop, when you arrived, and how that compares with the plan you started with. */
function arrived(trip) {
  const go = state.promise, end = arrivedAt(trip);
  const plan = go?.planned || plannedEnd(trip), n = mins(plan, end), rides = trip.legs.filter((l) => !isWalk(l));
  const stations = rides.reduce((sum, l) => sum + (l.stops || []).filter((s) => !s.cancelled).length + 1, 0);
  const verdict = n === 0 ? t("fin.onTime") : t(n < 0 ? "fin.early" : "fin.late", { n: Math.abs(n) });
  return ["white done", `<div class="d-scene" aria-hidden="true"><span class="d-train"><i></i><i></i><i></i></span><span class="d-stop"></span></div>
    <p class="b-label">${t("b.done")}</p><p class="b-stop">${esc(goalName(trip.legs.at(-1)))}</p>
    <p class="d-time" data-plan="${hm(plan)}">${flaps(hm(end))}</p><p class="b-label d-say ${n < 0 ? "ok" : lateLook(n)}">${verdict}</p>
    ${mayClaim(go, end) ? `<button type="button" class="d-claim" data-do="claim"><span>${t("mb.btn")}</span>${icon("right", 20)}</button>` : ""}
    <p class="d-facts">${[dur(Math.max(1, mins(go?.start || trip.start, end))), t("fin.stations", { n: stations }), changesText(Math.max(0, rides.length - 1))].map((x) => `<span>${esc(x)}</span>`).join("")}</p>
    <div class="b-acts">${button("end", t("b.finish"))}</div>`];
}

/** "Take the RE60 at 15:12" from what's already loaded. */
function other(alt) {
  if (alt?.loading) return strip("clock", t("b.searching"));
  const trip = alt?.trips?.[0];
  if (!trip) return (alt?.error || alt?.errorKey ? strip("alert", esc(alt.errorKey ? t(alt.errorKey) : alt.error)) : "") + `<div class="b-acts">${button("alt", t("b.findOther"))}</div>`;
  const ride = trip.legs.slice(alt.keep || 0).find((l) => !isWalk(l)) || firstRide(trip);
  return `<div class="b-alt">${lineBadge(ride)}<span><b>${hm(ride.dep)}</b> ${esc(ride.from)}${ride.track ? `, ${stopWordInline(ride)} ${esc(trackText(ride.track))}` : ""}<small>${t("b.arrives", { time: hm(trip.end) })}</small></span></div>
    <div class="b-acts">${button("take", t("b.take", { line: esc(ride.line), time: hm(ride.dep) }))}</div>`;
}

/** "Catch up with the 8?": the bus that overtakes it, what you get there, and what happens if it's gone (HTML). */
function catchUp(way, ride) {
  const c = way.chance, first = way.legs[0], next = way.legs.slice(1).find((l) => !isWalk(l)), wait = state.alt?.trips?.[0], later = wait && firstRide(wait);
  return `<p class="b-label big">${t("ah.title", { line: esc(ride.line) })}</p>
    <div class="b-alt">${lineBadge(first)}<span><b>${hm(first.dep)}</b> ${esc(short(towards(first)))}${first.track ? `, ${stopWordInline(first)} ${esc(trackText(first.track))}` : ""}<small>${esc(t(c.live ? "ah.then" : "ah.maybe", { stop: short(c.stop), line: c.line, time: hm(c.dep) }))}</small></span></div>
    <div class="b-acts stick">${button("ahead", t("b.take", { line: esc(first.line), time: hm(first.dep) }))}</div>`
    + strip("clock", t("ah.safe", { line: lineBadge(next), time: hm(next.dep), end: hm(way.end) }))
    + (later ? `<div class="b-acts">${button("take", t("ah.wait", { line: esc(later.line), time: hm(later.dep) }), "ghost")}</div>` : "");
}
/** On the way there: what may still stand at your change. */
const chanceStrip = (trip, where) => { const c = chanceNow(trip, where); return c?.where === "riding" ? strip("swap", t(c.live ? "ah.ride" : "ah.maybe", { stop: esc(short(c.stop)), line: lineBadge(c), time: hm(c.dep) })) : ""; };
/** You've arrived at the change: is it there? The safe ride is one line below. */
function lookFor(c, ride, end, broken, inside) {
  const coming = c.live && Date.parse(c.dep) - now() > 60_000;
  return ["blue", top(c, depTime(c)) + `<div class="b-main"><p class="b-label big">${t(coming ? "ah.comes" : "ah.look", { line: esc(c.line), time: hm(c.dep) })}${inside ? `<small class="b-due">${t("ah.out", { stop: esc(short(inside.to)) })}</small>` : ""}${c.live ? "" : `<small class="b-due">${t("ah.due", { time: hm(c.dep) })}</small>`}</p>${sign(c)}</div>
    <div class="b-acts two stick">${button("caught", t("b.yesOn"))}${button("notthere", t("ah.no"), "ghost")}</div>`
    + (broken ? other(state.alt) : strip("clock", t("ah.safe", { line: lineBadge(ride), time: hm(ride.dep), end: hm(end) }) + (ride.track ? `, ${stopWordInline(ride)} ${esc(trackText(ride.track))}` : "")))];
}

/** Your platform as a track with your train gliding in, during the last minutes before you board (HTML, or ""). */
export function trackFor(trip, where, bad, run) {
  const way = (bad >= 0 && where.state !== "alight") || where.state === "missed" || run?.calm || pastStop(where) ? state.alt?.trips?.[0] : null; // the train that gets you there instead
  if (way) {
    const next = way.legs.slice(state.alt.keep || 0).find((l) => !isWalk(l)), wait = next && (Date.parse(next.dep) - now()) / 60000;
    return wait > -0.4 && wait <= span() ? `<div class="b-track"><span class="rail">${railTrain(next)}</span></div>` : "";
  }
  const ride = trip.legs[where.li], left = ride && (Date.parse(ride.dep) - now()) / 60000;
  if (bad >= 0 || where.ask || !["heading", "atStop", "boarding"].includes(where.state) || left > span() || left < -0.4) return "";
  return `<div class="b-track"><span class="rail">${railTrain(ride)}</span></div>`;
}

/** Metres left on foot after the last ride (0 = you're there, or nothing to walk). */
export function lastMetres(trip) {
  const last = trip.legs[trip.legs.length - 1];
  const far = isWalk(last) && last.minutes > 0 && state.pos && last.toPos ? metersBetween([state.pos.lat, state.pos.lon], last.toPos) : 0;
  return far > 80 && far < 5000 ? far : 0;
}

/**
 * The board for a moment of the trip.
 * @param {number} bad  the ride that is cancelled or can't be reached any more, or -1
 * @returns {[string, string, object?]} its colour ("blue" | "yellow" | "red" | "white" | "run"), its HTML, and when you're late the dash (run.js)
 */
export function boardFor(trip, where, bad) {
  const out = whichBoard(trip, where, bad);
  if (where.ringing) out[1] += `<div class="b-acts">${button("awake", t("al.awake"))}</div>`; // "Wake me" repeats until you tap
  return out;
}

const withChance = ([color, html, run], trip, where) => [color, html + chanceStrip(trip, where), run];

function whichBoard(trip, where, bad) {
  const legs = trip.legs, ride = legs[where.li], last = legs[legs.length - 1];
  if (where.state === "done" || !ride) {
    const far = state.arrived ? 0 : lastMetres(trip);
    if (far) {
      return ["blue", `<div class="b-top"><span class="b-to">${t("b.lastWalk")}</span></div><div class="b-main">${fact(Math.max(1, Math.round((far * DETOUR) / 75)), "min", esc(goalName(last)))}</div>`
        + strip("walk", t("b.toGoShort", { m: Math.round((far * DETOUR) / 10) * 10 }))];
    }
    return arrived(trip);
  }
  if (pastStop(where)) return ["blue", top(ride) + lead(t("b.past", { stop: esc(ride.to) })) + other(state.alt)];
  const chance = chanceNow(trip, where);
  if (chance?.where === "there") return lookFor(chance, legs[chance.li], trip.end, bad === chance.li, RIDING.includes(where.state) ? ride : null);
  if (where.state === "onboard" && where.stage === "off") return alight(ride, legs, where.li, bad, where);   // nothing is more urgent
  if (bad >= 0 && where.state !== "alight" && where.state !== "missed") {
    const broken = legs[bad], keep = RIDING.includes(where.state) ? ride : null;
    return ["red", top(broken, `<s>${hm(broken.depPlanned || broken.dep)}</s>`)
      + lead(esc(trouble(broken)))
      + (keep ? strip("train", t("b.stay", { stop: esc(keep.to), time: hm(keep.arr) })) : broken !== ride ? strip("walk", t("b.first", { line: lineBadge(ride), time: hm(ride.dep) }) + (ride.track ? `, ${stopWordInline(ride)} <strong>${esc(trackText(ride.track))}</strong>` : "")) : "") // a later ride broke: the first one still counts
      + other(state.alt)];
  }
  if (where.moved && where.moved.li === where.li && !where.ask && (["atStop", "boarding"].includes(where.state) || (where.state === "heading" && atSpot(ride, where)))) return movedBoard(ride, where.moved, where.state === "boarding");
  if (where.waits) { // "No" to "Are you on it?" at the stop, and nobody knows where it is
    return ["blue", top(ride, depTime(ride)) + `<p class="b-label big">${t("b.waits", { line: esc(ride.line) })}</p>
      <div class="b-acts two">${button("aboard", t("b.imOn"))}${button("gone", t("b.gone"), "ghost")}</div>`
      + (ride.track ? strip("pin", `${esc(stopWord(ride))} <strong>${esc(trackText(ride.track))}</strong>`) : "")];
  }
  if (where.ask && !RIDING.includes(where.state) && where.state !== "missed" && !tooFar(ride, where)) {
    return ["blue", top(ride, depTime(ride)) + `<p class="b-label big">${t("b.areYouOn", { line: esc(ride.line) })}</p>
      <div class="b-acts two">${button("aboard", t("b.yesOn"))}${button("missed", t("b.noMissed"), "ghost")}</div>`
      + strip("clock", [ride.track && `${esc(stopWord(ride))} <strong>${esc(trackText(ride.track))}</strong>`, lateBy(ride) ? t("b.lateNow", { n: lateBy(ride), time: hm(ride.dep) }) : t("b.mayBeLate")].filter(Boolean).join(" · "))];
  }
  switch (where.state) {
    case "heading": return heading(ride, legs, where);
    case "boarding":
      return ["blue", top(ride, depTime(ride)) + `<div class="b-main">${fact(t("b.now"), "", t("b.boardNow"))}${sign(ride)}</div><div class="b-acts">${button("aboard", t("b.imOn"))}</div>`];
    case "atStop": return waiting(ride, where);
    case "onboard":
      return withChance(where.stage ? ready(ride, legs, where.li, where) : onboard(ride, where), trip, where);
    case "alight": return withChance(alight(ride, legs, where.li, bad, where), trip, where);
    default: // missed
      return ["blue", top(ride, depTime(ride)) + (wayAhead() ? catchUp(wayAhead(), ride) : lead(t(where.offRoute ? "b.leftEarly" : "b.missed", { line: esc(ride.line) })) + other(state.alt))
        + `<div class="b-acts">${button("aboard", t("b.imOnIt"), "ghost")}</div>`];
  }
}

/** "Get ready: Darmstadt in 5 minutes. Then S3 at 15:12, platform 4." – for screen readers and the voice. */
export function sayReady(legs, li) {
  const ride = legs[li], next = nextRide(legs, li), n = Math.max(1, Math.ceil((Date.parse(ride.arr) - now()) / 60000));
  return t(n === 1 ? "al.sayReady1" : "al.sayReady", { stop: ride.to, n }) + (next ? ` ${t("al.sayThen", { line: next.line, time: hm(next.dep), place: next.track ? `${stopWordInline(next)} ${trackText(next.track)}` : t("al.checkSign") })}` : "");
}

let toldSplit = ""; // that the train is divided: once, when you start waiting
/**
 * What screen readers hear when the situation changes: where you are, the question the board asks
 * and what went wrong with a later ride. None of them hides another.
 */
export function spoken(trip, where, bad = -1) {
  const legs = trip.legs, ride = legs[where.li];
  if (!ride) return state.arrived || !lastMetres(trip) ? t("b.done") : t("b.lastWalk");
  const riding = RIDING.includes(where.state), past = pastStop(where), off = !riding && bad === where.li; // off: it doesn't run, so nothing about how to catch it
  const asks = where.ask && where.state !== "missed" && !(riding && where.offRoute);
  const v = { line: ride.line, stop: ride.to, n: where.stopsLeft || 1, from: ride.from, time: hm(ride.dep), place: ride.track ? `, ${stopWordInline(ride)} ${trackText(ride.track)}` : "" };
  const say = [];
  const track = trackText(ride.track);
  const c = chanceNow(trip, where), way = where.state === "missed" && wayAhead();
  if (c?.where === "there" && bad < 0) return [t("ah.look", { line: c.line }), t("ah.safe", { line: trip.legs[c.li].line, time: hm(trip.legs[c.li].dep), end: hm(trip.end) }).replace(/<[^>]+>/g, "")].join(" ");
  if (way) return [t("ah.title", { line: ride.line }), t("b.take", { line: way.legs[0].line, time: hm(way.legs[0].dep) }), t(way.chance.live ? "ah.then" : "ah.maybe", { stop: way.chance.stop, line: way.chance.line, time: hm(way.chance.dep) })].join(". ");
  if (past) say.push(t("b.past", v));
  else if (off && where.state !== "missed") { /* what went wrong comes below */ }
  else if (where.waits) say.push(t("b.waits", v));
  else if (where.state === "missed") say.push(t(where.offRoute ? "b.leftEarly" : "b.missed", v));
  else if (where.state === "alight" || (riding && where.stage === "off")) say.push(t("say.alight", v));
  else if (riding && where.stage === "ready") say.push(sayReady(legs, where.li));
  else if (riding && where.doubt) say.push(t(where.doubt.stop ? "ms.skipped" : "ms.early", { line: ride.line, stop: where.doubt.stop }));
  else if (where.moved && where.moved.li === where.li && !riding && !asks) say.push(t("al.moved", { word: stopWordInline(ride), to: where.moved.to, from: where.moved.from }));
  else if (!asks && where.state === "atStop" && atSpot(ride, where) && !isRoad(ride)) say.push(t("al.sayStation", v), t(track ? "al.checkTrack" : "al.checkSign", { track }));
  else if (!asks && where.state === "atStop" && !atSpot(ride, where)) say.push(notThere(ride).replace(/<[^>]+>/g, ""));
  else if (!asks) say.push(t({ heading: "say.heading", atStop: "say.atStop", boarding: "say.boarding", onboard: "say.onboard" }[where.state], v));
  if (where.state === "atStop" && !off && ride.split?.at && toldSplit !== ride.tripId) { toldSplit = ride.tripId; say.push(t("b.split", ride.split).replace(/<[^>]+>/g, "")); }
  if (asks && !past && !off) say.push(t("b.areYouOn", v));
  if (bad >= 0 && !(bad === where.li && where.state === "missed")) say[past || where.state === "missed" ? "unshift" : "push"](trouble(legs[bad])); // "Your next option:" stays last
  return say.map((x) => (/[.?!:]$/.test(x) ? x : `${x}.`)).join(" ");
}
