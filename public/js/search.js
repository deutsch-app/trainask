// The search area: example questions, the Fastest / Fewest changes / Deutschlandticket buttons, and voice input.

import { $, esc, storage } from "./util.js";
import { state } from "./state.js";
import { t, getLang } from "./i18n.js";

const EXAMPLES = ["ex.1", "ex.2", "ex.3"]; // text keys; "ex.1h" is the hint below
const ARROW = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

/** Draw the example questions (again after a language change). */
export function renderExamples() {
  $("ex").innerHTML = EXAMPLES.map((key) => {
    const q = t(key), hint = t(key + "h");
    return `<button type="button" data-q="${esc(q)}">${ARROW}<div>${esc(q)}<span>${esc(hint)}</span></div></button>`;
  }).join("");
}

function initExamples(ask) {
  renderExamples();
  $("ex").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) { $("q").value = b.dataset.q; fitQuestion(); ask(); }
  });
}

function initToggles(askAgain) {
  const preferButtons = document.querySelectorAll(".tg[data-prefer]");
  preferButtons.forEach((b) => b.addEventListener("click", () => {
    state.prefer = state.prefer === b.dataset.prefer ? null : b.dataset.prefer;
    preferButtons.forEach((x) => x.setAttribute("aria-pressed", x.dataset.prefer === state.prefer));
    if (state.lastText) askAgain();
  }));

  // Deutschlandticket: remembered between visits
  state.dticket = storage.get("dticket") === "1";
  $("dt").setAttribute("aria-pressed", state.dticket);
  $("dt").addEventListener("click", () => {
    state.dticket = !state.dticket;
    $("dt").setAttribute("aria-pressed", state.dticket);
    storage.set("dticket", state.dticket ? "1" : "0");
    if (state.lastText) askAgain();
  });
}

/** Make the question box exactly as tall as its text (up to a few lines, then it scrolls). */
export function fitQuestion() {
  const q = $("q"), f = $("f");
  // Long question: text gets the full width and the buttons move to a row underneath.
  f.classList.remove("multi");
  q.style.height = "auto";
  if (q.scrollHeight > parseFloat(getComputedStyle(q).lineHeight) * 1.6 + 20) {
    f.classList.add("multi");
    q.style.height = "auto";
  }
  q.style.height = `${q.scrollHeight}px`;
  $("clearq").hidden = !q.value;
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
 * @param {Function} askAgain  same question again (keeps "Did you mean" choices) – used by the buttons
 */
export function initSearch(ask, askAgain) {
  $("f").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); ask(); });
  // The box grows with the text so the whole question stays visible; Enter searches, Shift+Enter is a new line.
  const q = $("q");
  q.addEventListener("input", fitQuestion);
  addEventListener("resize", fitQuestion);
  document.fonts?.ready.then(fitQuestion); // the web font changes the text width
  // ✕ empties the box so you can type a new place right away.
  $("clearq").addEventListener("click", () => { q.value = ""; fitQuestion(); q.focus(); });
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("f").requestSubmit(); }
  });
  initExamples(ask);
  initToggles(askAgain);
  initVoice(ask);
}
