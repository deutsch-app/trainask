// "Where is it now?" popup: a small map with the bus / tram / train on its line, updated every 20 s.
// The position comes from the live timetable (see src/vehicle.js) – there is no open GPS feed in Germany.

import { esc, hm } from "./util.js";
import { t } from "./i18n.js";
import { kindOf, colorOf } from "./transport.js";
import { vehicleServer } from "./api.js";
import { addTiles } from "./map.js";
import { RIDE_ICON } from "./coach.js";
import { state } from "./state.js";
import { locate } from "./vehpos.js";

let box = null, fetchTimer = null, tickTimer = null, lmap = null, layer = null, marker = null;
let v = null, fetchedAt = 0, first = true;

function close() {
  clearInterval(fetchTimer);
  clearInterval(tickTimer);
  lmap?.remove();
  box?.remove();
  box = lmap = layer = marker = v = null;
}

function statusText(w) {
  const s = v.stops, next = s[w.next], prev = s[w.prev];
  const late = v.delay > 0 ? ` · <b class="late">${t("veh.late", { n: v.delay })}</b>` : v.delay === 0 && v.realTime ? ` · <b class="ok">${t("veh.onTime")}</b>` : "";
  if (w.status === "before") return t("veh.before", { stop: esc(next.name), time: hm(next.dep) }) + late;
  if (w.status === "done") return t("veh.done", { stop: esc(prev.name), time: hm(prev.arr) });
  if (w.status === "at") return t("veh.at", { stop: esc(prev.name), time: hm(prev.dep) }) + late;
  return t("veh.between", { a: esc(prev.name), b: esc(next.name), time: hm(next.arr) }) + late;
}

/** Every second: move the vehicle along its line by the live times (no server call). */
function tick() {
  if (!box || !v) return;
  const w = locate(v.stops, v.path, Date.now());
  const ago = Math.round((Date.now() - fetchedAt) / 1000);
  box.querySelector(".vtxt").innerHTML = statusText(w)
    + `<br><small>${v.realTime ? t("veh.updated", { s: ago }) : t("veh.planned")}</small>`;
  if (!lmap || !w.pos) return;
  if (first) { lmap.setView(w.pos, 15); first = false; }
  if (!marker) {
    marker = L.marker(w.pos, { zIndexOffset: 1000, icon: L.divIcon({ className: "", html: `<div class="me big veh">${RIDE_ICON[kindOf(v.mode)] || "🚆"}</div>`, iconSize: [36, 36], iconAnchor: [18, 18] }) }).addTo(lmap);
  } else marker.setLatLng(w.pos);
  if (box.classList.contains("follow")) lmap.panTo(w.pos, { animate: true, duration: 0.9 });
}

/** After each fetch: the line, its stops and you. */
function drawLine(mine) {
  box.querySelector(".vhead b").textContent = `${RIDE_ICON[kindOf(v.mode)] || "🚆"} ${v.line} → ${v.headsign}`;
  if (!lmap) return;
  if (first && !v.pos && v.path.length > 1) { lmap.fitBounds(v.path, { padding: [20, 20] }); first = false; }
  layer.clearLayers();
  const color = colorOf(v.mode);
  if (v.path.length > 1) L.polyline(v.path, { color, weight: 5, opacity: 0.85 }).addTo(layer);
  v.stops.forEach((s, i) => {
    if (!s.pos) return;
    const yours = mine.has(s.name);
    L.circleMarker(s.pos, { radius: yours ? 7 : 4, color: "#fff", weight: 2, fillColor: yours ? "#d62828" : color, fillOpacity: 1 })
      .bindTooltip(`${esc(s.name)} · ${hm(i ? s.arr : s.dep)}`).addTo(layer);
  });
  if (state.pos) L.circleMarker([state.pos.lat, state.pos.lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#2f6fd6", fillOpacity: 1 }).addTo(layer);
}

/** Open the popup for a ride leg ({ tripId, line, from, to }). */
export async function openVehicle(leg) {
  close();
  first = true;
  box = document.createElement("div");
  box.className = "pickbg follow";
  box.innerHTML = `<div class="pickbox vbox" role="dialog" aria-modal="true">
    <div class="vhead"><b>${esc(leg.line)}</b><button type="button" class="vx" aria-label="${t("veh.close")}">✕</button></div>
    <div class="vmap"></div><div class="vtxt">${t("veh.loading")}</div>
    <small class="vnote">${t("veh.note")}</small></div>`;
  box.addEventListener("click", (e) => { if (e.target === box || e.target.closest(".vx")) close(); });
  document.body.append(box);
  if (window.L) {
    lmap = L.map(box.querySelector(".vmap"), { zoomControl: false, attributionControl: false });
    addTiles(lmap);
    layer = L.layerGroup().addTo(lmap);
    lmap.on("dragstart", () => box?.classList.remove("follow")); // you moved the map: stop following
  }
  const mine = new Set([leg.from, leg.to]);
  const load = async () => {
    try {
      const fresh = await vehicleServer({ tripId: leg.tripId });
      if (!box) return;
      v = fresh; fetchedAt = Date.now();
      drawLine(mine);
      tick();
    } catch (e) { if (box && !v) box.querySelector(".vtxt").textContent = e.message; }
  };
  await load();
  fetchTimer = setInterval(load, 15000); // fresh delays
  tickTimer = setInterval(tick, 1000);   // smooth movement
}
