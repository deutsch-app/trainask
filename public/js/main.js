// Starts the page and connects the parts (read this first). The flow of one question:
//
//   search.js (you type)  ->  ask() here  ->  server /api/ask
//     ->  results.js (the list)  ->  journey.js (one trip)  ->  ride.js (live: board.js + tracker.js)
//
// While a trip runs, live.js checks its trains every 30 s and loads another way when something breaks.

import { $, esc } from "./util.js";
import { t, getLang, initLangSwitch, onLangChange } from "./i18n.js";
import { fillIcons } from "./icons.js";
import { state, currentTrip, liveTrip } from "./state.js";
import { askServer } from "./api.js";
import { initViews, show, getView, goBack, onView, onLeave, onArrive, bigMap } from "./views.js";
import { initDialog, openDialog, closeDialog, toast } from "./dialog.js";
import { initMap, drawTrip, showWholeRoute, setLegClickHandler } from "./map.js";
import { initLocation } from "./location.js";
import { initSearch, renderExamples, fitQuestion } from "./search.js";
import { initHome, renderHome, rememberTrip } from "./home.js";
import { initResults, renderResults, isCancelled } from "./results.js";
import { initJourney, renderTrip } from "./journey.js";
import { initLive, check } from "./live.js";
import { initRide, startRide, resumeRide, tick } from "./ride.js";
import { shareArrival } from "./share.js";
import { initPwa } from "./pwa.js";
import { initAbout, renderAbout, showAIHint, openKey } from "./about.js";

let answer = {};  // the summary in both languages { de, en }
let asking = 0;   // only the newest search may show its results

/**
 * Ask the server.
 * @param {object} picks  places already chosen (a recent trip, "Did you mean…")
 */
async function ask(picks = {}) {
  const text = $("q").value.trim();
  if (!text) { $("q").focus(); return; }
  const mine = ++asking;
  Object.assign(state, { lastText: text, picks, trips: [], lastUnderstood: null });
  $("err").textContent = "";
  $("r-ai").hidden = true;
  $("r-head").innerHTML = `<p class="asked plain"><b>${esc(text)}</b></p>`;
  $("r-body").hidden = true;
  $("loading").hidden = false;
  show("results");
  try {
    const { ok, data } = await askServer({ text, dticket: state.dticket, prefer: state.prefer, ...picks, ...(state.pos || {}) });
    if (mine !== asking) return;
    if (ok && data.choose) return chooseTrip(data.choose); // the question named several trips
    if (ok && data.keyRefused) toast(t("ai.refusedOk"), "warn", { label: t("key.change"), run: () => openKey() }); // answered without it
    state.lastUnderstood = data.understood;
    answer = data.answers || {};
    if (!ok) { state.trips = []; renderResults(); if (data.noAI || data.keyRefused) showAIHint(data.keyRefused); throw new Error(data.error || t("err.generic")); }
    Object.assign(state, { trips: data.trips, cancelled: data.cancelledDepartures || [], sel: 0, lastQuery: data.query });
    rememberTrip(data.understood);
    renderResults(answer[getLang()]);
    $("r-body").hidden = false;
    drawTrip(currentTrip());
  } catch (e) {
    if (mine === asking) $("err").textContent = navigator.onLine === false ? t("err.offline") : e.message;
  } finally {
    if (mine === asking) $("loading").hidden = true;
  }
}

/** "Which trip do you mean?" */
function chooseTrip(list) {
  openDialog(t("choose.title"), `<div class="stack">${list.map((x, i) => `<button type="button" class="btn" data-pick="${i}">${esc(x.from || t("loc.yours"))} → ${esc(x.to)}</button>`).join("")}</div>`,
    (b) => { closeDialog(); ask({ trip: +b.dataset.pick }); });
}

const edit = () => { show("home"); $("q").focus(); };

function openTrip(i) {
  state.sel = i;
  renderTrip();
  drawTrip(currentTrip());
  show("trip");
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
  if (state.trips.length) { renderResults(answer[getLang()]); renderTrip(); }
  redraw();
}

// ---- start ----
fillIcons();
initLangSwitch();
onLangChange(redrawInNewLanguage);
initViews();
// iPhones push the page up for the keyboard and don't always bring it back: that left a gap at the bottom.
addEventListener("focusout", () => setTimeout(() => { if (scrollY && !document.activeElement?.matches("input,textarea")) scrollTo(0, 0); }, 80));
initDialog();
initMap();
setLegClickHandler(() => bigMap(true));
initSearch(() => ask());
initHome(({ text, picks }) => { $("q").value = text; fitQuestion(); ask(picks); });
initResults(openTrip, () => ask(state.picks), edit);
initJourney();
initLive(redraw);
initRide();
initLocation();
initPwa();
initAbout(() => ask(state.picks));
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
$("t-share").addEventListener("click", () => shareArrival(currentTrip()));
$("h-resume").addEventListener("click", () => show("live"));
$("mapopen").addEventListener("click", () => bigMap(true));
const closeMap = () => { bigMap(false); showWholeRoute(); };
$("mapclose").addEventListener("click", closeMap);
addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.classList.contains("mapbig") && !document.querySelector("dialog[open]")) closeMap(); });
if (new URLSearchParams(location.search).has("demo")) import("./demo.js").then((m) => m.initDemo());
else resumeRide();
