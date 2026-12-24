// The big map: one for the whole page, made once and then only moved in and out of it. It knows Leaflet and no stores (connect.ts does).

import type * as Leaflet from "leaflet";
import type { Pos, Trip } from "../../../../shared/contracts.ts";
import { getLang, t } from "../../core/i18n/index.ts";
import { isPhone } from "../../ui/useMedia.ts";
import type { Travel } from "./focus.ts";
import { createLook } from "./look.ts";
import { label, meIcon } from "./marks.ts";
import { drawRoute, lightUp, pointsOf, type Route } from "./route.ts";
import type { L } from "./tiles.ts";
import css from "./map.module.css";

/** guess: worked out from the timetable, not measured */
export interface You { pos: Pos; icon: Travel | null; guess: boolean }
export interface TripMap {
  readonly el: HTMLElement;
  /** keep: only new times, so the view stays and nothing is drawn in slowly. */
  draw: (trip: Trip, keep: boolean) => void;
  /** Light up one leg; null = all. Stays through draw(keep). */
  light: (li: number | null) => void;
  fitRoute: () => void;
  fitLeg: (li: number) => void;
  /** Close to the place to get on. */
  fitStop: (li: number) => void;
  you: (you: You | null) => void;
  /** Look at you and the next goal. null: your position isn't known, "moved": it went there now, "stays": look.ts says when. */
  follow: (goal: Pos, key: string, maxZoom: number) => "moved" | "stays" | null;
  hold: () => void;
  free: () => void;
  /** The language may have changed. */
  reword: () => void;
}
export interface TripMapOptions { onLeg: (li: number) => void; strip: () => boolean }

export function createTripMap(L: L, { onLeg, strip }: TripMapOptions): TripMap & { map: Leaflet.Map } {
  const el = document.createElement("div");
  el.className = css.map!;
  const map = L.map(el, { zoomControl: false, zoomSnap: 0.25 }).setView([51.1, 10.4], 6), look = createLook(L, map, strip);
  let route: Route | null = null, trip: Trip | null = null, lit: number | null = null;
  let me: Leaflet.Marker | null = null, meAs: Travel | null = null, zoom: Leaflet.Control.Zoom | null = null, lang = getLang();

  /** Phones zoom with two fingers. */
  function buttons(): void {
    if (zoom && isPhone()) { zoom.remove(); zoom = null; }
    if (!zoom && !isPhone()) zoom = L.control.zoom({ position: "bottomright", zoomInTitle: t("map.in"), zoomOutTitle: t("map.out") }).addTo(map);
  }
  buttons();

  let was = 0, phone = isPhone(); // on computers the map is only there with a trip: fit it when it appears, or when a phone was turned
  new ResizeObserver(() => {
    const height = el.clientHeight, turned = phone !== isPhone();
    if (height) { buttons(); map.invalidateSize(); }
    if (height && (isPhone() || turned || !was)) look.refit();
    was = height; phone = isPhone();
  }).observe(el);

  map.on("dragstart", look.hold);
  el.addEventListener("wheel", look.hold, { passive: true });
  el.addEventListener("touchstart", (e) => { if (e.touches.length > 1) look.hold(); }, { passive: true });
  el.addEventListener("click", (e) => { if ((e.target as Element).closest(".leaflet-control-zoom")) look.hold(); }, { capture: true }); // Leaflet keeps the click for itself

  const draw = (next: Trip, keep: boolean) => {
    route?.group.remove();
    trip = next;
    route = drawRoute(L, map, next, { animate: !keep, onLeg });
    if (!keep) lit = null;
    lightUp(route, lit);
  };
  const fitLeg = (li: number) => { const leg = trip?.legs[li], pts = leg ? pointsOf(leg) : []; if (pts.length) look.fit(L.latLngBounds(pts)); };
  return {
    el, map, draw, fitLeg, hold: look.hold, free: look.free,
    light(li) { lit = li; if (route) lightUp(route, li); },
    fitRoute() { if (route?.bounds) look.fit(route.bounds); },
    fitStop(li) { const pos = trip?.legs[li]?.fromPos; if (pos) look.fly(pos, 16); else fitLeg(li); },
    you(you) {
      if (!you) { me?.remove(); me = null; return; }
      if (!me) me = L.marker(you.pos, { keyboard: false, icon: meIcon(L, you.icon), zIndexOffset: 1000 }).bindTooltip(label(t("map.you"))).addTo(map);
      else {
        me.setLatLng(you.pos);
        if (you.icon !== meAs) me.setIcon(meIcon(L, you.icon));
      }
      meAs = you.icon;
      me.setOpacity(you.guess ? 0.6 : 1);
    },
    follow: (goal, key, maxZoom) => me && (look.follow(me.getLatLng(), goal, key, maxZoom) ? "moved" : "stays"),
    reword() {
      if (lang === getLang()) return;
      lang = getLang();
      me?.setTooltipContent(label(t("map.you")));
      zoom?.remove();
      zoom = null;
      buttons();
      if (trip) draw(trip, true);
    },
  };
}
