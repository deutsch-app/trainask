// Keeps the running trip up to date: every 30 s it asks how your rides are doing (delays, platforms, cancellations). No AI.

import type { Ride, RideStatus, Trip } from "../../../../../shared/contracts.ts";
import { api, ApiError } from "../../../app/api.ts";
import { liveTrip, rideStore, useRide } from "../../../app/stores/ride.ts";
import { currentTrip, search, useSearch } from "../../../app/stores/search.ts";
import { chanceChecked, chanceRide } from "../../../core/chance.ts";
import { now } from "../../../core/clock.ts";
import { t } from "../../../core/i18n/index.ts";
import { retime } from "../../../core/moving.ts";
import { changePace, IMPOSSIBLE } from "../../../core/pace.ts";
import { hm, mins } from "../../../core/time.ts";
import { isRide, lateBy, stopWordInline } from "../../../core/transport.ts";
import { cancelText, sameTrip, tripKey } from "../../../core/trip.ts";
import { toast, type ToastLevel } from "../../../ui/toast.ts";
import { device } from "../../device/index.ts";
import { moreTime } from "./you.ts";

const EVERY = 30_000;
let timer: ReturnType<typeof setInterval> | null = null, changed = () => {};
let lastCheck = 0, failed = false, noData = false;
let hasLive = true;                              // the last answer had live times, not only the timetable
const busy = new Set<string>();                  // trips being looked up right now

/** "Checked just now" / "No connection, last checked 14:03". Empty before the first answer. */
export function checkedText(): string {
  if (!lastCheck) return failed ? t("live.never") : noData ? t("ms.noLiveYet") : "";
  const s = Math.round((Date.now() - lastCheck) / 1000);
  if (failed && s > 60) return t("live.offline", { time: hm(lastCheck) });
  if (noData && s > 60) return t("ms.noLive", { time: hm(lastCheck) });
  if (s >= 60) return t("live.min", { n: Math.round(s / 60) });
  return t(hasLive ? "live.now" : "ms.planOnly");
}

/** onChange: something is new, look again. */
export function startChecks(onChange: () => void): void {
  stopChecks();
  changed = onChange;
  lastCheck = 0;                                 // nothing is "checked" before the first answer
  failed = noData = false;
  let looks = 0;                                 // in the background nobody looks, unless you asked to be told about a new platform. Then every minute
  timer = setInterval(() => { if (!document.hidden || (device.notesOn() && ++looks % 2)) void check(); }, EVERY);
  void check();
}
export function stopChecks(): void { if (timer) clearInterval(timer); timer = null; }
/** You're looking again, or the connection is back: don't wait for the next round. */
export function checkSoon(): void { if (timer && (failed || Date.now() - lastCheck > 15_000)) void check(); }

interface News { level: ToastLevel; text: string; /** the board says it already */ board?: boolean }
/** What a rider should know about the difference between two versions of the trip. */
export function whatChanged(before: Trip, after: Trip, from: number): News[] {
  const news: News[] = [];
  for (const [li, leg] of after.legs.entries()) {
    const was = before.legs[li];
    if (!isRide(leg) || !was || !isRide(was) || li < from) continue;
    if (leg.cancelled) { if (!was.cancelled) news.push({ level: "bad", text: cancelText(leg), board: true }); continue; }
    const late = lateBy(leg), old = lateBy(was);
    if (li > from || Date.parse(leg.dep) > now()) {
      if (late >= old + 2) news.push({ level: "warn", text: t("live.late", { line: leg.line, n: late, time: hm(leg.dep) }) });
      else if (old >= 2 && late === 0) news.push({ level: "good", text: t("live.ontime", { line: leg.line }) });
      if (leg.track && was.track && was.track !== leg.track) news.push({ level: "bad", text: t("live.track", { line: leg.line, word: stopWordInline(leg), track: leg.track, was: was.track }) });
    }
    const pace = changePace(after.legs, li, moreTime()), oldPace = changePace(before.legs, li, moreTime());
    if (pace?.i === IMPOSSIBLE && oldPace && oldPace.i < IMPOSSIBLE) news.push({ level: "bad", text: t("live.missed", { line: leg.line }), board: true });
  }
  return news.sort((a, b) => Number(b.level === "bad") - Number(a.level === "bad"));
}

