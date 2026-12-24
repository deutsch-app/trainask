// The search area: stations while you type, example questions, the Fastest / Fewest changes / Deutschlandticket buttons, and voice input.

import { $, esc, short, storage } from "./util.js";
import { state } from "./state.js";
import { t, getLang } from "./i18n.js";
import { onView } from "./views.js";
import { toast } from "./dialog.js";
import { suggestions, partOf, putStop, validPicks } from "./suggest.js";
import { spotsServer } from "./api.js";
import { icon } from "./icons.js";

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
  drawMarks();
}

// ---- the places in your question light up, misspelled ones too ----
let marks = [], markedText = "", wait = null; // marks: [start, end] in markedText
/** What still stands at the same place keeps its light while you type on. */
function drawMarks() {
  const text = $("q").value;
  marks = marks.filter(([a, b]) => text.slice(0, b) === markedText.slice(0, b) && !/^[\p{L}\d]/u.test(text.slice(b)));
  let at = 0, html = "";
  for (const [a, b] of marks) { html += `${esc(text.slice(at, a))}<mark>${esc(text.slice(a, b))}</mark>`; at = b; }
  $("q-marks").innerHTML = marks.length ? `${html}${esc(text.slice(at))}` : "";
  $("q-marks").scrollTop = $("q").scrollTop;
}
/** Ask which words are places, a moment after the last letter. */
function findMarks() {
  clearTimeout(wait);
  const text = $("q").value;
  if (text === markedText || text.trim().length < 3 || text.length > 200) return;
  wait = setTimeout(async () => {
    const r = await spotsServer({ text, ...(state.pos ? { lat: state.pos.lat, lon: state.pos.lon } : {}) });
    if (!r || $("q").value !== text) return;
    marks = r.marks; markedText = text;
    drawMarks();
    if (r.read) showRow(r.read);
  }, 300);
}

// ---- stations while you type ----
let picks = {}, list = null; // the stations you tapped: { fromPick, toPick }
/** The row over the suggestions. name: "Did you mean …?"; without one: the destination is in the box, search now or type on. */
function showRow(name = "") {
  const row = $("q-read");
  row.innerHTML = name ? `${icon("pin", 22)}<span>${t("hs.read", { name: `<b>${esc(short(name))}</b>` })}</span>` : `${icon("go", 22)}<span><b>${esc(t("hs.now"))}</b><small>${esc(t("hs.more"))}</small></span>`;
  row.dataset.name = name;
  row.hidden = false;
}
/** The question goes on: the keyboard stays, the cursor waits after the name for "tomorrow at 8". */
function typeOn(text, ready) {
  const q = $("q");
  q.value = `${text.trimEnd()} `;
  marks = []; markedText = "";
  list.shut();
  fitQuestion();
  q.focus();
  q.setSelectionRange(q.value.length, q.value.length);
  findMarks();
  if (ready) showRow();
}
/** A station was tapped: its name goes where you were typing. The search waits for you, there may be a time to add. */
function takeStop(stop) {
  const q = $("q"), name = short(stop.name), done = putStop(q.value, name);
  if (!done) return;
  picks[`${done.role}Pick`] = stop.lat == null ? null : { name, place: `${stop.lat},${stop.lon}`, kind: "station" }; // the built-in big stations are found by their name
  typeOn(done.text, done.ready);
}
/** What you're typing now, if it can be a station: not what follows one you tapped ("… Darmstadt Hbf tomor"). */
function typedStop() {
  const part = partOf($("q").value)?.part ?? null;
  return part && Object.values(picks).some((p) => p && part.startsWith(p.name)) ? null : part;
}
function initStops() {
  list = suggestions($("q"), $("q-hits"), {
    say: $("q-say"), pick: takeStop, near: () => state.pos,
    text: typedStop, most: () => (innerHeight < 700 ? 3 : 4),
    drawn: (n) => $("finder").classList.toggle("typing", n > 0),
  });
  $("q").setAttribute("aria-controls", "q-hits");
  onView((v) => { if (v !== "home") list.shut(); });
}

/** Speak your question (Chrome, Edge, Safari). The button only shows where the browser supports it. */
function initVoice(ask) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return;
  const mic = $("mic");
  mic.hidden = false;
  let rec = null;
  const over = () => { mic.classList.remove("on"); mic.setAttribute("aria-pressed", false); rec = null; };
  over();
  mic.addEventListener("click", () => {
    if (rec) { rec.stop(); return; }
    list.shut();
    rec = new Recognition();
    rec.lang = getLang() === "de" ? "de-DE" : "en-US"; // listen in the page's language
    rec.interimResults = true;
    rec.continuous = true; // don't stop at the first short pause
    mic.classList.add("on");
    mic.setAttribute("aria-pressed", true);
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
      if (rec !== me) return;
      over();
      if (heard && $("q").value.trim()) ask();
    };
    rec.onerror = (e) => { // it always says why; silence and "I tapped it off" are no trouble
      heard = false;
      if (rec === me) over();
      if (/not-allowed/.test(e.error)) toast(t("mic.blocked"), "warn"); // also "service-not-allowed"
      else if (!["no-speech", "aborted"].includes(e.error)) toast(t("mic.none"), "warn");
    };
    try { rec.start(); } catch { over(); toast(t("mic.none"), "warn"); }
  });
}

/**
 * @param {Function} ask  (picks): new search with the text in the box and the stations tapped for it
 */
export function initSearch(ask) {
  $("f").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); $("q-read").hidden = true; list.shut(); ask(validPicks(picks, $("q").value)); });
  // The box grows with the text so the whole question stays visible; Enter searches, Shift+Enter is a new line.
  const q = $("q");
  q.addEventListener("input", () => { $("q-read").hidden = true; fitQuestion(); findMarks(); });
  q.addEventListener("scroll", () => { $("q-marks").scrollTop = q.scrollTop; });
  $("q-read").addEventListener("click", (e) => { const { name } = e.currentTarget.dataset; if (name) typeOn(t("q.to", { to: name }), true); else $("f").requestSubmit(); });
  for (const type of ["pointerdown", "mousedown"]) $("q-read").addEventListener(type, (e) => e.preventDefault()); // the keyboard stays
  addEventListener("resize", fitQuestion);
  onView((v) => { if (v === "home") fitQuestion(); });
  document.fonts?.ready.then(fitQuestion); // the web font changes the text width
  // ✕ empties the box so you can type a new place right away.
  $("clearq").addEventListener("click", () => { $("q-read").hidden = true; q.value = ""; picks = {}; list.shut(); fitQuestion(); q.focus(); });
  initStops();                                     // before the Enter key below: a chosen row takes it first
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("f").requestSubmit(); }
  });
  initExamples(ask);
  initToggles();
  initMoreTime();
  initVoice(ask);
}
