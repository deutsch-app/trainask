// Leaflet and what belongs to it, fetched only when a map can be seen.

import type * as Leaflet from "leaflet";
import { setBigMap, useView } from "../../app/stores/view.ts";
import { isPhone } from "../../ui/useMedia.ts";
import { addTiles, type L } from "./tiles.ts";
import { createTripMap, type TripMap } from "./tripMap.ts";
import css from "./map.module.css";

async function leaflet(): Promise<L> {
  const [lib] = await Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]);
  return lib.default;
}

/** The strip on the trip screen of a phone, with back and share over it. */
const strip = (): boolean => { const { view, bigMap } = useView.getState(); return view === "trip" && !bigMap && isPhone(); };
let big: Promise<TripMap> | null = null;
/** The one big map. Fails if it can't be loaded; the next call tries again. */
export function tripMap(): Promise<TripMap> {
  return (big ??= leaflet().then((L) => {
    const made = createTripMap(L, { strip, onLeg: () => { if (isPhone()) setBigMap(true); } });
    void addTiles(L, made.map);
    return made;
  }).catch((e: unknown) => { big = null; throw e; }));
}

export interface SmallMap { L: L; map: Leaflet.Map; remove: () => void }
/** A map of its own in `el`, for a popup. null: it can't be loaded, or `el` has left the page. Always end it with remove(). */
export async function smallMap(el: HTMLElement): Promise<SmallMap | null> {
  try {
    const L = await leaflet();
    if (!el.isConnected) return null;
    let open = true;
    el.classList.add(css.small!);
    const map = L.map(el, { zoomControl: false, attributionControl: false });
    void addTiles(L, map, () => open);
    return { L, map, remove() {
      if (!open) return;
      open = false;
      map.stop();
      setTimeout(() => map.remove(), 400); // a zoom (250 ms) and the vector layer still have something waiting, which would find no map
    } };
  } catch { return null; }
}
