// The signs on the map: round dots with a letter, you, the vehicle.

import type * as Leaflet from "leaflet";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { Icon } from "../../ui/Icon.tsx";
import type { Travel } from "./focus.ts";
import type { L } from "./tiles.ts";
import css from "./map.module.css";

const box = (className: string, text = ""): HTMLElement => {
  const el = document.createElement("div");
  el.className = className;
  el.textContent = text;
  return el;
};

/** A round marker (start A, destination B, boarding points). */
export function dotIcon(L: L, color: string, text = ""): Leaflet.DivIcon {
  const html = box(css.dot!, text);
  html.style.color = color;
  return L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html });
}

/** The big round symbol of something that moves. */
export function travelIcon(L: L, name: Travel, className = ""): Leaflet.DivIcon {
  const html = box(`${css.me} ${css.big} ${className}`);
  createRoot(html).render(createElement(Icon, { name, size: 22 }));
  return L.divIcon({ className: "", iconSize: [36, 36], iconAnchor: [18, 18], html });
}

/** Your position: a pulsing blue dot, or how you travel right now. */
export const meIcon = (L: L, name: Travel | null): Leaflet.DivIcon =>
  name ? travelIcon(L, name) : L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9], html: box(css.me!) });

/** A text for a tooltip. Names of stops come from outside: never as HTML. */
export function label(text: string, bold = ""): HTMLElement {
  const el = document.createElement("span");
  if (bold) el.append(Object.assign(document.createElement("b"), { textContent: bold }));
  el.append(text);
  return el;
}
