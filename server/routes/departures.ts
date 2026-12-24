// POST /api/departures: what left and leaves a stop (the planned one, or the one nearest you), for "I took another one".

import type { DeparturesAnswer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { msg, UserError } from "../messages.ts";
import { bestStops, nearestStops } from "../timetable/nearby.ts";
import { departuresAt } from "../timetable/switch.ts";

export async function departures(body: check.Sent<"/api/departures">): Promise<DeparturesAnswer> {
  const stopId = check.text(body.stopId), here = check.position(body);
  const ids = stopId ? [stopId] : here ? bestStops(await nearestStops([here.lat, here.lon])) : [];
  for (const id of ids) {
    const list = await departuresAt(id);
    if (list.length) return { stop: list[0].stop, departures: list };
  }
  throw new UserError(msg(body.lang, "noDepartures"));
}
