// The small map in the popup: the line with its stops, the vehicle, and the stretch between two stops with both names.

import type * as Leaflet from "leaflet";
import type { Here, Pos, VehicleAnswer } from "../../../../shared/contracts.ts";
import { locate } from "../../../../shared/vehpos.ts";
import { short } from "../../core/format.ts";
import { hm } from "../../core/time.ts";
import { colorOf } from "../../core/transport.ts";
import { isCalm } from "./rails/loop.ts";

const colour = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** face: how the vehicle looks. nameClass: class of the two names. */
export function liveMap(L: typeof Leaflet, map: Leaflet.Map, face: Leaflet.DivIcon, nameClass: string) {
  const layer = L.layerGroup().addTo(map);
  let v: VehicleAnswer | null = null, marker: Leaflet.Marker | null = null, names: Leaflet.Tooltip[] = [], part = "", follow = true, first = true;
  map.on("dragstart", () => { follow = false; }); // you moved the map: it stops following
  const nameOf = (i: number) => { const s = v!.stops[i]!, el = document.createElement("span"); el.textContent = `${short(s.name)} · ${hm(i ? s.arr : s.dep)}`; return el; };

  /** Every second: move the vehicle. The map itself only moves on with the next stretch. */
  function move(at: number): void {
    if (!v) return;
    const w = locate(v.stops, v.path, at);
    if (!w.pos) return;
    if (marker) marker.setLatLng(w.pos);
    else marker = L.marker(w.pos, { keyboard: false, interactive: false, zIndexOffset: 1000, icon: face }).addTo(map);
    const ends = [...new Set([w.prev, w.next])].filter((i): i is number => i != null && !!v!.stops[i]?.pos), key = `${ends.join()}|${w.status === "at"}`;
    if (key === part) return;
    part = key;
    names.forEach((n) => n.remove());
    names = ends.map((i) => L.tooltip({ permanent: true, direction: "top", offset: [0, i === w.prev && w.status === "at" ? -20 : -6], className: nameClass }).setLatLng(v!.stops[i]!.pos!).setContent(nameOf(i)).addTo(map));
    if (follow) map.fitBounds([...ends.map((i) => v!.stops[i]!.pos!), w.pos], { padding: [46, 46], maxZoom: 15, animate: !isCalm() });
  }
  /** After each answer: the line, its stops, and you. */
  function show(fresh: VehicleAnswer, mine: ReadonlySet<string>, you: Here | null, at: number): void {
    v = fresh;
    const line = colorOf(v.mode), places = v.path.length > 1 ? v.path : v.stops.map((s) => s.pos).filter((p): p is Pos => !!p);
    if (first && places.length) map.fitBounds(places, { padding: [20, 20], maxZoom: 15, animate: false }); // a start for the map; move() goes closer
    first = false;
    layer.clearLayers();
    part = "";
    if (v.path.length > 1) L.polyline(v.path, { color: line, weight: 5, opacity: 0.85 }).addTo(layer);
    for (const [i, s] of v.stops.entries()) {
      if (!s.pos) continue;
      const yours = mine.has(s.name);
      L.circleMarker(s.pos, { radius: yours ? 7 : 5, color: colour("--bg-top"), weight: 2, fillColor: yours ? colour("--yellow") : line, fillOpacity: 1 }).bindTooltip(nameOf(i)).addTo(layer);
    }
    if (you) L.circleMarker([you.lat, you.lon], { radius: 6, color: colour("--onwhite"), weight: 2, fillColor: colour("--veh-you"), fillOpacity: 1 }).addTo(layer);
    move(at);
  }
  return { show, move };
}
