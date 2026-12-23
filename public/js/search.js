// The search area: example questions, the Fastest / Fewest changes / Deutschlandticket buttons, and voice input.

import { $, esc, storage } from "./util.js";
import { state } from "./state.js";
import { t, getLang } from "./i18n.js";
import { onView } from "./views.js";

const EXAMPLES = ["ex.1", "ex.2", "ex.3"]; // text keys

/** Draw the example questions (again after a language change). */
export function renderExamples() {
  $("ex").innerHTML = EXAMPLES.map((key) => `<button type="button" class="chip" data-q="${esc(t(key))}">${esc(t(key))}</button>`).join("");
}

function initExamples(ask) {
  renderExamples();
  $("ex").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) { $("q").value = b.dataset.q; fitQuestion(); ask(); }
  });
}

function initToggles() {
  const preferButtons = document.querySelectorAll(".tg[data-prefer]");
  preferButtons.forEach((b) => b.addEventListener("click", () => {
    state.prefer = state.prefer === b.dataset.prefer ? null : b.dataset.prefer;
    preferButtons.forEach((x) => x.setAttribute("aria-pressed", x.dataset.prefer === state.prefer));
  }));

  // Deutschlandticket: remembered between visits
  state.dticket = storage.get("dticket") === "1";
  $("dt").setAttribute("aria-pressed", state.dticket);
  $("dt").addEventListener("click", () => {
    state.dticket = !state.dticket;
    $("dt").setAttribute("aria-pressed", state.dticket);
    storage.set("dticket", state.dticket ? "1" : "0");
  });
}

/** "More time" (luggage, pram, slow walker): remembered between visits. The page and the planner both use it. */
function initMoreTime() {
  state.moreTime = storage.get("moretime") === "1";
  $("mt").setAttribute("aria-pressed", state.moreTime);
  $("mt").addEventListener("click", () => {
    state.moreTime = !state.moreTime;
    $("mt").setAttribute("aria-pressed", state.moreTime);
    storage.set("moretime", state.moreTime ? "1" : "0");
  });
}

/** Make the question box exactly as tall as its text (up to a few lines, then it scrolls). */
export function fitQuestion() {
  const q = $("q");
  $("clearq").hidden = !q.value;
  if (!q.offsetParent) return; // not on screen: nothing to measure, home does it when it's shown
  q.style.height = "auto";
  q.style.height = `${q.scrollHeight}px`;
}

/** Speak your question (Chrome, Edge, Safari). The button only shows where the browser supports it. */
function initVoice(ask) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return;
  const mic = $("mic");
  mic.hidden = false;
  let rec = null;
  mic.addEventListener("click", () => {
    if (rec) { rec.stop(); return; }
    rec = new Recognition();
    rec.lang = getLang() === "de" ? "de-DE" : "en-US"; // listen in the page's language
    rec.interimResults = true;
    rec.continuous = true; // don't stop at the first short pause
    mic.classList.add("on");
    // Search only after ~2.5 s of silence (or when the mic is tapped again), not at the first pause.
    let quiet = null, heard = false;
    const me = rec;
    rec.onresult = (e) => {
      heard = true;
      $("q").value = [...e.results].map((r) => r[0].transcript).join("").trim();
      fitQuestion();
      clearTimeout(quiet);
      quiet = setTimeout(() => me.stop(), 2500);
    };
    rec.onend = () => {
      clearTimeout(quiet);
      mic.classList.remove("on");
      rec = null;
      if (heard && $("q").value.trim()) ask();
    };
    rec.onerror = () => { heard = false; };
    rec.start();
  });
}

/**
 * @param {Function} ask       new search with the text in the box
 */
export function initSearch(ask) {
  $("f").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); ask(); });
  // The box grows with the text so the whole question stays visible; Enter searches, Shift+Enter is a new line.
  const q = $("q");
  q.addEventListener("input", fitQuestion);
  addEventListener("resize", fitQuestion);
  onView((v) => { if (v === "home") fitQuestion(); });
  document.fonts?.ready.then(fitQuestion); // the web font changes the text width
  // ✕ empties the box so you can type a new place right away.
  $("clearq").addEventListener("click", () => { q.value = ""; fitQuestion(); q.focus(); });
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("f").requestSubmit(); }
  });
  initExamples(ask);
  initToggles();
  initMoreTime();
  initVoice(ask);
}
