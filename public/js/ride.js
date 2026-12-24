// The live screen: from "Start trip" to "You're there". Every second it asks the tracker where you are
// and redraws the board (board.js) only when something on it changed, without losing the focused button.

import { $, esc, hm, mins, buzz, storage, towards, short } from "./util.js";
import { t, getLang } from "./i18n.js";
import { icon } from "./icons.js";
import { isWalk, iconOf, lineBadge, tripKey, trackText, stopWordInline } from "./transport.js";
import { state, currentTrip, liveTrip } from "./state.js";
import { createTracker, rideLine } from "./tracker.js";
import { startSensors, stopSensors, getMotion, onMotion } from "./sensors.js";
import { now, clockRate } from "./clock.js";
import { onFix } from "./location.js";
import { show, getView, onView, bigMap } from "./views.js";
import { startLive, stopLive, checkedText, loadAlternatives, backupTrip, brokenRide, pastStop, measured, lastConnection } from "./live.js";
import { createAlerts } from "./alerts.js";
import { note, clearNotes } from "./notify.js";
import { initAlarm, renderAlarm, unlock, alarm, hush, silence, isRinging, toggleWake } from "./alarm.js";
import { enterPocket, leavePocket, drawPocket, inPocket } from "./pocket.js";
import { boardFor, trackFor, spoken, lastMetres, atSpot, sayReady, plannedEnd, trouble, arrivedAt as arrivalOf } from "./board.js";
import { drawRun, spokenRun } from "./run.js";
import { flipAround, flip } from "./flip.js";
import { observeRail, observeStrip } from "./rails.js";
import { timeline, tidyTrip, onTimelineClick, walkTitle, goalName } from "./journey.js";
import { toast } from "./dialog.js";
import { firstRide } from "./results.js";
import { setMeIcon, drawTrip, focusLeg, showMe } from "./map.js";
import { findMyRide, go } from "./onboard.js";
import { shareArrival } from "./share.js";
import { loadSplits } from "./split.js";
import { openHelp } from "./help.js";
import { wayAhead, lookAhead, chanceNow, hopeFor } from "./ahead.js";
import { openClaim, plannedRides } from "./rights.js";

const SAVE = "liveTrip";
const tracker = createTracker(), alerts = createAlerts();
let timer = null, lock = null, lastKey = "", lastBoard = "", lastPlan = "", autoLooked = 0, savedAlts = "", guessing = false, wasSpot = false, doubted = "", alarmLang = "", upset = "";
let altFor = "", altAt = 0; // what the other way on was loaded for, and when
let asking = false, resting = false, arrivedAt = 0;  // resting: the trip is over, only the arrival screen is left

// ---- keep the screen on, and survive a reload ----
const wantAwake = () => state.live && !state.arrived && !document.hidden;
async function keepAwake() {
  if (!wantAwake() || asking || (lock && !lock.released)) return;
  asking = true;
  try {
    const got = await navigator.wakeLock?.request("screen");
    if (wantAwake()) lock = got; else got?.release?.()?.catch?.(() => {}); // the trip ended while the phone was thinking
  } catch { /* battery saver */ } finally { asking = false; }
}
function letSleep() { lock?.release?.()?.catch?.(() => {}); lock = null; }
function save() {
  if (!state.live || new URLSearchParams(location.search).has("demo")) return; // a practice ride is never kept
  const b = backupTrip(); // the way out if you miss it survives a reload too
  storage.set(SAVE, JSON.stringify({ trip: liveTrip(), backup: b?.trip, alt: state.alt?.trips?.length ? { ...state.alt, trips: state.alt.trips.slice(0, 1) } : null, query: state.run.lastQuery, tracker: tracker.serialize(), alarms: alerts.serialize(), promise: state.promise, norun: state.norun }));
}

// ---- one look ----
function sample() {
  const motion = getMotion();
  return { pos: state.pos, accuracy: state.accuracy, speed: state.fixes.at(-1)?.speed ?? null, fixAt: state.lastFix?.t ?? null, activity: motion.activity, now: now() };
}

/** Is the last position fresh enough to trust? */
const gpsFresh = (seconds) => !!state.lastFix && now() - state.lastFix.t < seconds * 1000 * Math.max(1, clockRate() / 10);

