// Starts the page and connects the parts (read this first). The flow of one question:
//
//   search.js (you type)  ->  ask() here  ->  server /api/ask
//     ->  results.js (the list)  ->  journey.js (one trip)  ->  ride.js (live: board.js + tracker.js)
//
// While a trip runs, live.js checks its trains every 30 s and loads another way when something breaks.

import { $, esc } from "./util.js";
import { t, getLang, initLangSwitch, onLangChange } from "./i18n.js";
import { fillIcons, icon } from "./icons.js";
import { state, currentTrip, liveTrip } from "./state.js";
import { askServer } from "./api.js";
import { initViews, show, getView, goBack, onView, onLeave, onArrive, bigMap } from "./views.js";
import { initDialog, toast } from "./dialog.js";
import { initMap, drawTrip, showWholeRoute, setLegClickHandler } from "./map.js";
import { initLocation } from "./location.js";
import { initSearch, renderExamples, fitQuestion } from "./search.js";
import { withPlaces } from "./suggest.js";
import { initHome, renderHome, rememberTrip, savedPlaces, setPlace } from "./home.js";
import { initRoute, renderPin } from "./route.js";
import { initStart, askStart, askWhich, hideStart, renderStart } from "./start.js";
import { initResults, renderResults, redrawList, isCancelled } from "./results.js";
import { initJourney, renderTrip } from "./journey.js";
import { initLive, check } from "./live.js";
import { initRide, startRide, resumeRide, tick } from "./ride.js";
import { shareArrival } from "./share.js";
import { initPwa } from "./pwa.js";
import { loadChances, freshen } from "./ahead.js";
import { go } from "./onboard.js";
import { initAbout, renderAbout, showAIHint, openKey } from "./about.js";

let answer = {};  // the summary in both languages { de, en }
let asking = 0;   // only the newest search may show its results
let slow = null;  // timer of "taking a little longer"

/** The question as a button above the results: tap it to change it. */
const askedHead = (text) => { $("r-head").innerHTML = `<button type="button" class="asked" id="r-edit" aria-label="${esc(`${text}. ${t("edit")}`)}"><span><b>${esc(text)}</b></span>${icon("edit", 20)}</button>`; };

/** An empty results screen: nothing of the search before is left. */
function clearResults() {
  clearTimeout(slow);
  $("err").textContent = $("err").className = "";
  $("r-ai").hidden = $("r-retry").hidden = $("r-body").hidden = $("loading").hidden = true;
  hideStart();
}
function showLoading() {
  $("ld-say").textContent = t("ld.busy");
  $("loading").hidden = false;
  slow = setTimeout(() => { $("ld-say").textContent = t("ld.slow"); }, 4000);
}
/** The one way on after an error. again: the same question once more; else the question has to change. */
function offer(again) {
  $("r-retry").textContent = t(again ? "err.again" : "err.edit");
  $("r-retry").dataset.do = again ? "again" : "edit";
  $("r-retry").hidden = !$("r-ai").hidden; // without the AI its own button is the way on
}

/**
 * Ask the server.
 * @param {object} picks  places already chosen (a recent trip, a tapped station, "Did you mean…", the start asked for)
 */
async function ask(picks = {}) {
  const typed = $("q").value.trim();
  if (!typed) { $("q").focus(); return; }
  const { text, missing } = withPlaces(typed, savedPlaces()); // "take me home" -> your address
  if (missing) return setPlace(missing, () => ask(picks));
  const mine = ++asking;
  Object.assign(state, { lastText: typed, picks, trips: [], cancelled: [], lastUnderstood: null, lastQuery: null, walk: null });
  keep();                                            // a reload from here on brings back this question, not the results before
  clearResults();
  askedHead(typed);
  showLoading();
  show("results");
  try {
    const { ok, status, data } = await askServer({ text, dticket: state.dticket, prefer: state.prefer, ...picks, ...(state.pos || {}) });
    if (mine !== asking) return;
    clearResults();
    if (ok && data.choose) return askWhich(data.choose, data.two); // the question named several trips
    if (ok && data.keyRefused) toast(t("ai.refusedOk"), "warn", { label: t("key.change"), run: () => openKey() }); // answered without it
    state.lastUnderstood = data.understood;
    answer = data.answers || {};
    if (!ok) {
      renderResults();
      if (data.needStart || data.needTo) return askStart(data.needTo ? "to" : "start");
      if (data.justWalk) {                             // good news, not an error
        $("err").className = "good";
        $("err").textContent = data.error;
        return;
      }
      if (data.noAI || data.keyRefused) showAIHint(data.keyRefused);
      $("err").textContent = data.error || t("err.generic");
      if (status !== 429) offer(status >= 500);
      return;
    }
    Object.assign(state, { trips: data.trips, cancelled: data.cancelledDepartures || [], walk: data.walk ?? null, sel: 0, lastQuery: data.query });
    rememberTrip(data.understood);
    showAnswer();
  } catch (e) {
    if (mine !== asking) return;
    clearResults();
    $("err").textContent = navigator.onLine === false ? t("err.offline") : e.message;
    offer(true);
  }
}

