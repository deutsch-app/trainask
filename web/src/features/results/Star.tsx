// The star above the list: this way becomes "my route" on the first screen.

import type { Query, Trip, Understood } from "../../../../shared/contracts.ts";
import { useSearch } from "../../app/stores/search.ts";
import { short } from "../../core/format.ts";
import { isRide } from "../../core/transport.ts";
import { firstRide, isCancelled } from "../../core/trip.ts";
import { Button } from "../../ui/Button.tsx";
import { matchesRoute, setMyRoute, useMyRoute, type MyRoute } from "../../ui/myRoute.ts";
import { useT } from "../../ui/T.tsx";
import { toast } from "../../ui/toast.ts";

/** The two ends of this search. From your own position: the stop where the first ride starts. null: nothing worth keeping. */
export function routeOf(u: Understood | null, query: Query | null, trips: Trip[]): MyRoute | null {
  const trip = trips.find((x) => !isCancelled(x) && x.legs.some(isRide));
  if (!u?.to?.place || !u.from || !query || !trip) return null;
  const ride = firstRide(trip), at = u.from.kind === "gps" ? ride.fromPos?.join(",") : u.from.place;
  return at ? { a: { name: short(u.from.kind === "gps" ? ride.from : u.from.name), place: at }, b: { name: short(u.to.name), place: u.to.place }, prefer: query.prefer, dticket: query.dticket } : null;
}

export function Star() {
  const t = useT(), { understood, query, trips } = useSearch(), saved = useMyRoute((s) => s.route), mine = routeOf(understood, query, trips);
  if (!mine) return null;
  const on = matchesRoute(saved, mine.a, mine.b);
  const tap = () => {
    if (on) {
      setMyRoute(null);
      return toast(t("rt.removed"), "good", { label: t("undo"), run: () => setMyRoute(saved) });
    }
    setMyRoute({ ...mine, dir: "ab", at: null });
    toast(saved ? t("rt.replaced", { from: short(saved.a.name), to: short(saved.b.name) }) : t("rt.saved"));
  };
  return <Button look="link" icon="star" aria-pressed={on} onClick={tap}>{t(on ? "rt.pinned" : "rt.pin")}</Button>;
}
