// POST /api/status: how the vehicles of a trip are doing right now.

import type { StatusAnswer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { config } from "../config.ts";
import { isFresh, lookUp } from "../timetable/status.ts";

const MAX_RIDES = 8; // per request
const used = new Map<string, { since: number; n: number }>(); // visitor -> look-ups in the last hour
function mayLookUp(visitor: string, now = Date.now()): boolean {
  if (used.size > 20_000) used.clear();
  let u = used.get(visitor);
  if (!u || now - u.since > 3600e3) used.set(visitor, u = { since: now, n: 0 });
  return u.n < config.statusLookups && ++u.n > 0;
}

export async function status(body: check.Sent<"/api/status">, visitor = ""): Promise<StatusAnswer> {
  const list = check.list(body.rides, MAX_RIDES).map(check.fields).flatMap((r) => {
    const tripId = check.text(r.tripId);
    return tripId ? [{ tripId, fromStopId: check.text(r.fromStopId) ?? "", toStopId: check.text(r.toStopId) ?? "", depPlanned: check.time(r.depPlanned) ?? undefined }] : [];
  });
  const rides = await Promise.all(list.map((r) => (isFresh(r.tripId) || mayLookUp(visitor) ? lookUp(r) : { tripId: r.tripId, found: false as const })));
  return { rides, checked: new Date().toISOString() };
}
