// "Later connections": the same trip, planned from after the last one shown.

import { create } from "zustand";
import type { CancelledDeparture, Query, Trip } from "../../../../shared/contracts.ts";
import { api, ApiError } from "../../app/api.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { t } from "../../core/i18n/index.ts";
import { tripKey } from "../../core/trip.ts";
import { toast } from "../../ui/toast.ts";
import { inOrder } from "./list.ts";

/** busy: the search it is loading for (the button keeps the focus, so it isn't switched off) | none: the search that has nothing later any more */
export const useLater = create<{ busy: Query | null; none: Query | null }>()(() => ({ busy: null, none: null }));
const keyOf = (x: Trip) => tripKey(x) || x.start + x.end;
const goneKey = (d: CancelledDeparture) => d.tripId || d.line + d.planned;
/** What is there, and what is new. */
function joined<T>(shown: T[], found: T[], key: (x: T) => string): T[] {
  const seen = new Set(shown.map(key));
  return [...shown, ...found.filter((x) => !seen.has(key(x)))];
}

export async function loadLater(): Promise<void> {
  const { trips, query } = useSearch.getState(), starts = trips.filter((x) => x.vsTarget == null).map((x) => Date.parse(x.start));
  if (!query || !starts.length || useLater.getState().busy === query) return;
  useLater.setState({ busy: query });
  const current = () => useSearch.getState().query === query; // false: you searched for something else meanwhile
  try {
    const { from, to, prefer, dticket } = query, time = new Date(Math.max(...starts) + 60_000).toISOString();
    const found = await api.refresh({ from, to, prefer, dticket, time, arriveBy: false });
    if (!current()) return;
    const s = useSearch.getState(), all = joined(s.trips, found.trips, keyOf);
    if (all.length > s.trips.length) search.setTrips(inOrder(all), { cancelled: joined(s.cancelled, found.cancelledDepartures, goneKey) });
    else useLater.setState({ none: query });
  } catch (e) {
    if (current()) toast(e instanceof ApiError && e.offline ? e.message : t("rs.laterFail"), "warn");
  } finally { if (useLater.getState().busy === query) useLater.setState({ busy: null }); }
}