/** The question on screen once more, whatever is in the box by now. */
function repeat(picks = state.picks) {
  $("q").value = state.lastText;
  ask(picks);
}

/** The list for what is in `state` now. */
function showAnswer() {
  renderResults(answer[getLang()]);
  $("r-body").hidden = false;
  renderPin();
  drawTrip(currentTrip());
  keep();
  loadChances(() => { redrawList(); keep(); }); // a tram you just missed may be caught further on
}
// the list keeps its live times while you look at it
setInterval(() => { if (getView() === "results" && !document.hidden) freshen().then((moved) => { if (moved) { redrawList(); keep(); } }).catch(() => {}); }, 45_000);

/** "My route": its connections are here already. trip: open this one at once. */
function openRoute({ text, picks, trips, cancelled, query, understood, trip = null }) {
  if (picks) { $("q").value = text; return ask(picks); }
  asking++;                                          // a search that is still running no longer counts
  clearResults();
  answer = {};
  Object.assign(state, { lastText: text, picks: { fromPick: understood.from, toPick: understood.to }, trips, cancelled, walk: null, sel: 0, lastQuery: query, lastUnderstood: understood });
  show("results");
  showAnswer();
  if (trip != null) openTrip(trip);
}

// ---- a reload keeps the results (in this tab, for ten minutes) ----
const KEPT = "results", KEEP = 10 * 60_000;
function keep() {
  if (!state.lastText) return;
  try {
    sessionStorage.setItem(KEPT, JSON.stringify({ at: Date.now(), answer, now: { lastText: state.lastText, picks: state.picks, trips: state.trips, cancelled: state.cancelled, lastQuery: state.lastQuery, lastUnderstood: state.lastUnderstood, walk: state.walk, sel: state.sel } }));
  } catch { try { sessionStorage.removeItem(KEPT); } catch { /* blocked */ } } // full: better nothing than something old
}
/** After a reload, before anything is drawn. true: the results are known again. Too old: only the question is. */
function restore() {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEPT) || "null"), now = s?.now;
    if (typeof now?.lastText !== "string") return false;
    $("q").value = now.lastText;
    if (!(Date.now() - s.at < KEEP) || !now.trips?.[now.sel]?.legs?.length || !now.lastQuery || !now.lastUnderstood) return false;
    Object.assign(state, now);
    answer = s.answer || {};
    return true;
  } catch { return false; }
}
function redrawRestored() {
  try {
    $("r-body").hidden = false;
    renderResults(answer[getLang()]);
    renderPin();
    renderTrip();
    drawTrip(currentTrip());
    if (getView() === "trip") check({ shown: true });
  } catch (e) { // broken data: the first screen
    console.error(e);
    Object.assign(state, { trips: [], cancelled: [], lastQuery: null, lastUnderstood: null, picks: {}, walk: null, sel: 0 });
    keep();
    show("home", { replace: true });
  }
}

/** Change the question: one step back, to the box with it. */
let editing = false;
function edit() {
  editing = true;
  goBack();
}

function openTrip(i) {
  state.sel = i;
  renderTrip();
  drawTrip(currentTrip());
  show("trip");
  keep();
  check({ shown: true }); // the newest delays and cancellations for exactly these trains
}

/** Something about the trip changed: redraw the screen that shows it. */
function redraw() {
  if (getView() === "live") tick();
  if (getView() === "trip") renderTrip();
}

/** Language switched: redraw everything in the new language (no new search needed). */
function redrawInNewLanguage() {
  renderExamples();
  renderHome();
  renderAbout();
  if (state.trips.length) { renderResults(answer[getLang()]); renderTrip(); renderPin(); }
  else if (state.lastUnderstood) renderResults();    // only its head: the start is still asked for
  renderStart();
  redraw();
}

