// Starts the page and connects the parts. The flow of one question:
//
//   search.js (you type)  ->  ask() here  ->  server /api/ask
//        -> understood.js (what was understood)  -> options.js (connection cards)
//        -> journey.js (steps)  -> map.js (route)  -> live.js (updates every minute)
//
// Other parts: sheet.js (phone bottom sheet), guide.js (step-by-step mode),
// pace.js (walk / jog / run coach), location.js (GPS).

import { $, esc, isPhone, restartAnimation } from "./util.js";
import { state, currentTrip } from "./state.js";
import { askServer } from "./api.js";
import { initSheet, setSnap } from "./sheet.js";
import { initMap, drawTrip, clearRoute, setLegClickHandler } from "./map.js";
import { initLocation } from "./location.js";
import { initSearch } from "./search.js";
import { initUnderstood, showUnderstood } from "./understood.js";
import { initOptions, renderOptions } from "./options.js";
import { initJourney, renderJourney, selectLeg } from "./journey.js";
import { initGuide } from "./guide.js";
import { initLive, startLive, stopLive, hideAlert } from "./live.js";
import { initCoach } from "./pace.js";

const SPARKLE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg>';

/** Clear everything from the previous search. */
function resetResults() {
  $("err").textContent = "";
  $("answer").innerHTML = "";
  $("empty").hidden = true;
  $("optsWrap").hidden = true;
  $("journey").hidden = true;
  $("coach").hidden = true;
  Object.assign(state, { trips: [], sel: 0, activeLeg: null, lastQuery: null });
  stopLive();
  hideAlert();
  $("guide").hidden = true;
  document.body.classList.remove("guiding");
  clearRoute();
}

/** Show a successful answer. */
function showResults(data) {
  Object.assign(state, { trips: data.trips, sel: 0, activeLeg: null, lastQuery: data.query });
  restartAnimation($("answer"), "anim");
  if (data.answer) $("answer").innerHTML = `${SPARKLE}<span>${esc(data.answer)}</span>`;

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
    state.lastUnderstood = data.understood;
    showUnderstood(data.understood);
    if (!ok) throw new Error(data.error || "Something went wrong.");
    showResults(data);
  } catch (e) {
    $("err").textContent = e.message;
  } finally {
    $("loading").hidden = true;
    $("go").disabled = false;
  }
}

// ---- start ----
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