/** On board without GPS (tunnel): move the icon along the timetable, dimmed, instead of leaving it at the last station. */
function guessPosition(trip, where) {
  const guess = ["onboard", "alight"].includes(where.state) && !where.offRoute && !gpsFresh(30);
  if (guess) {
    const line = rideLine(trip.legs[where.li]), [lat, lon] = line.pointAt(line.alongAt(now()));
    showMe({ lat, lon }, { guess: true });
  } else if (guessing && state.pos) showMe(state.pos);
  guessing = guess;
}

const MOVES = { walk: "walk", run: "run", still: "still", vehicle: "train" };
/** How the app thinks you're moving, so you can see (and correct) what it believes. */
function sense(where, trip) {
  const ride = trip.legs[where.li];
  const riding = ["onboard", "alight"].includes(where.state);
  const onFoot = ["walk", "run"].includes(where.movedAs);
  if (where.state === "done" && !onFoot) { setMeIcon(null); return ""; } // you've arrived: never "you're riding"
  const gps = gpsFresh(60);
  const text = riding ? t(where.ask || where.sure === false ? "sense.maybe" : "sense.onboard", { line: ride.line }) : where.movedAs ? t(`sense.${where.movedAs}`) : "";
  const ic = riding ? iconOf(ride.mode) : MOVES[where.movedAs] || "pin";
  const how = gps || where.state === "done" ? "" : t(state.pos ? "sense.noSignal" : "sense.noGps");
  setMeIcon(riding ? iconOf(ride.mode) : onFoot ? where.movedAs : null);
  return `${icon(ic, 22)}<span>${[text, how].filter(Boolean).map((x) => `<b>${esc(x)}</b>`).join(" · ") || esc(t(gps ? "lt.gpsOn" : "sense.searching"))}<small>${esc(checkedText())}</small></span>`;
}

/** What comes after the step you're at. */
function nextStep(trip, where) {
  const legs = trip.legs, li = where.li;
  if (li < 0 || where.state === "missed" || brokenRide(trip) >= 0 || pastStop(where)) return ""; // the board shows the way on
  const riding = ["onboard", "alight"].includes(where.state);
  if (!riding) { // still before the ride: what happens on it
    const ride = legs[li];
    return `<h2>${t("then")}</h2><p>${icon(iconOf(ride.mode))}<span><b>${esc(t("then.ride", { n: (ride.stops?.length || 0) + 1, stop: ride.to }))}</b><small>${t("arr")} ${hm(ride.arr)}</small></span></p>`;
  }
  const after = legs[li + 1];
  if (!after) return "";
  if (!isWalk(after)) return `<h2>${t("then")}</h2><p>${lineBadge(after)}<span><b>${esc(towards(after))}</b><small>${hm(after.dep)}</small></span></p>`;
  const [title, sub] = walkTitle(legs, li + 1);
  return `<h2>${t("then")}</h2><p>${icon("walk")}<span><b>${esc(title)}</b><small>${esc(sub)}</small></span></p>`;
}

const firstLi = (trip) => trip.legs.findIndex((l) => !isWalk(l));

/** "If you miss it: RE60 at 15:12, 14 min later" – only before the first ride, and only from what's already loaded. */
function backup(trip, where, bad) {
  if (bad >= 0 || !["heading", "atStop", "boarding"].includes(where.state)) return "";
  const other = where.li > firstLi(trip) ? (where.ask || where.waits) && state.alt?.trips?.[0] : null; // at a change: what was just loaded
  if (where.li > firstLi(trip) && !other) return "";
  const way = where.waits && wayAhead(), first = way && way.legs[0]; // nobody knows if it still comes: this one overtakes it
  if (way) return `<button type="button" class="backup" data-backup="ahead"><span>${t("ah.backup", { line: esc(first.line), time: hm(first.dep) })}, ${esc(t(way.chance.live ? "ah.then" : "ah.maybe", { stop: short(way.chance.stop), line: way.chance.line, time: hm(way.chance.dep) }))}</span>${icon("right", 20)}</button>`;
  const b = other ? { trip: other, i: "alt", later: mins(trip.end, other.end) } : backupTrip();
  if (!b) return "";
  const ride = firstRide({ legs: b.trip.legs.slice(other ? state.alt.keep || 0 : 0) });
  const later = b.later > 0 ? t("backup.later", { n: b.later }) : t("backup.same");
  return `<button type="button" class="backup" data-backup="${b.i}"><span>${t("backup", { line: esc(ride.line), time: hm(ride.dep) })}, ${later}</span>${icon("right", 20)}</button>`;
}