// ---- start ----
fillIcons();
initLangSwitch();
onLangChange(redrawInNewLanguage);
initViews({ restore });
const back = getView() !== "home"; // reloaded on the results or on a trip
// iPhones push the page up for the keyboard and don't always bring it back: that left a gap at the bottom.
addEventListener("focusout", () => setTimeout(() => { if (scrollY && !document.activeElement?.matches("input,textarea")) scrollTo(0, 0); }, 80));
initDialog();
initMap();
setLegClickHandler(() => bigMap(true));
initSearch((picks) => { // the same question again keeps its start, unless a station was tapped for it
  const { fromPick, fromText } = $("q").value.trim() === state.lastText ? state.picks : {};
  ask({ ...(fromPick ? { fromPick } : fromText ? { fromText } : {}), ...picks });
});
initHome(({ text, picks }) => { $("q").value = text; fitQuestion(); ask(picks); });
initResults(openTrip, () => repeat(), edit, (d) => go(d, state.lastQuery?.to, { inside: true }));
initStart((more) => { // the same question, with this start instead of another one
  const end = more.toPick?.name || more.toText;
  if (end) { // the destination was missing: it becomes part of the question, after what was understood
    const { toPick, toText, ...rest } = state.picks, u = state.lastUnderstood || {}, said = u.time || (u.from && u.from.kind !== "gps") || (u.dticket && !state.dticket) || (u.prefer && !state.prefer);
    state.lastText = `${said ? `${state.lastText.replace(/[\s,;.?!]+$/, "")} ` : ""}${getLang() === "de" ? "nach" : "to"} ${end}`;
    return repeat({ ...rest, ...more });
  }
  const { fromPick, fromText, ...rest } = state.picks, start = more.fromPick?.name || more.fromText, text = state.lastText;
  // the start becomes part of the question, so changing it later doesn't ask for it again
  state.lastText = start && /^(nach|zu[mr]?|to)\s/i.test(text) ? `${/^to\s/i.test(text) ? "from" : "von"} ${start} ${text}` : text;
  repeat({ ...rest, ...more });
});
$("r-retry").addEventListener("click", () => { if ($("r-retry").dataset.do === "edit") edit(); else repeat(); });
onView((v) => {
  if (v === "results") renderPin();
  if (!editing || v !== "home") return;
  editing = false;
  if (state.lastText) $("q").value = state.lastText;
  setTimeout(() => { fitQuestion(); $("q").focus(); $("q").setSelectionRange(9999, 9999); }); // once the screen itself has had the focus
});
initRoute(openRoute);
initJourney();
initLive(redraw);
initRide();
initLocation();
initPwa();
initAbout(() => repeat());
$("t-start").addEventListener("click", () => (currentTrip() === liveTrip() ? show("live") : isCancelled(currentTrip()) ? goBack() : startRide()));
onView((v, before) => { // back from a running trip: its plan as it is now, not the one you started with
  if (v !== "trip" || before !== "live" || !state.live) return;
  Object.assign(state, state.run);
  renderTrip();
  drawTrip(currentTrip());
});
onView((v) => { if (v === "results" && state.trips.length && !$("r-body").hidden) renderResults(answer[getLang()]); }); // a check may have found a cancellation
// the two times of the row you tapped travel to the head of the trip, and back again
let flight = null;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const times = (view) => (view === "trip" ? [".t-dep", ".t-arr"].map((c) => $("t-head").querySelector(c)) : [".c-dep b", ".c-arr b"].map((c) => $("r-list").querySelector(`[data-i="${state.sel}"] ${c}`)));
const between = (v, before) => (v === "trip" && before === "results") || (v === "results" && before === "trip");
onLeave((v, before) => { flight = between(v, before) && !calm.matches ? times(before).map((el) => el?.getBoundingClientRect()) : null; });
onArrive((v, before) => {
  document.body.classList.toggle("carry", !!flight?.[0]);
  if (!flight || !between(v, before)) return;
  times(v).forEach((el, i) => {
    const a = flight[i], b = el?.getBoundingClientRect();
    if (!a?.width || !b?.width) return;
    el.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.height / b.height})` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.7,.2,1)" });
  });
  flight = null;
});
for (const id of ["t-share", "t-share2"]) $(id).addEventListener("click", () => shareArrival(currentTrip()));
$("h-resume").addEventListener("click", () => show("live"));
$("mapopen").addEventListener("click", () => bigMap(true));
const closeMap = () => { bigMap(false); showWholeRoute(); };
$("mapclose").addEventListener("click", closeMap);
addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.classList.contains("mapbig") && !document.querySelector("dialog[open]")) closeMap(); });
const demo = new URLSearchParams(location.search).has("demo");
if (demo) import("./demo.js").then((m) => m.initDemo());
if ((demo || !resumeRide()) && back) redrawRestored(); // a trip you are on comes first
addEventListener("pagehide", () => { if (state.trips.length && !state.live) keep(); }); // with later connections and newer delays
