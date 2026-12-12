// The "I understood" box: how your words were read, with "Did you mean…" buttons to correct a place.

import { $, esc } from "./util.js";
import { state } from "./state.js";

let alternatives = {}; // { fromPick: [...], toPick: [...] }

function placeRow(label, place, key, isLast) {
  if (!place) return "";
  alternatives[key] = place.options || [];
  const didYouMean = alternatives[key].length
    ? `<div class="alts">${alternatives[key].map((o, i) => `<button type="button" data-k="${key}" data-i="${i}">${esc(o.name)}?</button>`).join("")}</div>`
    : "";
  return `<div><div class="dot${isLast ? " end" : ""}"></div>${isLast ? "" : '<div class="bar"></div>'}</div>
    <div class="place" style="padding-bottom:${isLast ? 0 : 10}px"><span class="small">${label}</span><br>
      <b>${esc(place.name)}</b><span class="kind">${esc(place.kind || "place")}</span>${didYouMean}</div>`;
}

function whenText(u) {
  if (!u.time) return u.arriveBy ? "Arrive soon" : "Leaving now";
  const when = new Date(u.time).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  return `${u.arriveBy ? "Arrive by" : "Leave at"} ${when}`;
}

export function showUnderstood(u) {
  if (!u) { $("und").innerHTML = ""; return; }
  const details = [
    whenText(u),
    u.prefer === "fastest" ? "fastest" : u.prefer === "fewest_changes" ? "fewest changes" : "",
    u.dticket ? "Deutschlandticket" : "",
    u.early ? `${u.early} min buffer` : "",
    u.lateOk ? `also showing up to ${u.lateOk} min late` : "",
  ].filter(Boolean).join(" · ");
  $("und").innerHTML = `<div class="und anim"><div class="lbl">I UNDERSTOOD</div>
    <div class="route">${placeRow("From", u.from, "fromPick")}${placeRow("To", u.to, "toPick", true)}</div>
    <div class="said">${esc(details)} · <i>"${esc(state.lastText)}"</i></div></div>`;
}

/** onPick(): search again after the user chose a "Did you mean…" place. */
export function initUnderstood(onPick) {
  $("und").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]");
    if (!b) return;
    state.picks[b.dataset.k] = alternatives[b.dataset.k][+b.dataset.i];
    onPick();
  });
}