/** New HTML for a part of the screen. The button that had the focus gets it back, and opened details stay open. */
function redraw(el, html) {
  const all = () => [...el.querySelectorAll("button,summary")], had = all().indexOf(document.activeElement);
  const what = document.activeElement?.dataset.do, open = [...el.querySelectorAll("details")].map((d) => d.open);
  el.innerHTML = html;
  const details = [...el.querySelectorAll("details")];
  if (details.length === open.length) details.forEach((d, i) => { d.open = open[i]; });
  if (had < 0) return;
  const again = what ? el.querySelector(`[data-do="${what}"]`) : all()[had];
  (again || $("board")).focus({ preventScroll: true }); // the button is gone: to what the board says now
}
const drawn = new Map();
const set = (id, html) => { if (drawn.get(id) !== html) { drawn.set(id, html); redraw($(id), html); } };

const isLater = (a, b) => { const [x, y] = [a, b].map((s) => { const [h, m] = s.match(/\d+/g).map(Number); return h * 60 + m; }); return (y - x + 1440) % 1440 < 720; }; // also over midnight
/** The board's new text: changed numbers flip, and a new departure time lights up red (later) or green (earlier) once. */
function redrawBoard(html) {
  const time = () => $("b-in").querySelector('[data-flip="time"]'), text = () => time()?.querySelector(".sr").textContent;
  const line = () => $("b-in").querySelector(".b-top")?.textContent.replace(/\d\d:\d\d/g, "");
  const was = text(), same = line();
  flipAround($("b-in"), () => redraw($("b-in"), html));
  if (was && text() && was !== text() && same === line()) time().classList.add(isLater(was, text()) ? "fup" : "fdown");
}

/** You're there: the train rolls to the buffer stop and the time flips from planned to real, once. */
function celebrate() {
  const time = $("b-in").querySelector(".d-time");
  if (!time) return;
  const real = time.querySelector(".sr").textContent, plan = time.dataset.plan;
  $("b-in").querySelector(".d-scene").classList.add("roll");
  if (plan === real) return;
  flip(time, plan);
  setTimeout(() => { if (time.isConnected) flip(time, real); }, 900);
}

/** The three moments you must not miss: sound, voice and vibration (alarm.js). Returns what was said, or "". */
function ring(events, trip, where) {
  let text = "";
  for (const e of events) {
    const ride = trip.legs[e.li];
    text = e.kind === "track" ? t("al.moved", { word: stopWordInline(ride), to: e.to, from: e.from }) : e.kind === "ready" ? sayReady(trip.legs, e.li) : t("say.alight", { stop: ride.to });
    if (e.kind === "track") state.spot = null;                       // "the right place" is somewhere else now
    else if (where.ask || where.doubt) text = t("al.if", { line: ride.line, text }); // not sure it's your train: ring all the same, someone asleep can't answer
    note(e.kind, e.id, text);                                        // only for those who switched it on, and only while the app is in the background
    if (!alarm(e.kind, text)) alerts.again(e);                       // no sound yet: once more with the next look
  }
  return text;
}

/** What went wrong, for the pocket: cancelled, broken change, missed, past your stop ("" = nothing). */
function wrong(trip, where, bad) {
  const ride = trip.legs[where.li];
  if (!ride) return "";
  if (pastStop(where)) return t("pk.past", { stop: ride.to });
  if (where.state === "missed") return t(where.offRoute ? "pk.left" : "pk.missed", { line: ride.line });
  return bad >= 0 && where.state !== "alight" && where.stage !== "off" ? trouble(trip.legs[bad]) : "";
}

