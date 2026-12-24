// "My route": the way you go every day. The star above the results writes it, the card on the first screen shows it.

import { create } from "zustand";
import { metersBetween, pointOf } from "../core/geo.ts";
import { short } from "../core/format.ts";
import { storage, type MyRoute, type RouteEnd } from "../core/storage.ts";

export type { MyRoute, RouteEnd };
export const useMyRoute = create<{ route: MyRoute | null }>()(() => ({ route: storage.get("route") }));

/** Save another route, or none. */
export function setMyRoute(route: MyRoute | null): void {
  useMyRoute.setState({ route });
  if (route) storage.set("route", route); else storage.remove("route");
}

function samePlace(p: RouteEnd, q: RouteEnd): boolean {
  if (short(p.name).toLowerCase() === short(q.name).toLowerCase()) return true;
  const a = pointOf(p.place), b = pointOf(q.place);
  return !!a && !!b && metersBetween(a, b) < 300;
}
/** Is this the saved route, in one direction or the other? */
export const matchesRoute = (r: MyRoute | null, a: RouteEnd | null, b: RouteEnd | null): boolean =>
  !!r && !!a && !!b && ((samePlace(r.a, a) && samePlace(r.b, b)) || (samePlace(r.a, b) && samePlace(r.b, a)));
