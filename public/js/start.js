// "Where do you start?": asked when the question names no start and there is no location. "Where do you want to go?": when it
// names no destination; what was understood (start, time) stays. The same place on the screen
// also asks "which trip do you mean?" when a question has several. One tap goes on with the same question.

import { $, esc, isPhone, short, storage } from "./util.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { state } from "./state.js";
import { suggestions, withPlaces } from "./suggest.js";
import { savedPlaces } from "./home.js";
import { locate } from "./location.js";

const read = (key) => { try { return JSON.parse(storage.get(key)); } catch { return null; } };
let again = () => {};      // again(picks): ask the same question with this start
let showing = null, chips = [], list = null;

/** Where you started (or went) lately, each place once. */
function recentPlaces(end) {
  const seen = new Set();
  return (read("recent") || []).map((r) => r[end]).filter((p) => p?.place && !seen.has(short(p.name)) && seen.add(short(p.name))).slice(0, 3);
}

const chipRow = () => (chips.length ? `<div class="chips">${chips.map((c, i) => `<button type="button" class="chip" data-start="${i}">${c.icon ? icon(c.icon, 18) : ""}${esc(c.label)}</button>`).join("")}</div>` : "");
const form = (title, hint) => `<h2 id="r-startt">${esc(t(title))}</h2>
    <form><div class="sw-box"><input id="sw-in" type="text" enterkeyhint="go" autocomplete="off" autocorrect="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="sw-list" aria-autocomplete="list" placeholder="${esc(t(hint))}" aria-labelledby="r-startt"><button class="btn main" aria-label="${esc(t("sw.go"))}">${icon("go")}</button></div>
      <ul class="hits" id="sw-list" role="listbox" aria-label="${esc(t("hs.label"))}" hidden></ul><p class="sr" id="sw-say" role="status"></p></form>`;
function endQuestion() {
  const saved = savedPlaces(), from = short(state.lastUnderstood?.from?.name);
  chips = [...["home", "work"].filter((k) => saved[k]).map((k) => ({ label: t(`place.${k}`), icon: k, picks: { toText: saved[k] } })), ...recentPlaces("to").filter((p) => short(p.name) !== from).map((p) => ({ label: short(p.name), picks: { toPick: p } }))];
  return form("sw.to", "sw.toPh") + chipRow();
}

function startQuestion() {
  const saved = savedPlaces(), first = (name) => String(name || "").split(",")[0].trim().toLowerCase();
  const toHome = saved.home && withPlaces(state.lastText, saved).text?.includes(saved.home), dest = short(state.lastUnderstood?.to?.name);
  const home = !toHome && saved.home;
  chips = [...(home ? [{ label: t("place.home"), icon: "home", picks: { fromText: home } }] : []), ...recentPlaces("from").filter((p) => first(p.name) !== first(saved.home) && short(p.name) !== dest).map((p) => ({ label: short(p.name), picks: { fromPick: p } }))];
  return `${form("sw.title", "sw.ph")}
    ${chipRow()}
    ${navigator.geolocation ? `<button type="button" class="btn wide" id="sw-here">${icon("pin", 20)}<span>${esc(t("sw.here"))}</span></button><p class="sw-note" id="sw-note" role="status"></p>` : ""}`;
}

function draw(html) {
  $("r-start").innerHTML = html;
  $("r-start").hidden = false;
}

/** What was typed or tapped, for this end of the trip. */
const answer = (s) => { const end = showing?.what === "to" ? "to" : "from"; return s.lat == null ? { [`${end}Text`]: s.name } : { [`${end}Pick`]: { name: short(s.name), place: `${s.lat},${s.lon}`, kind: "station" } }; };
/** The question has no start, or (what = "to") no destination. */
export function askStart(what = "start") {
  showing = { what };
  draw(what === "to" ? endQuestion() : startQuestion());
  list = suggestions($("sw-in"), $("sw-list"), {
    say: $("sw-say"), near: () => state.pos, most: () => (innerHeight < 700 ? 3 : 4),
    pick: (s) => again(answer(s)),
  });
  if (!isPhone()) $("sw-in").focus({ preventScroll: true }); // on a phone the keyboard would cover the quick choices
}

/** The question has several trips: list = [{ from, to }]. two: it has just two places, and nothing says which one is the start. */
export function askWhich(list, two = false) {
  showing = { what: "which", list, two };
  draw(`<h2 id="r-startt">${esc(t(two ? "choose.two" : "choose.lead"))}</h2><div class="stack">${list.map((x, i) => `<button type="button" class="btn wide" data-trip="${i}"><span>${esc(x.from ? short(x.from) : t("loc.yours"))} → ${esc(short(x.to))}</span></button>`).join("")}</div>`);
}

export function hideStart() {
  showing = list = null;
  if ($("r-start").contains(document.activeElement)) $("v-results").focus({ preventScroll: true });
  $("r-start").hidden = true;
  $("r-start").replaceChildren();
}

/** After a language change: the same question, with what you typed so far. */
export function renderStart() {
  if (!showing) return;
  const typed = $("sw-in")?.value || "";
  if (showing.what === "which") return askWhich(showing.list, showing.two);
  askStart(showing.what);
  $("sw-in").value = typed;
}

async function useLocation(button) {
  const label = button.querySelector("span"), note = $("sw-note");
  button.disabled = true;
  label.textContent = t("loc.finding");
  note.textContent = "";
  const how = await locate();
  if (!button.isConnected) return;       // another start was chosen meanwhile
  button.disabled = false;
  label.textContent = t("sw.here");
  if (how === "ok") again({});
  else if (how === "blocked") note.textContent = t("loc.blocked");
}

export function initStart(repeat) {
  again = repeat;
  const box = $("r-start");
  box.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("sw-in").value.trim(), stop = text && list?.best(true);
    if (!text) return $("sw-in").focus();
    again(answer(stop?.lat != null ? stop : { name: text }));
  });
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "sw-here") useLocation(b);
    else if (b.dataset.start) again(chips[+b.dataset.start].picks);
    else if (b.dataset.trip) again({ trip: +b.dataset.trip });
  });
}
