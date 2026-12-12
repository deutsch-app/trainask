// The "I understood" box: how your words were read, with "Did you mean…" buttons to correct a place.

import { $, esc } from "./util.js";
import { state } from "./state.js";
import { t, locale } from "./i18n.js";

let alternatives = {}; // { fromPick: [...], toPick: [...] }

function placeRow(label, place, key, isLast) {
  if (!place) return "";
  alternatives[key] = place.options || [];
  const didYouMean = alternatives[key].length
    ? `<div class="alts">${alternatives[key].map((o, i) => `<button type="button" data-k="${key}" data-i="${i}">${esc(o.name)}?</button>`).join("")}</div>`
    : "";
  return `<div><div class="dot${isLast ? " end" : ""}"></div>${isLast ? "" : '<div class="bar"></div>'}</div>
    <div class="place" style="padding-bottom:${isLast ? 0 : 10}px"><span class="small">${label}</span><br>
      <b>${esc(place.kind === "gps" ? t("loc.current") : place.name)}</b><span class="kind">${esc(t(`kindp.${place.kind || "place"}`))}</span>${didYouMean}</div>`;
}

function whenText(u) {
  if (!u.time) return t(u.arriveBy ? "und.soon" : "und.now");
  const when = new Date(u.time).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  return `${t(u.arriveBy ? "und.arriveBy" : "und.leaveAt")} ${when}`;
}

export function showUnderstood(u) {
  if (!u) { $("und").innerHTML = ""; return; }
  const details = [
    whenText(u),
    u.prefer === "fastest" ? t("und.fastest") : u.prefer === "fewest_changes" ? t("und.fewest") : "",
    u.dticket ? "Deutschlandticket" : "",
    u.early ? t("und.buffer", { n: u.early }) : "",
    u.lateOk ? t("und.lateOk", { n: u.lateOk }) : "",
  ].filter(Boolean).join(" · ");
  $("und").innerHTML = `<div class="und anim"><div class="lbl">${t("und.label")}</div>
    <div class="route">${placeRow(t("und.from"), u.from, "fromPick")}${placeRow(t("und.to"), u.to, "toPick", true)}</div>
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
