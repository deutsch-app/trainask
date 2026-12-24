// POST /api/refresh: the same trip planned again with fresh live data. Two wishes make it lighter for the free timetable service:
// show: only the first n trips; gone: false = don't look for cancelled departures.

import type { RefreshAnswer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { msg, UserError } from "../messages.ts";
import { cancelledSoon, EXTRAS_WAIT } from "../timetable/extras.ts";
import { plan } from "../timetable/routing.ts";
import { cancelledLast } from "../timetable/shape.ts";
import { verifyTrips } from "../timetable/status.ts";

const SHOWS: readonly unknown[] = [1, 2, 3, 4, 5];

export async function refresh(body: check.Sent<"/api/refresh">): Promise<RefreshAnswer> {
  const from = check.place(body.from), to = check.place(body.to), time = check.time(body.time);
  const q = { time, arriveBy: !!body.arriveBy, prefer: check.prefer(body.prefer), dticket: !!body.dticket, moreTime: body.moreTime === true };
  if (!from || !to) throw new UserError(msg(body.lang, "nothingToRefresh"));
  const all = (await plan(from.place, to.place, q)).trips;
  const trips = SHOWS.includes(body.show) ? cancelledLast(all).slice(0, body.show as number) : all; // fewer trips: fewer vehicles to look up
  const gone = body.gone === false ? [] : cancelledSoon(trips, { time: q.arriveBy ? null : time, dticket: q.dticket });
  const [, cancelledDepartures] = await Promise.all([verifyTrips(trips, { wait: EXTRAS_WAIT }), gone]);
  return { trips: cancelledLast(trips), cancelledDepartures, checked: new Date().toISOString() };
}