/** The dark screen in your pocket: the one number that matters now. */
function pocket(trip, where, bad) {
  const why = wrong(trip, where, bad);
  if (!inPocket()) { upset = why; return; }
  if (!why) upset = "";
  else if (why !== upset && alarm("trouble", why)) upset = why;
  const ride = trip.legs[where.li], riding = ["onboard", "alight"].includes(where.state);
  if (!ride || where.state === "done") return leavePocket();
  const n = Math.max(0, Math.round((Date.parse(riding ? ride.arr : ride.dep) - now()) / 60000)), moved = !riding && where.moved;
  if (moved) return drawPocket({ big: `${stopWordInline(ride)} ${moved.to}`, sub: t("al.moved", { word: stopWordInline(ride), to: moved.to, from: moved.from }), mood: "track" });
  if (why) return drawPocket({ big: where.stage === "ready" ? `${n} min` : t("pk.look"), sub: where.stage === "ready" ? `${t("al.ready")}: ${ride.to}. ${why}` : why, mood: "bad" });
  const mood = !riding ? "" : where.state === "alight" ? "off" : where.stage;
  drawPocket({ big: mood === "off" ? t("b.getOff") : `${n} min`, mood,
    sub: mood === "ready" ? `${t("al.ready")}: ${ride.to}` : riding ? ride.to : [ride.line, ride.track && `${stopWordInline(ride)} ${trackText(ride.track)}`, hm(ride.dep)].filter(Boolean).join(" · ") });
}

/** Another way on, for what is wrong now. Loaded again when something else is wrong, or when its train has left without you. */
function otherWay(why) {
  if (altFor === "saved" && state.alt) altFor = why;
  const next = state.alt?.trips?.[0], ride = next && firstRide({ legs: next.legs.slice(state.alt.keep || 0) });
  const old = why !== altFor || (ride && Date.parse(ride.dep) < now() - 30_000);
  if (state.alt && (!old || Date.now() - altAt < 20_000)) return;
  Object.assign(state, { alt: null });
  altFor = why; altAt = Date.now();
  loadAlternatives();
}

const lying = matchMedia("(max-width:860px) and (max-height:500px) and (orientation:landscape)"), low = matchMedia("(max-width:860px) and (max-height:620px)");
/** The bar at the bottom, and on small screens a button instead of the map strip. */
function bar(where) {
  const over = where.state === "done", riding = ["onboard", "alight"].includes(where.state);
  $("l-thumb").hidden = over;
  $("l-map").hidden = !lying.matches && !(low.matches && riding);
}

/** You're there: no more requests, sensors or bright screen. Taken back if you turn out to be still riding. */
function rest(where) {
  const over = where.state === "done";
  if (over !== resting) {
    resting = over;
    if (over) { stopLive(); stopSensors(); } else { startLive(); startSensors(); }
  }
  if (state.arrived) { arrivedAt ||= Date.now(); letSleep(); } else if (arrivedAt) { arrivedAt = 0; keepAwake(); }
}

