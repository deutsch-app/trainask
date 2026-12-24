// "Where is it now?" popup: a small map with the bus / tram / train on its line, updated every 20 s.
// The position comes from the live timetable (see src/vehicle.js) – there is no open GPS feed in Germany.

import { esc, hm, short, lateLook, towards, bare } from "./util.js";
import { t } from "./i18n.js";
import { iconOf, colorOf } from "./transport.js";
import { vehicleServer } from "./api.js";
import { addTiles } from "./map.js";
import { icon } from "./icons.js";
import { state } from "./state.js";
import { locate } from "./vehpos.js";
import { stopStrip, observeStrip } from "./rails.js";
import { now } from "./clock.js";
import { layer as overScreen } from "./views.js";

let box = null, fetchTimer = null, tickTimer = null, lmap = null, layer = null, marker = null;
let v = null, fetchedAt = 0, part = "", step = null;

function close() {
  clearInterval(fetchTimer);
  clearInterval(tickTimer);
  lmap?.remove();
  const old = box;
  box = lmap = layer = marker = v = null;
  if (old?.open) old.close(); // gives the focus back to the button that opened it
  old?.remove();
  step?.(); // the phone's back button has nothing to close any more
  step = null;
}

function statusText(w) {
  const s = v.stops, next = s[w.next], prev = s[w.prev];
  const late = v.delay > 0 ? ` · <b class="${lateLook(v.delay) === "late" ? "late" : ""}">${t("veh.late", { n: v.delay })}</b>` : v.delay === 0 && v.realTime ? ` · <b class="ok">${t("veh.onTime")}</b>` : "";
  if (w.status === "before") return t("veh.before", { stop: esc(next.name), time: hm(next.dep) }) + late;
  if (w.status === "done") return t("veh.done", { stop: esc(prev.name), time: hm(prev.arr) });
  if (w.status === "at") return t("veh.at", { stop: esc(prev.name), time: hm(prev.dep) }) + late;
  return t("veh.between", { a: esc(prev.name), b: esc(next.name), time: hm(next.arr) }) + late;
}

/** Every second: move the vehicle along its line by the live times (no server call). */
function tick() {
  if (!box || !v) return;
  box.querySelector(".vnote").hidden = !v.realTime; // "worked out from the live times": only if there are any
  const w = locate(v.stops, v.path, now());
  const ago = Math.round((Date.now() - fetchedAt) / 1000);
  box.querySelector(".vtxt").innerHTML = statusText(w)
    + `<br><small>${v.realTime ? t("veh.updated", { s: ago }) : t("veh.planned")}</small>`;
  if (!lmap || !w.pos) return;
  if (!marker) {
    marker = L.marker(w.pos, { keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: "", html: `<div class="me big veh">${icon(iconOf(v.mode), 22)}</div>`, iconSize: [36, 36], iconAnchor: [18, 18] }) }).addTo(lmap);
  } else marker.setLatLng(w.pos);
  // the map shows the stretch between two stops, both with their names; it only moves on with the next stretch
  const ends = [w.prev, w.next].filter((i) => i != null && v.stops[i].pos), key = ends.join();
  if (key === part) return;
  part = key;
  names.forEach((n) => n.remove());
  names = [...new Set(ends)].map((i) => L.tooltip({ permanent: true, direction: "top", offset: [0, i === w.prev && w.status === "at" ? -20 : -6], className: "stopname" })
    .setLatLng(v.stops[i].pos).setContent(nameOf(i)).addTo(lmap));
  if (box.classList.contains("follow")) fit([...ends.map((i) => v.stops[i].pos), w.pos]);
}
const fit = (points) => lmap.fitBounds(points, { padding: [46, 46], maxZoom: 15, animate: !matchMedia("(prefers-reduced-motion:reduce)").matches });

let names = []; // the two names on the map
const nameOf = (i) => `${esc(short(v.stops[i].name))} · ${hm(i ? v.stops[i].arr : v.stops[i].dep)}`;
/** After each fetch: the line, its stops and you. */
function drawLine(mine, leg) {
  const strip = stopStrip({ ride: { line: v.line, mode: v.mode }, stops: v.stops.map((s) => ({ name: s.name, arr: s.arr, dep: s.dep, yours: mine.has(s.name) })) });
  const at = box.querySelector(".vstrip");
  if (at.dataset.stops !== strip) { at.dataset.stops = strip; at.innerHTML = strip; observeStrip(at.firstElementChild); }
  const way = short(towards({ line: v.line, headsign: v.headsign, last: [v.stops.at(-1)?.name, leg.last].find((name) => !bare(name)), to: leg.to }));
  box.querySelector(".vhead b").textContent = way === v.line ? way : `${v.line} → ${way}`;
  if (!lmap) return;
  if (!part && v.path.length > 1) lmap.fitBounds(v.path, { padding: [20, 20], animate: false }); // a start for the map; tick() goes closer
  layer.clearLayers();
  part = "";
  const color = colorOf(v.mode);
  if (v.path.length > 1) L.polyline(v.path, { color, weight: 5, opacity: 0.85 }).addTo(layer);
  v.stops.forEach((s, i) => {
    if (!s.pos) return;
    const yours = mine.has(s.name);
    L.circleMarker(s.pos, { radius: yours ? 7 : 5, color: "#07131f", weight: 2, fillColor: yours ? "#ffcf33" : color, fillOpacity: 1 })
      .bindTooltip(nameOf(i)).addTo(layer);
  });
  if (state.pos) L.circleMarker([state.pos.lat, state.pos.lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#2f6fd6", fillOpacity: 1 }).addTo(layer);
}

/** Open the popup for a ride leg ({ tripId, line, from, to }). */
export async function openVehicle(leg) {
  close();
  part = "";
  box = document.createElement("dialog");
  box.className = "vbox follow";
  box.setAttribute("aria-labelledby", "vname");
  box.innerHTML = `<div class="vhead"><b id="vname">${esc(leg.line)}</b><button type="button" class="vx round" aria-label="${t("veh.close")}">${icon("x")}</button></div>
    <div class="vstrip"></div><div class="vmap"></div><div class="vtxt">${t("veh.loading")}</div>
    <small class="vnote" hidden>${t("veh.note")}</small>`;
  box.addEventListener("click", (e) => { if (e.target === box || e.target.closest(".vx")) close(); });
  box.addEventListener("close", (e) => { if (e.target === box) close(); }); // also Escape
  document.body.append(box);
  box.showModal();
  step = overScreen(close);
  if (window.L) {
    lmap = L.map(box.querySelector(".vmap"), { zoomControl: false, attributionControl: false });
    addTiles(lmap);
    layer = L.layerGroup().addTo(lmap);
    lmap.on("dragstart", () => box?.classList.remove("follow")); // you moved the map: stop following
  }
  const mine = new Set([leg.from, leg.to]), self = box; // an answer for a popup that is closed by now is ignored
  const load = async () => {
    try {
      const fresh = await vehicleServer({ tripId: leg.tripId });
      if (box !== self) return;
      v = fresh; fetchedAt = Date.now();
      if (box.classList.contains("none")) { box.classList.remove("none"); lmap?.invalidateSize(); }
      drawLine(mine, leg);
      tick();
    } catch (e) { if (box === self && !v) { box.classList.add("none"); box.querySelector(".vtxt").textContent = e.message; } }
  };
  await load();
  if (box !== self) return;
  fetchTimer = setInterval(load, 15000); // fresh delays
  tickTimer = setInterval(tick, 1000);   // smooth movement
}
