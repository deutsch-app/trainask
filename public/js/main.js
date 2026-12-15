// Starts the page and connects the parts. The flow of one question:
//
//   search.js (you type)  ->  ask() here  ->  server /api/ask
//        -> understood.js (what was understood)  -> options.js (connection cards)
//        -> journey.js (steps)  -> map.js (route)  -> live.js (updates every minute)
//
// Other parts: sheet.js (phone bottom sheet), guide.js (step-by-step mode),
// pace.js (walk / jog / run coach), location.js (GPS).

import { $, esc, isPhone, restartAnimation } from "./util.js";
import { t, getLang, initLangSwitch, onLangChange } from "./i18n.js";
import { state, currentTrip } from "./state.js";
import { askServer } from "./api.js";
import { initSheet, setSnap } from "./sheet.js";
import { initMap, drawTrip, clearRoute, setLegClickHandler } from "./map.js";
import { initLocation } from "./location.js";
import { initSearch, renderExamples } from "./search.js";
import { initUnderstood, showUnderstood } from "./understood.js";
import { initOptions, renderOptions } from "./options.js";
import { initJourney, renderJourney, selectLeg } from "./journey.js";
import { initGuide, refreshGuide, closeGuide } from "./guide.js";
import { initLive, startLive, stopLive, hideAlert, updateLabel } from "./live.js";
import { initCoach, updateCoach } from "./coach.js";
import { initPwa } from "./pwa.js";
import { initSwitch, setSwitchHandler } from "./switch.js";

const SPARKLE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5"/></svg>'; // route icon

/** Clear everything from the previous search. */
function resetResults() {
  $("err").textContent = "";
  $("answer").innerHTML = "";
  $("empty").hidden = true;
  $("optsWrap").hidden = true;
  $("journey").hidden = true;
  $("coach").hidden = true;
  Object.assign(state, { trips: [], sel: 0, activeLeg: null, lastQuery: null, answers: null });
  stopLive();
  hideAlert();
  $("guide").hidden = true;
  document.body.classList.remove("guiding");
  clearRoute();
}

/** The short summary above the results, in the page's language (the server sends both). */
function showAnswer(fallback) {
  const text = state.answers?.[getLang()] || fallback;
  if (text) $("answer").innerHTML = `${SPARKLE}<span>${esc(text)}</span>`;
}

/** Show a successful answer. */
function showResults(data) {
  Object.assign(state, { trips: data.trips, sel: 0, activeLeg: null, lastQuery: data.query, answers: data.answers || null });
  restartAnimation($("answer"), "anim");
  showAnswer(data.answer);

  renderOptions();
  $("optsWrap").hidden = false;
  renderJourney({ fresh: true });
  setSnap("half");
  drawTrip(currentTrip());
  startLive();
  // on phones, open the sheet at your connections (scroll up to see what was understood)
  $("scroller").scrollTop = isPhone() ? Math.max(0, $("optsWrap").offsetTop - 6) : 0;
}

/**
 * Ask the server.
 * @param {boolean} keepPicks  keep "Did you mean…" choices (same question, e.g. after pressing "Fastest")
 */
async function ask(keepPicks = false) {
  const text = $("q").value.trim();
  if (!text) { $("q").focus(); return; }
  if (!keepPicks || text !== state.lastText) state.picks = {};
  state.lastText = text;

  resetResults();
  $("loading").hidden = false;
  $("go").disabled = true;
  if (isPhone()) { $("q").blur(); setSnap("half"); }

  try {
    const { ok, data } = await askServer({ text, dticket: state.dticket, prefer: state.prefer, ...state.picks, ...(state.pos || {}) });
    if (ok && data.choose) { // the question named several trips: let the user pick one, then search again
      $("loading").hidden = true;
      const i = await chooseTrip(data.choose);
      if (i == null) return;
      state.picks = { trip: i };
      await ask(true);
      return;
    }
    state.lastUnderstood = data.understood;
    showUnderstood(data.understood);
    if (!ok) throw new Error(data.error || t("err.generic"));
    showResults(data);
  } catch (e) {
    $("err").textContent = e.message;
  } finally {
    $("loading").hidden = true;
    $("go").disabled = false;
  }
}

/** "Which trip?" popup. Resolves to the chosen index, or null when cancelled. */
function chooseTrip(list) {
  return new Promise((done) => {
    const box = document.createElement("div");
    box.className = "pickbg";
    box.innerHTML = `<div class="pickbox" role="dialog" aria-modal="true"><b>${t("choose.title")}</b>
      ${list.map((x, i) => `<button data-i="${i}">${esc(x.from || t("choose.here"))} <span>→</span> ${esc(x.to)}</button>`).join("")}
      <button class="pickno">${t("choose.cancel")}</button></div>`;
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b && e.target !== box) return;
      box.remove();
      done(b && b.dataset.i != null ? +b.dataset.i : null);
    });
    document.body.append(box);
    box.querySelector("button").focus();
  });
}

/** Language switched: redraw everything on screen in the new language (no new search needed). */
function redrawInNewLanguage() {
  renderExamples();
  if (state.lastUnderstood) showUnderstood(state.lastUnderstood);
  if (state.trips.length) {
    if (state.answers) showAnswer();
    renderOptions();
    renderJourney();
    drawTrip(currentTrip(), { keep: true, activeLeg: state.activeLeg });
    updateLabel();
    refreshGuide();
    updateCoach();
  }
}

// ---- start ----
initLangSwitch();
onLangChange(redrawInNewLanguage);
initSheet();
initMap();
setLegClickHandler((li) => selectLeg(li, true));
initLocation();
initSearch(() => ask(false), () => ask(true));
initUnderstood(() => ask(true));
initOptions();
initJourney();
initGuide();
initLive();
initCoach();
initPwa();
initSwitch();
setSwitchHandler((data) => { closeGuide(); hideAlert(); showResults(data); }); // "I took another one" -> new route