/** Look again and redraw what changed. */
export function tick() {
  const raw = liveTrip();
  if (!state.live || !raw) return;
  const where = (state.where = tracker.update(raw.legs, sample()));
  const bad = brokenRide(raw), trip = measured(raw, where); // trip: with the delay your phone measured, for everything you see
  const riding = ["onboard", "alight"].includes(where.state), mine = trip.legs[where.li];
  if (arrivedAt && Date.now() - arrivedAt > 10 * 60_000) return endRide();
  if (alarmLang !== getLang()) { alarmLang = getLang(); renderAlarm(); }
  if (riding) state.reached = mine.measured && !trip.legs.some((l, i) => i > where.li && !isWalk(l)) ? trip.end : ""; // the last look counts, not the worst one
  else if (where.state === "done" && !resting && state.reached) { // you can't have arrived later than now
    const walk = isWalk(trip.legs.at(-1)) ? trip.legs.at(-1).minutes * 60_000 : 0;
    if (Date.parse(state.reached) - walk > now()) state.reached = new Date(now() + walk).toISOString();
  }
  if ((!riding || pastStop(where)) && isRinging()) hush(); // you got off, or it's too late
  const fresh = gpsFresh(30);
  const { stage, moved, events } = alerts.update({ legs: trip.legs, where, now: now(), fresh, speed: state.moveSpeed, metersLeft: riding && where.progress > 0 ? (1 - where.progress) * rideLine(raw.legs[where.li]).total : null });
  const told = ring(events, trip, where);
  Object.assign(where, { stage, moved, ringing: isRinging(), risk: riding && !!trip.legs.find((l, i) => i > where.li && !isWalk(l))?.risk });
  if (where.state !== "done") state.arrived = false;
  else if (!lastMetres(trip) || now() > Date.parse(trip.end) + 10 * 60000) state.arrived = true; // stays true, even if you walk on

  // another way is worth loading when something broke, or when a change may have been missed
  const unsure = (where.ask || where.waits) && !["onboard", "alight"].includes(where.state) && where.li > firstLi(trip);
  const [color, html, run = null] = boardFor(trip, where, bad);
  const need = bad >= 0 || run?.calm || where.state === "missed" || pastStop(where) || unsure;
  if (!where.offRoute && (where.state === "missed" || where.waits) && mine && !state.alt?.loading && (state.alt || where.state !== "missed")) lookAhead(mine, trip.legs, where.li, state.alt?.trips?.[0]?.end || backupTrip()?.trip.end, tick);
  if (need) otherWay(`${where.state === "missed" ? "missed" : pastStop(where) ? "past" : bad >= 0 ? "broken" : run?.calm ? "late" : "unsure"}|${where.li}|${bad}`);
  else if (state.alt) { state.alt = null; altFor = ""; } // it was fine after all
  if (where.offRoute && where.movedAs === "vehicle" && !pastStop(where) && Date.now() - autoLooked > 120_000) { // in some other vehicle: find out which
    autoLooked = Date.now();
    findMyRide({ quiet: true });
  }

  if (where.doubt && doubted !== mine.tripId) { // it skipped a stop: a friendly question on the board, and a quiet look which train this is
    doubted = mine.tripId;
    findMyRide({ quiet: true });
  }

  if (getView() === "live") guessPosition(trip, where);
  const spot = where.state === "atStop" && atSpot(trip.legs[where.li], where);
  if (color + html !== lastBoard) {
    lastBoard = color + html;
    const was = $("board").classList.contains("done");
    $("board").className = `board ${color}`;
    redrawBoard(html);
    observeStrip($("b-in").querySelector(".sstrip"));
    if (color.includes("done") && !was) celebrate();
  }
  drawRun(run && !run.calm ? run : null);
  set("b-rail", trackFor(trip, where, bad, run));
  observeRail($("b-rail").querySelector(".rail"));
  const key = `${tripKey(trip)}#${where.li}#${where.state}#${where.ask}#${bad}#${pastStop(where)}#${stage}#${moved?.to || ""}#${mine?.track || ""}#${!!where.doubt}#${state.arrived}#${run ? `${run.i}${run.calm || ["ok", "away"].includes(run.verdict) && run.verdict}` : ""}#${wayAhead()?.legs[0].tripId || ""}#${chanceNow(trip, where)?.where || ""}`;
  if (key === lastKey && spot && !wasSpot) $("say").textContent = spoken(trip, where, bad); // you've reached the right place
  wasSpot = spot;
  if (key !== lastKey) {
    const same = lastKey.split("#").slice(0, 10).join() === key.split("#").slice(0, 10).join(); // only the pace changed
    lastKey = key;
    $("say").textContent = run && !run.calm ? spokenRun(run) : run ? $("b-in").querySelector(".b-label")?.textContent || "" : spoken(trip, where, bad);
    if (told) $("say").textContent = told;
    if (same) { pocket(trip, where, bad); return save(); }
    if (events.length || where.state === "alight") { /* alarm.js already did */ } else if (bad >= 0 || where.ask) buzz([80, 60, 80]);
    else buzz(25);
    if (where.li >= 0 && getView() === "live") focusLeg(trip.legs[where.li], where.li, where.state === "atStop" ? "board" : "path");
    save();
  }
  set("l-sense", sense(where, trip));
  set("l-next", nextStep(trip, where));
  set("l-backup", run?.calm ? "" : backup(trip, where, bad)); // the board already offers the best way on
  const last = lastConnection();
  set("l-last", last ? `<p class="last">${icon("clock", 22)}<span>${esc(t("ms.last", { time: hm(last.time) }))}</span></p>` : "");
  $("l-other").hidden = $("l-alarm").hidden = where.state === "done";
  bar(where);
  $("l-end").hidden = color.includes("done"); // the board has the same button
  const plan = tripKey(trip) + where.li + where.state + trip.legs.map((l) => `${l.dep}${l.arr}${l.track}${l.cancelled}`).join();
  if (plan !== lastPlan) { lastPlan = plan; redraw($("l-list"), timeline(trip, where.li < 0 ? trip.legs.length : where.li)); }
  const alts = `${backupTrip()?.i}#${state.alt?.trips?.length || 0}`;
  if (alts !== savedAlts) { savedAlts = alts; save(); }
  pocket(trip, where, bad);
  rest(where);
}

