// Which of the dialogs is open, and "I'm in this one": the rest of the trip is planned again from a vehicle.

import { create } from "zustand";
import type { Candidate, End, Iso, Named } from "../../../../shared/contracts.ts";
import { api, errorText } from "../../app/api.ts";
import { liveTrip, useRide } from "../../app/stores/ride.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { useSettings } from "../../app/stores/settings.ts";
import { now } from "../../core/clock.ts";

/** help: cards to show people | claim: money back | other: "I'm in another one" | which: "which one am I in?" */
export type AidDialog = "help" | "claim" | "other" | "which";

/** A departure, a vehicle found by its movement, or one that may still stand there. dep missing: you were seen moving with it. */
export interface Vehicle extends Omit<Named, "number"> {
  stopId: string; stop: string; planned?: Iso; dep?: Iso; track?: string; cancelled?: boolean; next?: { name: string; time: Iso };
}
/** inside: you said you're in it. to null: nobody knows yet where you're going. */
export interface Plan { vehicle: Vehicle; to: End | null; inside: boolean }
interface Aid {
  open: AidDialog | null;
  /** the vehicle you picked … */
  plan: Plan | null;
  /** … and why planning on from it failed */
  error: string | null;
  /** found by the engine without being asked: it is sure, and it isn't your train */
  found: Candidate[] | null;
}
const CLOSED: Aid = { open: null, plan: null, error: null, found: null };
export const useAid = create<Aid>()(() => CLOSED);
let asking: AbortController | null = null;

export function openAid(open: AidDialog, found: Candidate[] | null = null): void {
  asking?.abort();
  if ((open === "help" || open === "claim") && !liveTrip()) return;
  useAid.setState({ ...CLOSED, open, found });
}
/** Closed means stopped: a plan that is still being made doesn't switch your trip any more. */
export function closeAid(): void {
  asking?.abort();
  useAid.setState(CLOSED);
}

/** Another train on the same journey: "later than planned" still means your first plan. */
const sameJourney = (to: End) => useRide.getState().run?.query.to.place === to.place;

/** Plan on from the vehicle you're in, or from one that comes in a few minutes. */
export async function boardVehicle(vehicle: Vehicle, to: End | null = useRide.getState().run?.query.to ?? null, { inside = false } = {}): Promise<void> {
  asking?.abort();
  const stop = asking = new AbortController();
  useAid.setState({ ...CLOSED, open: "other", plan: { vehicle, to, inside } });
  if (!to) return;
  const { query } = useRide.getState().run ?? useSearch.getState(), dep = vehicle.planned || vehicle.dep;
  try {
    const data = await api.switchTo({ tripId: vehicle.tripId, stopId: vehicle.stopId, ...(dep ? { dep } : {}), to, prefer: query?.prefer ?? null, dticket: query?.dticket ?? useSettings.getState().dticket }, stop.signal);
    const { rideEngine } = await import("../ride/index.ts"); // not in the start of the page
    if (stop.signal.aborted) return;
    if (!data.trips?.length) throw new Error("an answer without a trip");
    const same = sameJourney(to);
    // found by its movement (no departure time): you're in it. From the departures: only if it's due, a late one is still to come
    const aboard = inside || !vehicle.dep || Date.parse(vehicle.dep) < now() + 90_000;
    closeAid();
    search.setTrips(data.trips, { query: data.query, answers: data.answers, cancelled: [], walk: null });
    search.setUnderstood(null);
    search.setHere(null);
    search.select(0);
    if (!same) return rideEngine.start({ aboard });
    rideEngine.change(data.trips, 0, data.query);
    if (aboard) rideEngine.send("aboard");
  } catch (e) {
    if (!stop.signal.aborted) useAid.setState({ error: errorText(e) });
  }
}

