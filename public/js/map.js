// The map (Leaflet + OpenStreetMap): drawing the route, zooming to steps, your position.

import { $, esc, hm, isPhone } from "./util.js";
import { colorOf, isWalk, stopWord } from "./transport.js";
import { getCover } from "./sheet.js";
import { getConfig } from "./api.js";
import { t } from "./i18n.js";

let map = null;
let routeLayer = null;
let legLayers = [];      // one layer group per leg, so a step can be highlighted
let routeBounds = null;
let meMarker = null;
let meIcon = null;       // emoji on your position (🚆 🚌 🚶 …) or null for the plain blue dot
let onLegClick = () => {};

/** What happens when a leg on the map is tapped (set by main.js). */
export const setLegClickHandler = (fn) => { onLegClick = fn; };

export function initMap() {
  if (!window.L) return; // map library didn't load (offline?) – the rest of the app still works
  map = L.map("map", { zoomControl: !isPhone() }).setView([51.1, 10.4], 6);
  routeLayer = L.layerGroup().addTo(map);
  $("fitBtn").addEventListener("click", showWholeRoute);

  // Map style: CARTO if a CARTO_KEY is set on the server, otherwise standard OpenStreetMap (no key needed)
  addTiles(map);
}

/** Put the map background (CARTO or OpenStreetMap) on a Leaflet map – also used by the small live-position map. */
export function addTiles(m) {
  // Clean CARTO styles that match the app: Positron (light grey) / Dark Matter (charcoal), following light/dark mode.
  // Default: OpenFreeMap (free, no key, no limits) – "positron" light grey / "dark", following light/dark mode.
  // CARTO_KEY on the server: CARTO instead. If the vector map can't run (no WebGL): OpenStreetMap in grey.
  getConfig().then(({ cartoKey }) => {
    const osm = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
    const dark = matchMedia("(prefers-color-scheme: dark)");
    if (!cartoKey && L.maplibreGL && window.maplibregl?.supported?.() !== false) {
      const style = () => `https://tiles.openfreemap.org/styles/${dark.matches ? "fiord" : "positron"}`;
      const gl = L.maplibreGL({ style: style(), attribution: `<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> ${osm}` }).addTo(m);
      dark.addEventListener?.("change", () => gl.getMaplibreMap().setStyle(style()));
      return;
    }
    if (!cartoKey) {
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: osm }).addTo(m);
      document.body.classList.add("osm"); // softer colours / dark version via CSS
      return;
    }
    const key = `?key=${encodeURIComponent(cartoKey)}`;
    const url = () => `https://{s}.basemaps.cartocdn.com/rastertiles/${dark.matches ? "dark_all" : "light_all"}/{z}/{x}/{y}{r}.png${key}`;
    const layer = L.tileLayer(url(), { maxZoom: 20, subdomains: "abcd", attribution: `${osm} &copy; <a href="https://carto.com/attributions">CARTO</a>` }).addTo(m);
    dark.addEventListener?.("change", () => layer.setUrl(url())); // phone switched to dark mode
  });
}

/** A round marker (start A, destination B, boarding points). */
function dotIcon(color, text = "") {
  return L.divIcon({
    className: "", iconSize: [30, 30], iconAnchor: [15, 15],
    html: `<div class="mapdot" style="border-color:${color};color:${color}">${text}</div>`,
  });
}

const pointsOf = (leg) => (leg.path.length > 1 ? leg.path : [leg.fromPos, leg.toPos].filter(Boolean));

/**
 * Draw a connection.
 * @param {object} trip
 * @param {object} options  keep: don't move the view or replay the drawing animation (live updates); activeLeg: step to highlight
 */
