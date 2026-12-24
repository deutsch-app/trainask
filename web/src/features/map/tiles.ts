// The ground under the route. Always dark, like the app. Default: OpenFreeMap (free, no key, no limits) drawn by MapLibre.
// CARTO_KEY on the server: CARTO instead. If the vector map can't run (no WebGL, not loaded): OpenStreetMap in grey.

import type * as Leaflet from "leaflet";
import { api } from "../../app/api.ts";
import { nightStyle } from "./style.ts";
import css from "./map.module.css";

export type L = typeof Leaflet;
const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const FREE = `<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> ${OSM}`;

/** Can this browser draw a vector map? MapLibre itself doesn't say any more. */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // browsers allow only a few at a time
    return !!gl;
  } catch { return false; }
}

async function vector(map: Leaflet.Map, alive: () => boolean): Promise<boolean> {
  try {
    const [bridge, style] = await Promise.all([import("@maplibre/maplibre-gl-leaflet"), nightStyle(), import("maplibre-gl/dist/maplibre-gl.css")]);
    if (!style) return false;
    if (!alive()) return true;
    // a fixed line of thanks: otherwise the bridge puts HTML from the tile server into the page
    const layer = bridge.maplibreGL({ style, attributionControl: { customAttribution: FREE } });
    try { layer.addTo(map); } catch { dropLayer(map, layer); return false; }
    const gl = layer.getMaplibreMap();
    gl.on("error", () => {}); // a tile that doesn't come: the ground stays dark there, the route is still drawn
    gl.on("styleimagemissing", ({ id }) => { if (!gl.hasImage(id)) gl.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) }); }); // their style names signs it doesn't bring
    return true;
  } catch { return false; }
}
/** It broke while it was added, so taking it off may break as well. */
function dropLayer(map: Leaflet.Map, layer: Leaflet.Layer): void {
  try { map.removeLayer(layer); } catch { /* half built */ }
}

/** CARTO is an extra: no answer after 4 s counts as "no key". */
const config = () => Promise.race([api.config(), new Promise<{ cartoKey?: string }>((done) => setTimeout(done, 4000, {}))]);

/** Put the background on a map. alive(): false once the map has been closed. */
export async function addTiles(L: L, map: Leaflet.Map, alive: () => boolean = () => true): Promise<void> {
  const { cartoKey } = await config();
  if (!alive()) return;
  if (cartoKey) {
    L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`, { maxZoom: 20, subdomains: "abcd", attribution: `${OSM} &copy; <a href="https://carto.com/attributions">CARTO</a>` }).addTo(map);
    return;
  }
  if ((hasWebGL() && (await vector(map, alive))) || !alive()) return;
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: OSM }).addTo(map);
  map.getContainer().classList.add(css.grey!);
}
