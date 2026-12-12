// The connection cards you swipe through ("06:28 – 07:58 · 2 min early · leaves in 12 min").

import { $, esc, hm, dur, dayLabel, changesText, minutesFromNow, buzz } from "./util.js";
import { colorOf, isWalk } from "./transport.js";
import { state, currentTrip } from "./state.js";
import { renderJourney } from "./journey.js";
import { drawTrip } from "./map.js";

/** A coloured bar showing the trip at a glance: walk · S3 · U4 · Bus 30. */
function journeyBar(trip) {
  return `<div class="jbar">${trip.legs.map((l) => isWalk(l)
    ? `<i class="w" style="flex:${Math.max(l.minutes, 2)}"></i>`
    : `<i style="flex:${Math.max(l.minutes, 4)};background:${colorOf(l.mode)}">${esc(l.line)}</i>`).join("")}</div>`;
}

const firstDeparture = (trip) => (trip.legs.find((l) => !isWalk(l)) || trip.legs[0]).dep;

export function countdown(iso) {
  const m = minutesFromNow(iso);
  if (m < 0) return "departed";
  if (m === 0) return "leaves now";
  if (m < 60) return `leaves in ${m} min`;
  return `leaves ${dayLabel(iso) ? dayLabel(iso) + " " : ""}at ${hm(iso)}`;
}

/** For "arrive by" questions: green "10 min early" or orange "15 min late". */
function arrivalTag(trip) {
  if (trip.vsTarget == null) return "";
  if (trip.vsTarget > 0) return `<span class="tag lt">${trip.vsTarget} min late</span>`;
  return `<span class="tag ok">${trip.vsTarget < 0 ? `${-trip.vsTarget} min early` : "on time"}</span>`;
}

export function renderOptions() {
  const { trips } = state;
  const fastest = Math.min(...trips.map((t) => t.minutes));
  const fewest = Math.min(...trips.map((t) => t.transfers));
  const differ = (f) => new Set(trips.map(f)).size > 1; // only label "Fastest" when options actually differ

  $("opts").innerHTML = trips.map((t, i) => {
    const tags = [
      t.minutes === fastest && differ((x) => x.minutes) ? "Fastest" : "",
      t.transfers === fewest && differ((x) => x.transfers) ? "Fewest changes" : "",
    ].filter(Boolean);
    const dep = firstDeparture(t), soon = minutesFromNow(dep);
    return `<button type="button" class="opt anim" style="--d:${i * 70}ms" data-i="${i}" aria-pressed="${i === state.sel}">
      ${dayLabel(t.start) ? `<div class="small" style="font-weight:700">${esc(dayLabel(t.start))}</div>` : ""}
      <div class="t">${hm(t.start)} – ${hm(t.end)}</div>
      ${journeyBar(t)}
      <div class="m">${arrivalTag(t)}<span>${dur(t.minutes)}</span><span>${changesText(t.transfers)}</span>${tags.map((x) => `<span class="tag">${x}</span>`).join("")}</div>
      <div class="cd${soon >= 0 && soon <= 10 ? " soon" : ""}" data-cd="${esc(dep)}">${countdown(dep)}</div>
    </button>`;
  }).join("");
}

function selectTrip(i) {
  state.sel = i;
  state.activeLeg = null;
  buzz();
  document.querySelectorAll(".opt").forEach((el, j) => el.setAttribute("aria-pressed", j === i));
  renderJourney({ fresh: true });
  drawTrip(currentTrip());
}

export function initOptions() {
  $("opts").addEventListener("click", (e) => {
    const card = e.target.closest(".opt");
    if (card) selectTrip(+card.dataset.i);
  });
  // keep "leaves in 7 min" ticking
  setInterval(() => document.querySelectorAll("[data-cd]").forEach((el) => {
    el.textContent = countdown(el.dataset.cd);
    const m = minutesFromNow(el.dataset.cd);
    el.classList.toggle("soon", m >= 0 && m <= 10);
  }), 20000);
}