export function drawTrip(trip, { keep = false, activeLeg = null } = {}) {
  if (!map) return;
  routeLayer.clearLayers();
  legLayers = [];
  const all = [];

  trip.legs.forEach((leg, li) => {
    const group = L.layerGroup().addTo(routeLayer);
    const pts = pointsOf(leg);
    const walk = isWalk(leg);

    if (pts.length > 1) {
      if (!walk) L.polyline(pts, { color: "#fff", weight: 10, opacity: 0.9 }).addTo(group); // white outline
      const line = L.polyline(pts, { color: colorOf(leg.mode), weight: walk ? 5 : 6, dashArray: walk ? "2 9" : null, lineCap: "round" })
        .on("click", () => onLegClick(li)).addTo(group);
      if (!walk && !keep) animateDrawing(line, li);
      all.push(...pts);
    }

    if (!walk) {
      for (const s of leg.stops) {
        if (s.pos) L.circleMarker(s.pos, { radius: 4, color: colorOf(leg.mode), weight: 2, fillColor: "#fff", fillOpacity: 1 })
          .bindTooltip(`${esc(s.name)} · ${hm(s.time)}`).addTo(group);
      }
      if (leg.fromPos) L.marker(leg.fromPos, { icon: dotIcon(colorOf(leg.mode)), zIndexOffset: 500 })
        .bindTooltip(`<b>${t("map.board", { line: esc(leg.line) })}</b>${leg.track ? ` · ${stopWord(leg)} ${esc(leg.track)}` : ""}`, { direction: "top", offset: [0, -14] })
        .on("click", () => onLegClick(li)).addTo(group);
    }
    legLayers.push(group);
  });

  const first = trip.legs[0], last = trip.legs[trip.legs.length - 1];
  if (first?.fromPos) L.marker(first.fromPos, { icon: dotIcon("#1a1817", "A"), zIndexOffset: 900 }).bindTooltip(t("map.start")).addTo(routeLayer);
  if (last?.toPos) L.marker(last.toPos, { icon: dotIcon("#1a1817", "B"), zIndexOffset: 900 }).bindTooltip(t("map.dest")).addTo(routeLayer);

  routeBounds = all.length ? L.latLngBounds(all) : null;
  $("fitBtn").hidden = false;
  if (keep) highlight(activeLeg);
  else showWholeRoute();
}

/** The route draws itself, one leg after another. */
function animateDrawing(line, li) {
  const el = line.getElement();
  if (!el) return;
  el.setAttribute("pathLength", "1");
  el.classList.add("draw");
  el.style.setProperty("--d", `${li * 180}ms`);
}

/** Change the symbol on your position (only redrawn when it changes). */
export function setMeIcon(icon) {
  if (icon === meIcon) return;
  meIcon = icon;
  meMarker?.setIcon(meDivIcon(icon));
}

export function clearRoute() {
  routeLayer?.clearLayers();
  legLayers = [];
  routeBounds = null;
  $("fitBtn").hidden = true;
}

/** Fit an area into the part of the map that the phone sheet doesn't cover. */
export function fitArea(bounds, maxZoom = 18) {
  if (!map || !bounds) return;
  map.flyToBounds(bounds, { paddingTopLeft: [36, isPhone() ? 70 : 40], paddingBottomRight: [36, getCover() + 36], maxZoom, duration: 0.8 });
}

/** Fly to a point and keep it in the middle of the visible map. */
export function flyTo(point, zoom) {
  if (!map || !point) return;
  const cover = getCover();
  if (!cover) return map.flyTo(point, zoom, { duration: 0.8 });
  map.flyTo(map.unproject(map.project(point, zoom).add([0, cover / 2]), zoom), zoom, { duration: 0.8 });
}

export function showWholeRoute() {
  if (routeBounds) fitArea(routeBounds);
  highlight(null);
  setHint("");
}

/** Light up one leg, fade the others (null = all normal). */
export function highlight(li) {
  legLayers.forEach((group, i) => group.eachLayer((layer) => {
    const on = li == null || i === li;
    layer.setStyle?.({ opacity: on ? (layer.options.color === "#fff" ? 0.9 : 1) : 0.18, fillOpacity: on ? 1 : 0.2 });
  }));
}

/** Show one leg: "board" zooms to the boarding point, anything else fits the whole leg. */
export function focusLeg(leg, li, mode) {
  highlight(li);
  if (mode === "board" && leg.fromPos) flyTo(leg.fromPos, 18);
  else {
    const pts = pointsOf(leg);
    if (pts.length) fitArea(L.latLngBounds(pts), 18);
  }
}

/** The small label in the map's corner. */
export const setHint = (html) => { $("maphint").innerHTML = html; };

const meDivIcon = (icon) => icon
  ? L.divIcon({ className: "", html: `<div class="me big">${icon}</div>`, iconSize: [36, 36], iconAnchor: [18, 18] })
  : L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

/** Your position: a pulsing blue dot, or how you travel right now (🚆 🚊 🚌 🏃 🚶). */
export function showMe(pos, { center = false } = {}) {
  if (!map) return;
  if (meMarker) meMarker.setLatLng([pos.lat, pos.lon]).setTooltipContent(t("map.you"));
  else {
    meMarker = L.marker([pos.lat, pos.lon], { icon: meDivIcon(meIcon), zIndexOffset: 1000 }).bindTooltip(t("map.you")).addTo(map);
  }
  if (center) flyTo([pos.lat, pos.lon], 14);
}