/** Start (or continue) the live screen for the trip on screen. */
export function startRide({ saved = null, aboard = false, replace = false, alt = null, alarms = null, same = false } = {}) {
  tidyTrip(currentTrip());
  tracker.reset();
  if (saved) tracker.restore(saved);
  alerts.reset();
  if (alarms) alerts.restore(alarms);
  if (!same) Object.assign(state, { promise: { start: currentTrip().start, planned: plannedEnd(currentTrip()), to: goalName(currentTrip().legs.at(-1)), rides: plannedRides(currentTrip()) }, norun: false, tryRun: null }); // a new journey
  state.reached = doubted = upset = "";
  altFor = alt ? "saved" : "";
  resting = false;
  arrivedAt = 0;
  if (navigator.userActivation?.isActive !== false) unlock();  // sound needs a tap, and "Start trip" is one
  Object.assign(state, { live: true, run: { trips: state.trips, sel: state.sel, lastQuery: state.lastQuery }, alt, where: null, arrived: false, spot: null });
  lastKey = lastBoard = lastPlan = "";
  alarmLang = getLang();
  renderAlarm();
  show("live", { replace });
  drawTrip(liveTrip(), { keep: true });
  if (aboard) { tracker.update(liveTrip().legs, sample()); tracker.answer("aboard", now()); }
  startLive();
  loadSplits(liveTrip(), () => { if (state.live) tick(); }); // also for a trip you switched to
  startSensors(); // iPhone asks for permission here, which needs a tap
  keepAwake();
  clearInterval(timer);
  timer = setInterval(tick, clockRate() > 1 ? 250 : 1000);
  tick();
  save();
}

/** Continue with another connection (a backup, or a way round a cancellation). */
export function changeTrip(trips, sel, query) {
  const mine = state.where && ["onboard", "alight"].includes(state.where.state) ? liveTrip().legs[state.where.li]?.tripId : null;
  const saved = tracker.serialize();
  Object.assign(state, { trips, sel, lastQuery: query || state.run.lastQuery });
  const same = mine && currentTrip().legs.some((l) => l.tripId === mine); // still in the same train: keep what we know
  startRide({ saved: same ? saved : null, alarms: alerts.serialize(), same: true, replace: getView() === "live" });
}

/** Stop the trip. undo: offer to take it back for a few seconds. */
export function endRide({ undo = false } = {}) {
  const was = { promise: state.promise, norun: state.norun, alarms: alerts.serialize(), run: state.run, tracker: tracker.serialize(), alt: state.alt?.trips?.length ? state.alt : null };
  state.live = false;
  silence();
  clearNotes(true);
  leavePocket();
  state.run = null;
  state.where = null;
  state.alt = null;
  clearInterval(timer);
  stopLive();
  stopSensors();
  setMeIcon(null);
  letSleep();
  storage.set(SAVE, "");
  if (getView() === "live") show("home", { replace: true }); // it can end by itself while you look at something else
  if (undo) toast(t("live.ended"), "good", { label: t("undo"), run: () => { Object.assign(state, was.run, { promise: was.promise, norun: was.norun }); startRide({ saved: was.tracker, alt: was.alt, alarms: was.alarms, same: true }); } });
}

