// POST /api/vehicle: where is my bus, tram or train now?
// Germany has no open GPS feed for vehicles, so the position is worked out from the live timetable:
// the vehicle is placed between the stop it last left and the next one, by the live (delay-adjusted) times.

import type { Ride, VehicleAnswer } from "../../shared/contracts.ts";
import { locate } from "../../shared/vehpos.ts";
import * as check from "../check.ts";
import { msg, UserError } from "../messages.ts";
import type { RawStop } from "../timetable/planner.ts";
import { toLeg } from "../timetable/shape.ts";
import { fetchTrip, stopsOf } from "../timetable/status.ts";

const FRESH = 10_000; // the popup asks every 15 s: always something new, but shared by everybody who watches this vehicle

const stopOf = (p: RawStop) => ({
  name: p.name!, pos: p.lat != null ? [p.lat, p.lon] as [number, number] : null,
  arr: (p.arrival || p.departure)!, dep: (p.departure || p.arrival)!,
  planned: p.scheduledDeparture || p.scheduledArrival || null, track: p.track || "",
});

export async function vehicle(body: check.Sent<"/api/vehicle">): Promise<VehicleAnswer> {
  const none = () => new UserError(msg(body.lang, "noVehicle"));
  const tripId = check.text(body.tripId), raw = tripId ? await fetchTrip(tripId, FRESH).catch(() => null) : null;
  if (!raw) throw none();
  const leg = toLeg(raw) as Ride;
  const stops = stopsOf(raw).map(stopOf).filter((s) => s.dep || s.arr);
  if (stops.length < 2) throw none();

  const now = Date.now(), where = locate(stops, leg.path, now);
  const ref = stops[where.next ?? where.prev ?? 0];
  const delay = ref.planned ? Math.round((Date.parse(ref.dep) - Date.parse(ref.planned)) / 60000) : null;
  return {
    line: leg.line, mode: leg.mode, headsign: leg.headsign || leg.to, realTime: leg.realTime,
    ...where, delay, now: new Date(now).toISOString(),
    stops: stops.map(({ name, pos, arr, dep, track }) => ({ name, pos, arr, dep, track })),
    path: leg.path,
  };
}
