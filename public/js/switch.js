// "🔀 Took another one?" – you got on a different bus / tram / train than planned.
// Shows what just left / is leaving your stop; you tap the one you're on, and the rest of the trip is planned from it.

import { $, esc, hm, metersBetween, minutesFromNow, buzz, isPhone } from "./util.js";
import { t } from "./i18n.js";
import { colorOf, stopWord } from "./transport.js";
import { state, currentTrip } from "./state.js";
import { departuresServer, switchServer } from "./api.js";
import { setSnap } from "./sheet.js";

let list = [];
let onNewTrip = () => {};
/** main.js: how to show the new trip (same as a normal answer). */
export const setSwitchHandler = (fn) => { onNewTrip = fn; };

const close = () => { $("switch").hidden = true; $("switch").innerHTML = ""; };
const panel = (body) => {
  $("switch").innerHTML = `<div class="swbox"><div class="swhead"><b>${t("switch.title")}</b>
    <button type="button" class="gx" data-sw="close" aria-label="${esc(t("switch.close"))}">✕</button></div>${body}</div>`;
  $("switch").hidden = false;
  if (isPhone()) setSnap("full");
  $("switch").scrollIntoView({ block: "start", behavior: "smooth" });
};

/** Open the picker for ride `li` of the trip on screen. */
export async function openSwitch(li) {
  const ride = currentTrip().legs[li];
  // at the planned stop (or no GPS): its departures; somewhere else: the stop nearest you
  const nearPlanned = !state.pos || !ride.fromPos || metersBetween([state.pos.lat, state.pos.lon], ride.fromPos) < 400;
  const body = nearPlanned && ride.fromStopId ? { stopId: ride.fromStopId } : state.pos ? { lat: state.pos.lat, lon: state.pos.lon } : { stopId: ride.fromStopId };
  panel(`<p class="small">${t("switch.loading")}</p>`);
  try {
    const data = await departuresServer(body);
    list = data.departures;
    panel(`<p class="small">${esc(data.stop)} · ${t("switch.hint")}</p><div class="swlist">${list.map((d, i) => {
      const m = minutesFromNow(d.dep);
      const when = m < 0 ? t("switch.ago", { n: -m }) : m === 0 ? t("cd.now") : t("switch.in", { n: m });
      const where = d.track ? ` · ${stopWord({ mode: d.mode })} ${esc(d.track)}` : "";
      return `<button type="button" data-sw="${i}" class="${m < 0 ? "gone" : ""}">
        <span class="pill" style="background:${colorOf(d.mode)}">${esc(d.line)}</span>
        <span class="swto">→ ${esc(d.headsign)}<small>${hm(d.dep)} · ${when}${where}</small></span></button>`;
    }).join("")}</div>`);
    // start the list at what's leaving about now (the one you most likely just got on)
    const box = $("switch").querySelector(".swlist");
    const nowIndex = list.findIndex((d) => minutesFromNow(d.dep) >= -3);
    const row = box?.children[Math.max(0, nowIndex)];
    if (row) box.scrollTop = row.offsetTop - box.offsetTop;
  } catch (e) {
    panel(`<p class="small">${esc(e.message)}</p>`);
  }
}

async function pick(d) {
  buzz();
  panel(`<p class="small">${t("switch.planning", { line: esc(d.line) })}</p>`);
  try {
    const data = await switchServer({ tripId: d.tripId, stopId: d.stopId, to: state.lastQuery.to, prefer: state.lastQuery.prefer, dticket: state.lastQuery.dticket });
    close();
    onNewTrip(data);
  } catch (e) {
    panel(`<p class="small">${esc(e.message)}</p>`);
  }
}

export function initSwitch() {
  $("switch").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sw]");
    if (!b) return;
    if (b.dataset.sw === "close") close();
    else pick(list[+b.dataset.sw]);
  });
}