function act(what) {
  buzz();
  hush(); // any answer means you're awake
  alerts.heard();
  if (what === "aboard" || what === "missed" || what === "gone") { tracker.answer(what, now()); state.alt = null; }
  else if (what === "off") tracker.answer("off", now());
  else if (what === "alt") { state.alt = null; loadAlternatives(); }
  else if (what === "take" && state.alt?.trips?.length) {
    const trip = liveTrip(), bad = brokenRide(trip), chance = bad > 0 && state.alt.keep ? hopeFor(trip, bad, state.alt.keep - 1) : null; // it only just fails: have a look when you get there
    return changeTrip(chance ? [{ ...state.alt.trips[0], chance }, ...state.alt.trips.slice(1)] : state.alt.trips, 0, state.alt.query);
  } else if (what === "ahead" && wayAhead()) { // what you'd do otherwise stays the plan B
    const way = wayAhead(), first = way.legs[0], same = (x) => x.legs.map((l) => l.tripId || "").join() === way.legs.map((l) => l.tripId || "").join();
    const others = (state.alt?.trips?.length ? state.alt.trips : [backupTrip()?.trip]).filter((x) => x && !same(x));
    return changeTrip([way, ...others], 0, { ...state.run.lastQuery, from: { name: first.from, place: first.fromPos.join(",") }, time: first.dep, arriveBy: false });
  } else if (what === "caught") { const c = chanceNow(liveTrip(), state.where); if (c) return go({ ...c, planned: c.depPlanned }, undefined, { inside: true }); }
  else if (what === "notthere") { const c = liveTrip().chance; if (["onboard", "alight"].includes(state.where.state)) tracker.answer("off", now()); if (c) c.off = true; save(); } // without a location: you're out, that's sure now
  else if (what === "there") alerts.there();
  else if (what === "notmine") return findMyRide();
  else if (what === "run-no") { state.norun = true; state.tryRun = null; }   // for this trip; "More time" on the first screen is for every trip
  else if (what === "run-try") { state.norun = false; const l = liveTrip().legs[state.where.li]; state.tryRun = l.tripId || l.line; }
  else if (what === "claim") return openClaim(state.promise, arrivalOf(liveTrip()));
  else if (what === "end") return endRide();
  tick();
}
/** For the "Not on this one?" panel. */
export const answerRide = act;

/** After a reload: carry on with the trip you were on. Returns true if there was one. */
export function resumeRide() {
  try {
    const s = JSON.parse(storage.get(SAVE) || "null");
    if (!s?.trip || Date.parse(s.trip.end) < now() - 30 * 60000) return false;
    Object.assign(state, { trips: [s.trip, s.backup].filter(Boolean), sel: 0, lastQuery: s.query, promise: s.promise || null, norun: !!s.norun });
    startRide({ saved: s.tracker, alt: s.alt, alarms: s.alarms, same: true });
    return true;
  } catch { return false; }
}

export function initRide() {
  onFix(tick);
  onMotion(tick);
  initAlarm(() => { unlock(); enterPocket(() => { hush(); alerts.heard(); if (state.live) tick(); }); tick(); });
  $("board").addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b) act(b.dataset.do); });
  $("l-list").addEventListener("click", onTimelineClick);
  $("l-backup").addEventListener("click", (e) => { const b = e.target.closest("[data-backup]"); if (b?.dataset.backup === "alt") act("take"); else if (b?.dataset.backup === "ahead") act("ahead"); else if (b) changeTrip(state.run.trips, +b.dataset.backup); });
  $("l-other").addEventListener("click", () => findMyRide());
  $("l-share").addEventListener("click", () => shareArrival(measured(liveTrip(), state.where)));
  $("lt-share").addEventListener("click", () => $("l-share").click());
  $("lt-help").addEventListener("click", openHelp);
  $("lt-wake").addEventListener("click", () => {
    if (isRinging()) return act("awake"); // half asleep you tap the bell: that means "I'm awake", not "never wake me again"
    const on = toggleWake();
    toast(t(on ? "lt.wakeOn" : "lt.wakeOff"));
  });
  $("l-map").addEventListener("click", () => bigMap(true));
  for (const size of [lying, low]) size.addEventListener("change", () => { if (state.where) bar(state.where); });
  $("l-end").addEventListener("click", () => endRide({ undo: state.where?.state !== "done" }));
  onView((v, before) => { // the map may show another trip by now
    if (v !== "live" || before === "live" || !state.live) return;
    drawTrip(liveTrip(), { keep: true });
    lastKey = "";
    tick();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { clearNotes(); keepAwake(); tick(); } else save(); });
}
