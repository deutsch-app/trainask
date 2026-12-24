// The map (Leaflet + OpenStreetMap): drawing the route, zooming to steps, your position.

import { $, esc, hm, isPhone } from "./util.js";
import { colorOf, isWalk, stopWord } from "./transport.js";
import { icon } from "./icons.js";
import { getConfig } from "./api.js";
import { t } from "./i18n.js";
import { state, liveTrip } from "./state.js";

const NIGHT = "#07131f"; // the page's background, around lines and inside stops
let map = null;
let routeLayer = null;
let legLayers = [];      // one layer group per leg, so a step can be highlighted
let routeBounds = null;
let meMarker = null;
let meIcon = null;       // symbol on your position ("train", "walk", "run" …) or null for the plain blue dot
let onLegClick = () => {};

/** What happens when a leg on the map is tapped (set by main.js). */
export const setLegClickHandler = (fn) => { onLegClick = fn; };

export function initMap() {
  if (!window.L) return; // map library didn't load (offline?) – the rest of the app still works
  map = L.map("map", { zoomControl: false, zoomSnap: 0.25 }).setView([51.1, 10.4], 6);
  routeLayer = L.layerGroup().addTo(map);

  if (!isPhone()) L.control.zoom({ position: "bottomright" }).addTo(map);
  let was = 0; // on computers the map is hidden until a trip is open: fit it when it appears
  new ResizeObserver(() => {
    map.invalidateSize();
    const height = $("map").clientHeight;
    if (height && routeBounds && (isPhone() || !was)) refit();
    was = height;
  }).observe($("map"));

  map.on("zoomanim", () => { flying = true; });
  map.on("zoomend", () => { flying = false; if (again) { again = false; shown?.(); } });

  // you moved the map yourself: it stays as you left it for a while
  const pause = () => { ownUntil = Date.now() + 20_000; };
  map.on("dragstart", pause);
  $("map").addEventListener("wheel", pause, { passive: true });
  $("map").addEventListener("touchstart", (e) => { if (e.touches.length > 1) pause(); }, { passive: true });
  $("map").addEventListener("click", (e) => { if (e.target.closest(".leaflet-control-zoom")) pause(); });

  // Map style: CARTO if a CARTO_KEY is set on the server, otherwise standard OpenStreetMap (no key needed)
  addTiles(map);
}

