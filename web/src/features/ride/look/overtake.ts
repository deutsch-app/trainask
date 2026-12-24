// "Catch up with the 8?": you missed it, or nobody knows whether it still comes. The server looks for a vehicle that overtakes it.
// The trip you get is always a safe one; the late 8 is only its `chance`.

import type { Iso, Leg, Ride, Trip } from "../../../../../shared/contracts.ts";
import { api } from "../../../app/api.ts";
import { liveTrip, useRide } from "../../../app/stores/ride.ts";
import { restAfter } from "../../../core/chance.ts";
import { isRealTime, now } from "../../../core/clock.ts";
import { DETOUR } from "../../../core/geo.ts";
import { walkSpeed } from "../../../core/pace.ts";
import { awayFrom, moreTime } from "./you.ts";

const AGAIN = 60_000, MOST = 4;                  // time between look-ups, and how many per missed ride
let asked = { key: "", n: 0, at: 0, way: null as Trip | null, busy: false };

/** The safe trip with a chance to catch your ride further on, while its first vehicle hasn't left yet. */
export function wayAhead(): Trip | null {
  const { where } = useRide.getState(), { way, key } = asked;
  const ride = where && ["missed", "boarding", "atStop"].includes(where.state) ? liveTrip()?.legs[where.li] : null;
  return ride && way && key === ride.tripId && Date.parse(way.legs[0]!.dep) > now() + 15_000 ? way : null;
}
/** Ask for it. end: when you'd arrive if you just wait for the next one. */
export async function lookAhead(ride: Ride, legs: Leg[], li: number, end: Iso | undefined, changed: () => void): Promise<void> {
  const query = useRide.getState().run?.query;
  if (!ride.tripId || !end || !query || !isRealTime() || navigator.onLine === false) return; // the demo has its own clock, the timetable hasn't
  if (asked.key !== ride.tripId) asked = { key: ride.tripId, n: 0, at: 0, way: null, busy: false };
  const job = asked, walk = Math.round(((awayFrom(ride) ?? 0) * DETOUR) / walkSpeed(moreTime()));
  if (job.busy || job.n >= MOST || Date.now() - job.at < AGAIN || wayAhead() || walk > 400) return;
  Object.assign(job, { busy: true, n: job.n + 1, at: Date.now() });
  const { way } = await api.ahead({ stopId: ride.fromStopId, missed: ride.tripId, goals: [{ stopId: ride.toStopId, rest: restAfter(legs, li) }], end, walk, to: query.to, prefer: query.prefer, dticket: query.dticket });
  job.busy = false;
  if (asked !== job || !way) return;
  job.way = way;
  changed();
}
