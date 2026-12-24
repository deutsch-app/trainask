// Planning connections with the timetable service.

import type { Prefer, Trip } from "../../shared/contracts.ts";
import { routerGet, type RawLine, type RawPlan } from "./planner.ts";
import { isRide, ownFare, toTrip } from "./shape.ts";

const FRESH = 15_000; // ms: people planning the same trip at the same time share the answer; everybody's own next look is new

// ---- Deutschlandticket: regional transport only (no ICE, IC, EC, Flixtrain, night trains, long-distance buses) ----
export const DTICKET_WORDS = /deutschland\s*-?ticket|d-?ticket|\b(49|58|63)\s*(€|euro)/i;
const DTICKET_MODES = "REGIONAL_FAST_RAIL,REGIONAL_RAIL,SUBURBAN,SUBWAY,TRAM,BUS";
const LONG_DISTANCE_MODES = ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL", "COACH", "AIRPLANE"];
const LONG_DISTANCE_LINES = /^(ICE|IC|EC|ECE|RJ|RJX|TGV|FLX|NJ|EN)\b/i;

const coveredByDticket = (trip: Trip) =>
  trip.legs.every((l) => !isRide(l) || (!l.noDticket && !LONG_DISTANCE_MODES.includes(l.mode) && !LONG_DISTANCE_LINES.test(l.line)));
/** The same for a departure as the timetable sends it. */
export const regional = (s: RawLine): boolean => !LONG_DISTANCE_MODES.includes(s.mode) && !LONG_DISTANCE_LINES.test(s.displayName || s.routeShortName || "") && !ownFare(s);

export interface PlanWishes {
  time?: string | null; arriveBy?: boolean; prefer?: Prefer | null; dticket?: boolean;
  moreTime?: boolean;  // 10 more minutes for every change
  farWalk?: boolean;   // up to 45 minutes on foot (a castle on a hill)
}
export interface Planned {
  trips: Trip[];
  direct: number | null;  // the whole way on foot, in minutes
  onFoot: Trip | null;    // the same as a trip, up to 30 minutes: from a stop near the goal you don't wait for a bus
  walk: number | null;    // no trips, but so close that no bus is worth it: minutes on foot
}
export const NO_TRIPS: Planned = { trips: [], direct: null, onFoot: null, walk: null };

/** Plan connections between two places, each "lat,lon" or a stop id. */
export async function plan(fromPlace: string, toPlace: string, q: PlanWishes = {}): Promise<Planned> {
  const params = new URLSearchParams({ fromPlace, toPlace, numItineraries: "5" });
  if (q.time) params.set("time", new Date(q.time).toISOString());
  if (q.arriveBy) params.set("arriveBy", "true");
  if (q.farWalk) for (const end of ["Pre", "Post"]) params.set(`max${end}TransitTime`, "2700");
  if (q.moreTime) params.set("additionalTransferTime", "10");
  if (q.dticket || q.prefer === "no_highspeed") params.set("transitModes", DTICKET_MODES);

  const ask = async (): Promise<Planned> => {
    const r = await routerGet<RawPlan>(`/api/v5/plan?${params}`, FRESH);
    const all = (r.itineraries || []).map(toTrip), trips = q.dticket ? all.filter(coveredByDticket) : all; // double-check: no long-distance trains
    const foot = r.direct?.find((d) => d.legs?.length && d.legs.every((l) => l.mode === "WALK")), direct = Math.round((foot?.duration || 0) / 60) || null, near = !!direct && direct <= 30;
    return { trips, direct, onFoot: foot && near ? toTrip(foot) : null, walk: near && !trips.length ? direct : null };
  };
  if (q.prefer !== "fewest_changes") return ask();

  params.set("maxTransfers", "1");
  const few = await ask();
  if (few.trips.length) return few;
  params.delete("maxTransfers"); // this trip needs more changes: show the ones with the fewest
  const more = await ask();
  return { ...more, trips: more.trips.sort((a, b) => a.transfers - b.transfers) };
}
