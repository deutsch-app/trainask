// The search area: example questions, the Fastest / Fewest changes / Deutschlandticket buttons, and voice input.

import { $, esc, storage } from "./util.js";
import { state } from "./state.js";

const EXAMPLES = [
  ["to Munich tomorrow at 9", "Plain language, any time"],
  ["from Berlin Hbf to Hamburg, fewest changes", "Tell it what you prefer"],
  ["to Frankfurt airport, arrive by 18:00", "Arrive-by planning"],
];
const ARROW = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

function initExamples(ask) {
  $("ex").innerHTML = EXAMPLES.map(([q, hint]) =>
    `<button type="button" data-q="${esc(q)}">${ARROW}<div>${esc(q)}<span>${esc(hint)}</span></div></button>`).join("");
  $("ex").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) { $("q").value = b.dataset.q; ask(); }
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
    rec.lang = navigator.language || "en-US";
    rec.interimResults = true;
    mic.classList.add("on");
    rec.onresult = (e) => {
      $("q").value = [...e.results].map((r) => r[0].transcript).join("");
      if (e.results[e.results.length - 1].isFinal) ask();
    };
    rec.onend = rec.onerror = () => { mic.classList.remove("on"); rec = null; };
    rec.start();
  });
}

/**
 * @param {Function} ask       new search with the text in the box
 * @param {Function} askAgain  same question again (keeps "Did you mean" choices) – used by the buttons
 */
export function initSearch(ask, askAgain) {
  $("f").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); ask(); });
  initExamples(ask);
  initToggles(askAgain);
  initVoice(ask);
}