const STYLE = "https://tiles.openfreemap.org/styles/fiord";
let night = null;
/** "fiord" in the app's petrol instead of its violet blue: the same map, other hues and darker ground. */
const nightStyle = () => (night ??= fetch(STYLE).then((r) => (r.ok ? r.json() : Promise.reject())).then((style) => {
  const flat = { "#45516e": "#112d3c", "#38435c": "#0a1c29", "#3c4357": "#1b3a4a", "#3d4355": "#1b3a4a" };
  for (const layer of style.layers) {
    const dark = layer.type === "symbol" ? 1 : 0.62;
    layer.paint = JSON.parse(JSON.stringify(layer.paint || {})
      .replace(/hsl(a?)\(2[0-3]\d,(\d+)%,(\d+)%/g, (_, alpha, sat, light) => `hsl${alpha}(202,${sat}%,${Math.round(light * dark)}%`)
      .replace(/#[\da-f]{6}/gi, (c) => flat[c.toLowerCase()] || c));
  }
  return style;
}).catch(() => { night = null; return STYLE; }));

/** Put the map background (CARTO or OpenStreetMap) on a Leaflet map – also used by the small live-position map. */
export function addTiles(m) {
  // Always dark, like the app. Default: OpenFreeMap (free, no key, no limits), style "fiord".
  // CARTO_KEY on the server: CARTO instead. If the vector map can't run (no WebGL): OpenStreetMap in grey.
  getConfig().then(({ cartoKey }) => {
    const osm = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
    if (!cartoKey && L.maplibreGL && window.maplibregl?.supported?.() !== false) {
      const add = (style) => m.getContainer().isConnected && L.maplibreGL({ style, attribution: `<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> ${osm}` }).addTo(m);
      nightStyle().then(add);
      return;
    }
    if (!cartoKey) {
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: osm }).addTo(m);
      document.body.classList.add("osm"); // softer colours / dark version via CSS
      return;
    }
    L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`, { maxZoom: 20, subdomains: "abcd", attribution: `${osm} &copy; <a href="https://carto.com/attributions">CARTO</a>` }).addTo(m);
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
  if (!keep) tapped = null;
  const all = [];

  trip.legs.forEach((leg, li) => {
    const group = L.layerGroup().addTo(routeLayer);
    const pts = pointsOf(leg);
    const walk = isWalk(leg);

    if (pts.length > 1) {
      if (!walk) L.polyline(pts, { color: NIGHT, weight: 11, opacity: 0.9 }).addTo(group); // dark outline
      const line = L.polyline(pts, { color: colorOf(leg.mode), weight: walk ? 5 : 6, dashArray: walk ? "2 9" : null, lineCap: "round" })
        .on("click", () => onLegClick(li)).addTo(group);
      if (!walk && !keep) animateDrawing(line, li);
      all.push(...pts);
    }

    if (!walk) {
      for (const s of leg.stops) {
        if (s.pos) L.circleMarker(s.pos, { radius: 4, color: colorOf(leg.mode), weight: 2, fillColor: NIGHT, fillOpacity: 1 })
          .bindTooltip(`${esc(s.name)} · ${hm(s.time)}`).addTo(group);
      }
      if (leg.fromPos) L.marker(leg.fromPos, { keyboard: false, icon: dotIcon(colorOf(leg.mode)), zIndexOffset: 500 })
        .bindTooltip(`<b>${t("map.board", { line: esc(leg.line) })}</b>${leg.track ? ` · ${stopWord(leg)} ${esc(leg.track)}` : ""}`, { direction: "top", offset: [0, -14] })
        .on("click", () => onLegClick(li)).addTo(group);
    }
    legLayers.push(group);
  });

  if (trip.legs.some((l) => l.cancelled && !isWalk(l))) legLayers.forEach((g, i) => trip.legs[i].cancelled && !isWalk(trip.legs[i]) && g.eachLayer((l) => l.setStyle?.({ dashArray: "4 12", opacity: 0.5 })));

  const first = trip.legs[0], last = trip.legs[trip.legs.length - 1];
  if (first?.fromPos) L.marker(first.fromPos, { keyboard: false, icon: dotIcon("#eef5f8", "A"), zIndexOffset: 900 }).bindTooltip(t("map.start")).addTo(routeLayer);
  if (last?.toPos) L.marker(last.toPos, { keyboard: false, icon: dotIcon("#eef5f8", "B"), zIndexOffset: 900 }).bindTooltip(t("map.dest")).addTo(routeLayer);

  routeBounds = all.length ? L.latLngBounds(all) : null;
  if (keep) highlight(activeLeg);
  else showWholeRoute();
}

/** The route appears leg after leg. */
function animateDrawing(line, li) {
  const el = line.getElement();
  if (!el) return;
  el.classList.add("draw");
  el.style.setProperty("--d", `${li * 120}ms`);
}

/** Change the symbol on your position (only redrawn when it changes). */
export function setMeIcon(name) {
  if (name === meIcon) return;
  meIcon = name;
  meMarker?.setIcon(meDivIcon(name));
}

let shown = null; // what the map was last asked to show, so it can be fitted again when the map changes size
let flying = false, again = false; // Leaflet drops whatever it is asked for while it zooms: ask again at the end
const refit = () => { if (flying) again = true; else shown?.(); };
/** Show something, now and after every change of size. */
function look(go) {
  shown = () => go(false);
  if (flying) again = true; else go(!quick());
}
const quick = () => matchMedia("(prefers-reduced-motion:reduce)").matches;

/** Free space around the route. On the trip screen of a phone the back and share buttons lie in the upper corners: stay below or between them. */
function edges(bounds) {
  const strip = isPhone() && document.body.dataset.view === "trip" && !document.body.classList.contains("mapbig");
  if (!strip) return [[30, 34], [30, 24]];
  const top = Math.max(0, map.getSize().y - 150), zoom = ([a, b]) => map.getBoundsZoom(bounds, false, L.point(a).add(b)); // top: the status bar
  const below = [[30, top + 70], [30, 24]], between = [[78, top + 24], [78, 22]];
  return zoom(below) >= zoom(between) ? below : between;
}

/** Fit an area into the map. */
export function fitArea(bounds, maxZoom = 18) {
  if (!map || !bounds) return;
  const go = (animate) => {
    if (map.getSize().y !== $("map").clientHeight) map.invalidateSize({ pan: false }); // the big map was closed just now
    if (!map.getSize().y) return;
    const [paddingTopLeft, paddingBottomRight] = edges(bounds);
    map.fitBounds(bounds, { paddingTopLeft, paddingBottomRight, maxZoom, animate });
  };
  look(go);
}

/** Move to a point. */
export function flyTo(point, zoom) {
  if (!map || !point) return;
  look((animate) => map.setView(point, zoom, { animate }));
}

let ownUntil = 0, aim = "";   // until when your own view stays; what the live map shows now
/** During a trip the map answers "where next?": you and the place to get on, then you and the next stop. False if it can't. */
function follow() {
  const trip = state.live && document.body.dataset.view === "live" && liveTrip(), where = state.where, ride = trip && trip.legs[where?.li];
  if (!map || !ride || !meMarker || isWalk(ride) || where.state === "done") return false;
  const riding = ["onboard", "alight"].includes(where.state), next = riding && ride.stops?.find((s) => s.name === where.next?.name);
  const goal = riding ? next?.pos || ride.toPos : ride.fromPos, me = meMarker.getLatLng();
  if (!goal) return false;
  const key = `${goal}|${riding}`, p = map.latLngToContainerPoint(me), size = map.getSize();
  const off = p.x < size.x * 0.2 || p.x > size.x * 0.8 || p.y < size.y * 0.2 || p.y > size.y * 0.8;
  if (Date.now() < ownUntil || (key === aim && !(off && p.distanceTo(map.latLngToContainerPoint(aimedAt)) > Math.min(size.x, size.y) / 4))) return true;
  aim = key; aimedAt = me;
  tapped = null; // it looks at the way again, not at the step you tapped
  fitArea(L.latLngBounds([me, goal]).pad(0.08), riding ? 13 : 17);
  return true;
}
let aimedAt = null;          // where you were at the last fit: standing near the edge is no reason to move the map again

export function showWholeRoute() {
  aim = "";
  if (follow()) return highlight(state.where.li);
  if (routeBounds) fitArea(routeBounds);
  highlight(null);
}

/** Light up one leg, fade the others (null = all normal). */
export function highlight(li) {
  legLayers.forEach((group, i) => group.eachLayer((layer) => {
    const on = li == null || i === li;
    layer.setStyle?.({ opacity: on ? (layer.options.color === NIGHT ? 0.9 : 1) : 0.18, fillOpacity: on ? 1 : 0.2 });
  }));
}

/** Show one leg: "board" zooms to the boarding point, anything else fits the whole leg. */
export function focusLeg(leg, li, mode) {
  if (!map) return; // the map library didn't load
  highlight(li);
  if (mode === "walk") ownUntil = Date.now() + 20_000;  // a step you tapped
  else if (follow()) return;
  if (mode === "board" && leg.fromPos) flyTo(leg.fromPos, 16);
  else {
    const pts = pointsOf(leg);
    if (pts.length) fitArea(L.latLngBounds(pts), 18);
  }
}

let tapped = null; // the step you tapped
/** A step was tapped: look at it. On computers a second tap leads back to the whole route (on phones closing the map does). */
export function tapLeg(leg, li) {
  if (tapped === li && !isPhone()) return untapLeg();
  focusLeg(leg, li, "walk");
  tapped = li;
}
export function untapLeg() {
  if (tapped == null) return;
  tapped = null;
  ownUntil = 0;
  showWholeRoute();
}

const meDivIcon = (name) => name
  ? L.divIcon({ className: "", html: `<div class="me big">${icon(name, 22)}</div>`, iconSize: [36, 36], iconAnchor: [18, 18] })
  : L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

/** Your position: a pulsing blue dot, or how you travel right now (train, tram, bus, running, walking). */
export function showMe(pos, { center = false, guess = false } = {}) {
  if (!map) return;
  if (meMarker) meMarker.setLatLng([pos.lat, pos.lon]).setTooltipContent(t("map.you"));
  else {
    meMarker = L.marker([pos.lat, pos.lon], { keyboard: false, icon: meDivIcon(meIcon), zIndexOffset: 1000 }).bindTooltip(t("map.you")).addTo(map);
  }
  meMarker.setOpacity(guess ? 0.6 : 1); // dimmed: worked out from the timetable, not measured
  if (center) flyTo([pos.lat, pos.lon], 14);
  follow();
}
