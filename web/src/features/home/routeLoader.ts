// Loads the connections of "my route". Only while the card can be seen, and never by a timer: the planner is free and run by volunteers.
// It is asked when the card appears, when the direction or a wish changes, and when the last connection shown has left.

import { create } from "zustand";
import type { RefreshAnswer } from "../../../../shared/contracts.ts";
import { api } from "../../app/api.ts";
import { useMe } from "../../app/stores/me.ts";
import { isLive } from "../../app/stores/ride.ts";
import { useSettings } from "../../app/stores/settings.ts";
import { onTick } from "../../app/ticker.ts";
import { now } from "../../core/clock.ts";
import { storage } from "../../core/storage.ts";
import { setMyRoute, useMyRoute } from "../../ui/myRoute.ts";
import { device } from "../device/index.ts";
import { direction, endsOf, ROWS, upcoming, type Dir } from "./route.ts";

/** ms: a newer answer isn't asked for again. / How long the first position is waited for. */
const FRESH = 90_000, FIRST_FIX = 1500;

interface Kept { key: string; /** when it was asked for */ at: number; data: RefreshAnswer | null; failed: boolean }
interface Loader {
  /** the last answer; belongs to the card only while `key` is the current one */
  kept: Kept | null;
  /** key of the running request */
  loading: string;
}
export const useRouteLoader = create<Loader>()(() => ({ kept: null, loading: "" }));
const { getState: get, setState: set } = useRouteLoader;

export const wayNow = (): Dir => { const { route } = useMyRoute.getState(); return route ? direction(route, useMe.getState().pos, now()) : "ab"; };
/** What the answer depends on: route, direction and wishes. Something else now: the old answer is never shown. */
export function keyNow(): string {
  const { route } = useMyRoute.getState();
  return route ? `${wayNow()}|${route.a.place}|${route.b.place}|${route.prefer}|${route.dticket}|${useSettings.getState().moreTime}` : "";
}

/** How long a saved trip may take to come back after a reload, and how long after its end it still can (features/ride decides that). */
const RESUME = 5000, OVERDUE = 120 * 60_000;
let resumeBy: number | null = null;
/** Reloaded during a trip: it will be running in a moment, so the card stays away and asks nothing. Never for good: an old trip may stay saved. */
export function rideComing(): boolean {
  if (isLive()) return false;
  const saved = storage.get("liveTrip");
  if (!saved) { resumeBy = null; return false; }
  if (!(Date.parse(saved.trip.end) >= now() - OVERDUE)) return false;
  resumeBy ??= Date.now() + RESUME;
  return Date.now() < resumeBy;
}

let watching = 0, asking = 0, placed: Promise<void> | null = null;
const visible = () => watching > 0 && !document.hidden && !isLive() && !rideComing() && useMyRoute.getState().route !== null;

/** If the location is allowed: wait a moment for it, but not longer. Then one request does, not one for each direction. */
async function firstFix(): Promise<void> {
  const allowed = await device.locationAllowed();
  if (useMe.getState().pos || !allowed) return;
  await new Promise<void>((done) => {
    const over = () => { stop(); clearTimeout(timer); done(); }, stop = useMe.subscribe((s) => { if (s.pos) over(); }), timer = setTimeout(over, FIRST_FIX);
  });
}

export async function loadRoute({ force = false } = {}): Promise<void> {
  if (!visible()) return;
  await (placed ??= firstFix());
  const { route } = useMyRoute.getState();
  if (!route || !visible()) return;
  const dir = wayNow(), key = keyNow(), { kept, loading } = get();
  if (loading === key || (!force && kept?.key === key && Date.now() - kept.at < FRESH)) return;
  const mine = ++asking, [from, to] = endsOf(route, dir), at = Date.now(), old = kept?.key === key ? kept.data : null;
  set({ loading: key });
  if (route.dir !== dir) setMyRoute({ ...route, dir });
  const next = await api.refresh({ from, to, time: null, prefer: route.prefer ?? null, dticket: !!route.dticket, show: ROWS })
    .then((data): Kept => ({ key, at, data, failed: false }), (): Kept => ({ key, at, data: old, failed: true }));
  if (mine !== asking) return; // something else was asked for meanwhile
  const wanted = key === keyNow();
  set(wanted ? { kept: next, loading: "" } : { loading: "" }); // turned back meanwhile: the rows that are there stay
  if (!wanted) void loadRoute();
}

/** Turn the direction round by hand. */
export function swapRoute(): void {
  const { route } = useMyRoute.getState();
  if (!route) return;
  setMyRoute({ ...route, dir: wayNow() === "ab" ? "ba" : "ab", at: now() });
  void loadRoute();
}

/** While the card is on screen. Returns a function that stops. */
export function watchRoute(): () => void {
  watching++;
  const look = () => {
    const key = keyNow(), { kept, loading } = get();
    if (loading !== key && (kept?.key !== key || !upcoming(kept.data, now()).length)) void loadRoute();
  };
  const back = () => void loadRoute(), online = () => { if (get().kept?.failed) void loadRoute({ force: true }); };
  const stops = [onTick(look), useMyRoute.subscribe(look), useSettings.subscribe(look), useMe.subscribe(look)];
  document.addEventListener("visibilitychange", back);
  addEventListener("online", online);
  back();
  return () => {
    watching--;
    stops.forEach((stop) => stop());
    document.removeEventListener("visibilitychange", back);
    removeEventListener("online", online);
  };
}
