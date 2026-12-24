// The route of a trip as lines, stops and signs.

import type * as Leaflet from "leaflet";
import type { Leg, Pos, Ride, Trip } from "../../../../shared/contracts.ts";
import { t } from "../../core/i18n/index.ts";
import { hm } from "../../core/time.ts";
import { colorOf, isRide, isWalk, stopWord, trackText } from "../../core/transport.ts";
import { dotIcon, label } from "./marks.ts";
import type { L } from "./tiles.ts";
import css from "./map.module.css";

const NIGHT = "#07131f", INK = "#eef5f8"; // --bg-top and --ink: lines are drawn as pictures and can't read the styles
/** A line or dot with the strength it has when nothing is highlighted. */
interface Part { path: Leaflet.Path; opacity: number }
export interface Route { group: Leaflet.LayerGroup; parts: Part[][]; bounds: Leaflet.LatLngBounds | null }

/** No path known: a straight line between start and end. */
export const pointsOf = (leg: Leg): Pos[] => (leg.path.length > 1 ? leg.path : [leg.fromPos, leg.toPos].filter((p) => p !== null));

/** animate: the legs appear one after the other. onLeg: a leg was tapped. */
export function drawRoute(L: L, map: Leaflet.Map, trip: Trip, { animate, onLeg }: { animate: boolean; onLeg: (li: number) => void }): Route {
  const group = L.layerGroup().addTo(map), all: Pos[] = [];
  const parts = trip.legs.map((leg, li) => {
    const own: Part[] = [], pts = pointsOf(leg), tap = () => onLeg(li), color = colorOf(leg.mode);
    const gone = leg.cancelled && isRide(leg), full = gone ? 0.5 : 1;
    const add = (path: Leaflet.Path, opacity = full) => { path.addTo(group); own.push({ path, opacity }); return path; };
    if (pts.length > 1) {
      all.push(...pts);
      if (isWalk(leg)) add(L.polyline(pts, { color, weight: 5, dashArray: "2 9", lineCap: "round" }).on("click", tap));
      else {
        const dash = gone ? { dashArray: "4 12" } : {};
        add(L.polyline(pts, { color: NIGHT, weight: 11, ...dash }), 0.9 * full); // dark outline
        const line = add(L.polyline(pts, { color, weight: 6, lineCap: "round", ...dash }).on("click", tap));
        if (animate) appear(line, li);
      }
    }
    if (isRide(leg)) {
      for (const s of leg.stops) {
        if (s.pos) add(L.circleMarker(s.pos, { radius: 4, color, weight: 2, fillColor: NIGHT, fillOpacity: 1 }).bindTooltip(label(`${s.name} · ${hm(s.time)}`)));
      }
      if (leg.fromPos) boarding(L, leg, leg.fromPos, tap).addTo(group);
    }
    return own;
  });
  const end = (pos: Pos | null | undefined, letter: string, name: string) => {
    if (pos) L.marker(pos, { keyboard: false, icon: dotIcon(L, INK, letter), zIndexOffset: 900 }).bindTooltip(label(name)).addTo(group);
  };
  end(trip.legs[0]?.fromPos, "A", t("map.start"));
  end(trip.legs.at(-1)?.toPos, "B", t("map.dest"));
  return { group, parts, bounds: all.length ? L.latLngBounds(all) : null };
}

function boarding(L: L, ride: Ride, pos: Pos, tap: () => void): Leaflet.Marker {
  const text = label(ride.track ? ` · ${stopWord(ride)} ${trackText(ride.track)}` : "", t("map.board", { line: ride.line }));
  return L.marker(pos, { keyboard: false, icon: dotIcon(L, colorOf(ride.mode)), zIndexOffset: 500 }).bindTooltip(text, { direction: "top", offset: [0, -14] }).on("click", tap);
}

function appear(line: Leaflet.Path, li: number): void {
  const el = line.getElement();
  if (!(el instanceof SVGElement)) return;
  el.classList.add(css.draw!);
  el.style.setProperty("--d", `${li * 120}ms`);
}

/** Light up one leg, fade the others (null = all normal). */
export function lightUp(route: Route, li: number | null): void {
  route.parts.forEach((own, i) => {
    const on = li === null || i === li;
    for (const { path, opacity } of own) path.setStyle({ opacity: on ? opacity : 0.18, fillOpacity: on ? 1 : 0.2 });
  });
}
