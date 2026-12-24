// Where the map looks. It remembers the last wish, so it can be fitted again when the map changes size.

import type * as Leaflet from "leaflet";
import type { L } from "./tiles.ts";

const OWN = 20_000; // ms the map stays as you left it
const quick = (): boolean => matchMedia("(prefers-reduced-motion:reduce)").matches;
type Edges = [Leaflet.PointTuple, Leaflet.PointTuple]; // free space top left, bottom right

/** strip: is it the low strip on top of the trip screen of a phone? Back and share lie in its upper corners. */
export function createLook(L: L, map: Leaflet.Map, strip: () => boolean) {
  let shown: ((animate: boolean) => void) | null = null;
  let flying = false, again = false; // Leaflet drops whatever it is asked for while it zooms: ask again at the end
  let ownUntil = 0, aim = "", aimedAt: Leaflet.LatLng | null = null;

  map.on("zoomanim", () => { flying = true; });
  map.on("zoomend", () => { flying = false; if (again) { again = false; shown?.(false); } });

  const look = (go: (animate: boolean) => void) => { shown = go; if (flying) again = true; else go(!quick()); };
  /** False: the map can't be seen. Its size may be old: the big map was closed just now. */
  const ready = () => {
    const { x, y } = map.getSize(), { clientWidth, clientHeight } = map.getContainer();
    if (x !== clientWidth || y !== clientHeight) map.invalidateSize({ pan: false });
    return clientHeight > 0;
  };

  /** Free space around the route: below or between the buttons, whichever shows it larger. */
  function edges(bounds: Leaflet.LatLngBounds): Edges {
    if (!strip()) return [[30, 34], [30, 24]];
    const top = Math.max(0, map.getSize().y - 150); // the status bar
    const below: Edges = [[30, top + 70], [30, 24]], between: Edges = [[78, top + 24], [78, 22]];
    const zoom = ([a, b]: Edges) => map.getBoundsZoom(bounds, false, L.point(a).add(L.point(b)));
    return zoom(below) >= zoom(between) ? below : between;
  }
  const fit = (bounds: Leaflet.LatLngBounds, maxZoom = 18) => look((animate) => {
    if (!ready()) return;
    const [paddingTopLeft, paddingBottomRight] = edges(bounds);
    map.fitBounds(bounds, { paddingTopLeft, paddingBottomRight, maxZoom, animate });
  });

  /** Near the edge, and a good way from where the map was aimed at: only standing near the edge is no reason to move it again. */
  function strayed(me: Leaflet.LatLng): boolean {
    const p = map.latLngToContainerPoint(me), { x, y } = map.getSize();
    const off = p.x < x * 0.2 || p.x > x * 0.8 || p.y < y * 0.2 || p.y > y * 0.8;
    return off && !!aimedAt && p.distanceTo(map.latLngToContainerPoint(aimedAt)) > Math.min(x, y) / 4;
  }

  return {
    fit,
    fly: (point: Leaflet.LatLngExpression, zoom: number) => look((animate) => { if (ready()) map.setView(point, zoom, { animate }); }),
    refit: () => { if (flying) again = true; else shown?.(false); },
    /** You moved the map yourself, or tapped a step: it stays for a while. */
    hold: () => { ownUntil = Date.now() + OWN; },
    /** Forget what was held or followed: the next look counts. */
    free: () => { ownUntil = 0; aim = ""; },
    /** "Where next?": you and the goal. True: the map moved. It moves for a new goal, or when you're about to leave the picture. */
    follow(me: Leaflet.LatLng, goal: Leaflet.LatLngExpression, key: string, maxZoom: number): boolean {
      if (Date.now() < ownUntil || (key === aim && !strayed(me))) return false;
      aim = key; aimedAt = me;
      fit(L.latLngBounds([me, L.latLng(goal)]).pad(0.08), maxZoom);
      return true;
    },
  };
}
