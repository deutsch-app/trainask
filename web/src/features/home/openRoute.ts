import type { RefreshAnswer, Trip } from "../../../../shared/contracts.ts";
import { search } from "../../app/stores/search.ts";
import { show } from "../../app/stores/view.ts";
import { t } from "../../core/i18n/index.ts";
import type { MyRoute } from "../../core/storage.ts";
import { ask, dropQuestion } from "../search/index.ts";
import { endsOf, type Dir } from "./route.ts";

/** "My route" as a list, or one of its trips: as if it had been searched for, but without a new search. Nothing loaded yet: an ordinary search. */
export function openRoute(route: MyRoute, dir: Dir, data: RefreshAnswer | null, trip: Trip | null = null): void {
  const [from, to] = endsOf(route, dir), text = t("q.fromTo", { from: from.name, to: to.name });
  const picks = { fromPick: { ...from, kind: "station" as const }, toPick: { ...to, kind: "station" as const } };
  if (!data?.trips.length) { void ask(text, { picks }); return; }
  const wishes = { time: null, arriveBy: false, prefer: route.prefer ?? null, dticket: !!route.dticket };
  dropQuestion(); // one that is still running no longer counts
  search.clear();
  search.setText(text);
  search.setPicks(picks);
  search.setUnderstood({ from: { ...picks.fromPick, options: [] }, to: { ...picks.toPick, options: [] }, ...wishes });
  search.setTrips(data.trips, { cancelled: data.cancelledDepartures, query: { from, to, ...wishes }, answers: null, walk: null });
  search.select(trip ? Math.max(0, data.trips.indexOf(trip)) : 0);
  show("results");
  if (trip) show("trip");
}
