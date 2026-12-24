// "Missed it? Go on at …": what happens if a tight change doesn't work, looked up before you leave. A tight change with a
// train ten minutes later is no problem, the same change with the last train of the day is. Only the trip screen asks.

import { create } from "zustand";
import type { Iso, Leg, Query, Ride, Trip } from "../../../../shared/contracts.ts";
import { api } from "../../app/api.ts";
import { now } from "../../core/clock.ts";
import { short } from "../../core/format.ts";
import { t } from "../../core/i18n/index.ts";
import { dur, hm, mins, shift } from "../../core/time.ts";
import { isRide, previousRide } from "../../core/transport.ts";
import { spareMinutes } from "../../core/trip.ts";

const TIGHT = 15, MOST = 2; // minutes to spare; changes looked up per trip
const LONG = 180;           // minutes until the next way on: then that is what matters

export interface WayOn { dep: Iso; line: string; end: Iso }
/** missed ride and destination -> the way on, or null: being asked, or nothing found */
type Known = Record<string, WayOn | null>;
export const useMissed = create<{ known: Known }>()(() => ({ known: {} }));
const keyOf = (ride: Leg, query: Query | null) => `${ride.tripId || ride.line}|${ride.depPlanned || ride.dep}|${query?.to.place ?? ""}`;
const learn = (key: string, way: WayOn | null) => useMissed.setState((s) => ({ known: { ...s.known, [key]: way } }));
const forget = (key: string) => useMissed.setState((s) => ({ known: Object.fromEntries(Object.entries(s.known).filter(([k]) => k !== key)) }));

/** The tightest changes that still work, tightest first: indexes of the rides you could miss. */
export function tightChanges(legs: Leg[]): number[] {
  return legs.map((l, li) => ({ li, spare: l.cancelled || legs[previousRide(legs, li)]?.cancelled ? null : spareMinutes(legs, li) }))
    .filter((x): x is { li: number; spare: number } => x.spare != null && x.spare >= 0 && x.spare < TIGHT)
    .sort((a, b) => a.spare - b.spare).slice(0, MOST).map((x) => x.li);
}

/** The way on without the missed ride: the first trip that runs, has a ride and leaves later. */
export function wayOn(trips: Trip[], missed: Leg): WayOn | null {
  const same = (l: Ride) => (!!missed.tripId && l.tripId === missed.tripId) || (l.line === missed.line && Math.abs(mins(missed.depPlanned || missed.dep, l.depPlanned || l.dep)) <= 1);
  for (const x of trips) {
    const rides = x.legs.filter(isRide), first = rides[0];
    if (first && !x.cancelled && !rides.some((l) => l.cancelled || same(l)) && Date.parse(first.dep) > Date.parse(missed.dep)) return { dep: first.dep, line: first.line, end: x.end };
  }
  return null;
}

export interface MissedText { text: string; bad: boolean }
/** What to say about it. */
export function missedText(next: WayOn, missed: Leg, end: Iso): MissedText {
  const n = mins(end, next.end), at = { time: hm(next.dep), line: next.line };
  if (mins(missed.depPlanned || missed.dep, next.dep) > LONG) return { text: t("im.long", at), bad: true };
  return n <= 0 ? { text: t("im.same", at), bad: false } : { text: t("im.next", { ...at, n: dur(n) }), bad: n >= 60 };
}

/** The line for the change before ride `li`, or null if nothing is known. */
export function missedLine(known: Known, legs: Leg[], li: number, query: Query | null): MissedText | null {
  const ride = legs[li], next = ride && isRide(ride) ? known[keyOf(ride, query)] : null;
  return next && tightChanges(legs).includes(li) ? missedText(next, ride!, legs.at(-1)!.arr) : null;
}

/** Look up the tight changes of a trip, one after another, once each. go(): still on the trip screen? */
export async function loadIfMissed({ legs }: Trip, query: Query | null, go: () => boolean): Promise<void> {
  if (!query?.to.place) return;
  const { to, prefer, dticket } = query;
  for (const li of tightChanges(legs)) {
    const missed = legs[li]!, arriving = legs[previousRide(legs, li)]!, key = keyOf(missed, query);
    if (key in useMissed.getState().known || !arriving.toPos || Date.parse(missed.dep) < now()) continue;
    if (!go() || navigator.onLine === false) return;
    learn(key, null); // asked: never twice at the same time
    try {
      const { trips } = await api.refresh({ from: { name: short(missed.from), place: arriving.toPos.join(",") }, to, prefer, dticket, arriveBy: false, show: 2, gone: false, time: shift(missed.depPlanned || missed.dep, 1) });
      const way = wayOn(trips, missed);
      if (way) learn(key, way);
    } catch { forget(key); } // offline, or too many questions: say nothing, try again at the next opening
  }
}
