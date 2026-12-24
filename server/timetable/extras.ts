// Extras of a search: they never hold it up and never break it.

import type { CancelledDeparture, Trip } from "../../shared/contracts.ts";
import { cancelledFor } from "./cancelled.ts";

export const EXTRAS_WAIT = 1500; // ms a search waits at most for the cancellation checks

/** Cancelled departures, or an empty list if something goes wrong. */
export const cancelledSoon = (trips: Trip[], options: { time?: string | null; dticket?: boolean }): Promise<CancelledDeparture[]> =>
  cancelledFor(trips, { ...options, wait: EXTRAS_WAIT }).catch(() => []);
