// "Which one am I in?": the vehicles that fit your movement and the departures at your stop, in one list that keeps getting
// better while it is open. No drawing here: VehicleChoice.tsx shows it.

import { createStore } from "zustand/vanilla";
import type { AtStop, Candidate, Departure, Ride } from "../../../../shared/contracts.ts";
import { api, errorText } from "../../app/api.ts";
import { useMe } from "../../app/stores/me.ts";
import { liveTrip, useRide } from "../../app/stores/ride.ts";
import { currentTrip } from "../../app/stores/search.ts";
import { metersBetween, pointOf, posOf } from "../../core/geo.ts";
import { t } from "../../core/i18n/index.ts";
import { storage } from "../../core/storage.ts";
import { isRide } from "../../core/transport.ts";

const AGAIN = 10_000, LONGEST = 5 * 60_000; // look again every 10 s, for 5 minutes at most
const NEAR = 600;                           // metres: still at the stop of this ride

export interface Found {
  /** by your movement, best first; rows keep their place */
  likely: Candidate[];
  /** departures of `stop` */
  near: Departure[]; stop: string;
  /** it can only be this one … */
  sure: boolean;
  /** … but you want to see the others */
  all: boolean;
  /** nothing has come back yet */
  waiting: boolean;
  /** finding the stop you named */
  naming: boolean;
  /** still getting better */
  looking: boolean;
  error: string;
}
const pause = (ms: number, signal: AbortSignal) => new Promise<void>((done) => { const timer = setTimeout(done, ms); signal.addEventListener("abort", () => { clearTimeout(timer); done(); }, { once: true }); });

/** The ride of your running trip that you're in or going to. */
export function myRide(): Ride | null {
  const leg = liveTrip()?.legs[useRide.getState().where?.li ?? -1];
  return leg && isRide(leg) ? leg : null;
}
/** Without GPS: the stops of your trip and recent places are one tap away. */
export function knownStops(): { name: string; place: AtStop }[] {
  const trip = liveTrip() ?? currentTrip(), out: { name: string; place: AtStop }[] = [];
  for (const l of trip?.legs ?? []) if (isRide(l) && l.fromStopId) out.push({ name: l.from, place: { stopId: l.fromStopId } });
  for (const p of storage.get("recent").flatMap((r) => [r.from, r.to])) {
    const point = p?.kind === "station" && p.place ? pointOf(p.place) : null;
    if (p && point) out.push({ name: p.name, place: { lat: point[0], lon: point[1] } });
  }
  return out.filter((x, i) => out.findIndex((y) => y.name === x.name) === i).slice(0, 5);
}

/** found: the app noticed it by itself and is sure. onMine: it is your train after all. */
export function createFinder(found: Candidate[] | null, onMine: (ride: Ride) => void) {
  const store = createStore<Found>()(() => ({ likely: found ?? [], near: [], stop: "", sure: !!found, all: false, waiting: !found, naming: false, looking: !found, error: "" }));
  const { getState: get, setState: set } = store;
  let place: AtStop | null = null, asked = 0;

  /** Departures at the stop you named, the one of this ride, or around you. */
  async function loadNear(signal: AbortSignal): Promise<void> {
    const ride = myRide(), { pos } = useMe.getState();
    const atStop = ride?.fromStopId && (!pos || !ride.fromPos || metersBetween(posOf(pos), ride.fromPos) < NEAR);
    const where = place ?? (atStop ? { stopId: ride.fromStopId } : pos);
    if (!where) return;
    const nth = ++asked;
    try {
      const data = await api.departures(where, signal);
      if (nth === asked) set({ near: data.departures ?? [], stop: data.stop ?? "", error: "" }); // a slow answer for the stop before this one comes too late
    } catch (e) { if (!signal.aborted && nth === asked) set({ error: errorText(e) }); }
  }
  /** Compare your trail with every vehicle around. The rows keep their place; new ones are added below. */
  async function loadLikely(signal: AbortSignal): Promise<void> {
    const { trail } = useMe.getState();
    if (!trail.length) return;
    try {
      const prefer = (liveTrip()?.legs ?? []).filter(isRide).map((l) => l.tripId).filter(Boolean);
      const r = await api.detect({ fixes: trail, prefer }, signal);
      if (signal.aborted || !r.candidates) return;
      const { likely } = get(), sure = r.sure && r.candidates.length > 0, fresh = new Map(r.candidates.map((d) => [d.tripId, d]));
      const kept = likely.flatMap((d) => fresh.get(d.tripId) ?? []);
      set({ sure, likely: sure ? r.candidates : [...kept, ...r.candidates.filter((d) => !kept.includes(d))] });
      const ride = myRide();
      if (sure && !get().all && ride && r.candidates[0]!.tripId === ride.tripId) onMine(ride);
    } catch { /* the departures still work */ }
  }
  return {
    store,
    showAll: () => set({ all: true }),
    /** Whatever comes first is shown first; then again and again until it is sure. */
    async look(signal: AbortSignal): Promise<void> {
      if (found && !get().all) return; // "No, show others": then it looks around like always
      await Promise.all([loadNear(signal), loadLikely(signal)]);
      if (signal.aborted) return;
      set({ waiting: false });
      const until = Date.now() + LONGEST;
      while (!signal.aborted && !get().sure && Date.now() < until) {
        await pause(AGAIN, signal);
        if (signal.aborted) return;
        if (!get().near.length && !get().naming) await loadNear(signal);
        await loadLikely(signal);
      }
      if (!signal.aborted) set({ looking: false });
    },
    /** The stop where you got on: a known one, or a name as typed. */
    async nameStop(name: string, known: AtStop | null, signal: AbortSignal): Promise<void> {
      let here = known;
      const nth = ++asked;
      set({ naming: true, error: "" });
      if (!here) { // the normal search knows every stop: ask it for this name (no AI needed for "from X to X")
        try {
          const { data } = await api.ask({ text: t("q.fromTo", { from: name, to: name }) }, signal);
          const at = "understood" in data ? data.understood?.from?.place : null, point = at ? pointOf(at) : null;
          here = point ? { lat: point[0], lon: point[1] } : at ? { stopId: at } : null;
          if (nth !== asked || signal.aborted) return;
          if (!here) return set({ naming: false, error: ("error" in data && data.error) || t("err.generic") });
        } catch (e) { if (!signal.aborted && nth === asked) set({ naming: false, error: errorText(e) }); return; }
      }
      place = here;
      set({ near: [] });
      await loadNear(signal);
      if (nth + 1 === asked) set({ naming: false }); // not if you named another one meanwhile
    },
  };
}
export type Finder = ReturnType<typeof createFinder>;
