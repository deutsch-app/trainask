// POST /api/station: every train at one station, by platform.

import type { Pos, StationAnswer, StationKind } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { msg, pickLang, UserError } from "../messages.ts";
import { posOf } from "../timetable/geo.ts";
import { PlannerError } from "../timetable/planner.ts";
import { boardOf, stationsNear, wholeStation } from "../timetable/station.ts";
import { stationCalled } from "../understand/stationName.ts";

export async function station(body: check.Sent<"/api/station">): Promise<StationAnswer> {
  const lang = pickLang(body.lang), kind: StationKind = body.kind === "road" ? "road" : "rail";
  const stopId = check.text(body.stopId), name = check.text(body.name, 100);
  let ids: string[], called = "";
  if (stopId) ids = wholeStation(stopId);
  else {
    const here = check.position(body);
    let at: Pos | null = here && [here.lat, here.lon];
    if (!at && name) {
      const p = await stationCalled(name, lang);
      at = posOf(p.place);
      called = p.name;
    }
    if (!at) throw check.bad(lang);
    ids = await stationsNear(at, kind);
  }

  let quiet: StationAnswer | null = null, broken: unknown = null; // a real station with nothing in the next hours is an answer, not an error
  for (const id of ids) {
    const board = await boardOf(id, kind).catch((e: unknown) => { broken = e; return null; }); // not every id exists: try the next
    if (!board) continue;
    if (board.trains.length || board.platforms.length) return board;
    if (!quiet && (board.stop || called)) quiet = { ...board, stop: board.stop || called };
  }
  if (quiet) return quiet;
  if (broken && !(broken instanceof PlannerError && broken.status === 404)) throw broken;
  throw new UserError(msg(lang, "noDepartures"));
}
