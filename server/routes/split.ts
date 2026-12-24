// POST /api/split: is this train divided on the way?

import type { SplitAnswer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { DIVIDED, splitFrom, trainsAt } from "../timetable/split.ts";

export async function split(body: check.Sent<"/api/split">): Promise<SplitAnswer> {
  const tripId = check.text(body.tripId), fromStopId = check.text(body.fromStopId), toStopId = check.text(body.toStopId), depPlanned = check.time(body.depPlanned);
  const mode = DIVIDED.find((m) => m === body.mode);
  if (!mode || !tripId || !fromStopId || !toStopId || !depPlanned) return { split: null };
  return { split: splitFrom(await trainsAt(fromStopId, depPlanned, mode), { tripId, toStopId, depPlanned, toName: check.text(body.toName) ?? "" }) };
}