/** What the answer says, on top of what is known: empty fields never delete anything. Nothing new: the same object. */
export function merge(ride: Ride, r: RideStatus | undefined): Ride {
  if (!r?.found) return ride;
  const next: Ride = {
    ...ride, cancelled: r.cancelled, cancelReason: r.cancelReason ?? ride.cancelReason, realTime: r.realTime,
    dep: r.dep || ride.dep, depPlanned: r.depPlanned || ride.depPlanned, arr: r.arr || ride.arr, arrPlanned: r.arrPlanned || ride.arrPlanned,
    track: r.track || ride.track, trackPlanned: r.trackPlanned || ride.trackPlanned, toTrack: r.toTrack || ride.toTrack, stops: r.stops?.length ? r.stops : ride.stops,
  };
  return JSON.stringify(next) === JSON.stringify(ride) ? ride : next; // a new object only for news, so the tracker measures it again
}

/** The newest version of this trip: other answers may have replaced it meanwhile. */
const newest = (trip: Trip, mine: boolean): Trip | undefined => (mine ? [liveTrip()] : useSearch.getState().trips).find((x) => sameTrip(x, trip)) ?? undefined;

/** Ask how the rides are doing: of the trip you're on, or (shown) of the one on screen. */
export async function check({ shown = false } = {}): Promise<void> {
  const live = liveTrip(), wantedTrip = shown || !live ? currentTrip() : live, mine = sameTrip(wantedTrip, live), trip = mine ? live : wantedTrip;
  if (!trip || busy.has(tripKey(trip))) return;
  const from = mine ? Math.max(0, useRide.getState().where?.li ?? 0) : 0;
  const wanted = trip.legs.flatMap((l, li) => (isRide(l) && l.tripId && li >= from ? [{ l, li }] : []));
  if (!wanted.length) return;
  const extra = mine ? chanceRide(trip) : null, key = tripKey(trip); // the late one you may still catch
  busy.add(key);
  try {
    const { rides } = await api.status([...wanted.map(({ l }) => ({ tripId: l.tripId, fromStopId: l.fromStopId, toStopId: l.toStopId, depPlanned: l.depPlanned })), ...(extra ? [extra] : [])]);
    const was = newest(trip, mine);
    if (!was) return;                            // another trip by now
    if (mine) {                                  // "checked" means: the ride you're on or waiting for was really found
      const first = rides[0];
      failed = false;
      noData = !first?.found;
      if (first?.found) { lastCheck = Date.now(); hasLive = first.realTime; }
    }
    const hoped = extra ? chanceChecked(was, rides[wanted.length]) : was;
    const legs = hoped.legs.map((l, li) => { const i = wanted.findIndex((w) => w.li === li); return i >= 0 && isRide(l) ? merge(l, rides[i]) : l; });
    if (legs.every((l, li) => l === hoped.legs[li])) { if (hoped !== was) put(was, hoped); return; }
    const fresh: Trip = { ...retime(hoped, legs), checked: true };
    if (was.vsTarget != null) fresh.vsTarget = was.vsTarget + mins(was.end, fresh.end);
    const news = whatChanged(was, fresh, from).filter((n) => !(mine && n.board));
    const onScreen = mine || sameTrip(was, currentTrip());
    put(was, fresh);
    if (news.length && onScreen) toast(news.map((n) => n.text).join(" "), news[0]!.level);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (mine) failed = true;
  } finally { busy.delete(key); if (mine) changed(); }
}
/** Into both lists, wherever this trip is. */
export function put(was: Trip, fresh: Trip): void {
  if (liveTrip() === was) rideStore.replaceTrip(was, fresh);
  for (const x of useSearch.getState().trips) if (sameTrip(x, was)) search.replaceTrip(x, fresh);
}
