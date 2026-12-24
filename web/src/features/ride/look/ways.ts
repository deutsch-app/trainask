// Another way to the destination, when something broke: from the last ride that still works, or from where you are now. No AI.

import type { End, Query, Trip } from "../../../../../shared/contracts.ts";
import { api, ApiError, errorText } from "../../../app/api.ts";
import { liveTrip, rideStore, useRide } from "../../../app/stores/ride.ts";
import { now } from "../../../core/clock.ts";
import { DETOUR, metersBetween, placeAt } from "../../../core/geo.ts";
import { t } from "../../../core/i18n/index.ts";
import { backupTrip, brokenRide, isRiding, withHead } from "../../../core/moving.ts";
import { walkSpeed } from "../../../core/pace.ts";
import { isRide, previousRide } from "../../../core/transport.ts";
import { firstRide, isCancelled, tripKey } from "../../../core/trip.ts";
import type { Alt } from "../../../core/where.ts";
import { moreTime, myPos } from "./you.ts";

const MIN = 60_000, PAUSE = 20_000;              // at most every 20 real seconds
let why = "", at = 0, job = 0, waiting = false;  // what it was loaded for, when, the running look-up, and "offline: once more when the connection is back"
const SAVED = "saved";
let changed = () => {};

const depOf = (trip: Trip) => Date.parse(firstRide(trip).dep);
/** The next connection among those already loaded, for "If you miss it: …". */
export const nextOne = () => { const { run } = useRide.getState(); return run && backupTrip(run.trips, run.sel); };
/** The first other way found. */
export const firstWay = (): { trip: Trip; keep: number } | null => { const { alt } = useRide.getState(); return alt && "trips" in alt && alt.trips[0] ? { trip: alt.trips[0], keep: alt.keep } : null; };
/** Its first train that is new to you. */
export const newRide = ({ trip, keep }: { trip: Trip; keep: number }) => trip.legs.slice(keep).find(isRide) ?? trip.legs.find(isRide);

/** A trip begins. alt: what was saved with it. */
export function startWays(onChange: () => void, alt: Alt | null): void { changed = onChange; job++; waiting = false; why = alt ? SAVED : ""; at = 0; }
/** It was fine after all, or you answered. */
export function forgetWay(): void { job++; waiting = false; why = ""; if (useRide.getState().alt) rideStore.patch({ alt: null }); }

/** Another way on, for what is wrong now. Loaded again when something else is wrong, or when its train has left without you. */
export function needWay(reason: string): void {
  const { alt } = useRide.getState(), way = firstWay(), ride = way && newRide(way);
  if (why === SAVED && alt) why = reason;
  const old = why !== reason || (!!ride && Date.parse(ride.dep) < now() - 30_000);
  if (alt && (!old || Date.now() - at < PAUSE)) return;
  why = reason;
  void loadWays();
}
/** The connection is back: what failed without it is tried again. What you were offered stays until there is something better. */
export function backOnline(): void { if (waiting) void loadWays({ quiet: true }); }

/** Load other ways now. quiet: without "Finding another way …". */
export async function loadWays({ quiet = false } = {}): Promise<void> {
  const { run, where } = useRide.getState(), trip = liveTrip();
  if (!run || !trip) return;
  const mine = ++job, { legs } = trip, base = run.query, pos = myPos();
  at = Date.now();
  waiting = false;
  if (!quiet) { rideStore.patch({ alt: { loading: true } }); changed(); }

  const bad = brokenRide(trip, where, moreTime()), current = Math.max(0, where?.li ?? 0);
  const keep = bad > current ? previousRide(legs, bad) : isRiding(where) ? current : -1; // the last ride that still works
  const kept = legs[keep], last = kept?.toPos ? kept : null, head = last ? legs.slice(0, keep + 1) : [];
  let from: End = base.from, time = now();
  if (last?.toPos) { from = { name: last.to, place: placeAt(last.toPos) }; time = Math.max(time, Date.parse(last.arr)); }
  else if (pos && Date.parse(trip.start) < now() + 30 * MIN) from = { name: t("loc.yours"), place: placeAt(pos) };
  else time = Math.max(time, Date.parse(trip.start) - MIN);
  const query: Query = { from, to: base.to, prefer: base.prefer, dticket: base.dticket, time: new Date(time).toISOString(), arriveBy: false };

  // a later connection you were already shown is still a way on
  const known = () => (head.length || where?.state === "onboard" ? null : nextOne()?.trip ?? null);
  const without = (error: string, errorKey?: "live.noOther" | "err.offline"): Alt => { // the key: so it follows a language switch
    const next = known();
    return next && depOf(next) > now() ? { trips: [next], query, keep: 0 } : { error, ...(errorKey && { errorKey }) };
  };
  const done = (alt: Alt) => { rideStore.patch({ alt }); changed(); };
  try {
    const found = [...(await api.refresh(query)).trips];
    if (mine !== job) return;
    const next = known(), stop = next && firstRide(next).fromPos;
    // a later train you already know may be better than what was just planned, if you can walk to it
    if (next && depOf(next) - now() > (pos && stop ? (metersBetween(pos, stop) * DETOUR * 1000) / walkSpeed(moreTime()) : 0)) found.push(next);
    const trips = found.map((x) => (head.length ? withHead(head, x) : x))
      .filter((x) => !isCancelled(x) && tripKey(x) !== tripKey(trip) && x.legs.slice(head.length).some(isRide))
      .sort((a, b) => Date.parse(a.end) - Date.parse(b.end));
    done(trips.length ? { trips, query, keep: head.length } : without("", "live.noOther"));
  } catch (e) {
    if (mine !== job) return;
    waiting = e instanceof ApiError && e.offline;
    done(without(errorText(e), waiting ? "err.offline" : undefined));
  }
}
