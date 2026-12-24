// The timetable service: Transitous (MOTIS), free and run by volunteers. Every request to it goes through here.
// The same question is sent once: people asking while it runs share the answer, and so does everybody who accepts
// an answer that is `fresh` ms old. Answers are shared: never change them.

import { config } from "../config.ts";
import { log } from "../log.ts";

export interface RawAlert { headerText?: string | null; descriptionText?: string | null }
export interface RawStop {
  name?: string; stopId?: string; parentId?: string; lat: number; lon: number; level?: number | null;
  track?: string; scheduledTrack?: string;
  departure?: string; arrival?: string; scheduledDeparture?: string; scheduledArrival?: string;
  cancelled?: boolean; pickupType?: string; dropoffType?: string; departureTimestampReason?: string;
  alerts?: RawAlert[];
}
/** The names a line goes by, in legs and in departures. */
export interface RawLine { mode: string; displayName?: string; routeShortName?: string; agencyName?: string }
export interface RawLeg extends RawLine {
  tripId?: string; headsign?: string; routeId?: string; directionId?: string;
  from: RawStop; to: RawStop; intermediateStops?: RawStop[];
  startTime?: string; endTime?: string; scheduledStartTime?: string; scheduledEndTime?: string;
  duration?: number; distance?: number; realTime?: boolean; cancelled?: boolean; alerts?: RawAlert[];
  legGeometry?: { points?: string; precision?: number };
  steps?: { relativeDirection?: string; streetName?: string; distance?: number; fromLevel?: number | null; toLevel?: number | null }[];
}
export interface RawTrip { startTime: string; endTime: string; duration?: number; transfers?: number; legs?: RawLeg[] }
export interface RawPlan { itineraries?: RawTrip[]; direct?: RawTrip[] }
/** One departure (or arrival) at a stop. */
export interface RawDeparture extends RawLine {
  tripId?: string; headsign?: string; routeId?: string; directionId?: string; realTime?: boolean; cancelled?: boolean; tripCancelled?: boolean;
  place: RawStop; nextStops?: RawStop[]; tripFrom?: Partial<RawStop>; tripTo?: Partial<RawStop>;
}
export interface RawBoard { stopTimes?: (RawDeparture | null)[]; place?: RawStop }
/** A result of the map search, or a stop on the map. */
export interface RawPlace {
  type?: string; id?: string; stopId?: string; name?: string; lat: number; lon: number; country?: string;
  street?: string; houseNumber?: string; zip?: string; category?: string; importance?: number; score?: number; modes?: string[];
  areas?: { name: string; adminLevel?: number; default?: boolean }[];
}

/** It answered with an error, or not at all. The text never says what was asked. */
export class PlannerError extends Error {
  readonly status: number | null;
  constructor(status: number | null, why = "") {
    super(status ? `timetable error ${status}` : `timetable not reached (${why})`);
    this.name = "PlannerError";
    this.status = status;
  }
}

const PATIENCE = 12_000; // ms to wait for an answer
const KEPT = 30_000;     // ms: nobody accepts an older answer
const MOST = 150;        // answers kept at most
interface Asked { at: number; running: boolean; answer: Promise<unknown> }
const saved = new Map<string, Asked>();
const count = { asked: 0, shared: 0 };

/** A trip with a piece missing: it would end somewhere else than it says. */
const broken = (x: unknown) => typeof x === "object" && x !== null && "legs" in x && Array.isArray(x.legs) && x.legs.some((leg) => leg == null);
/** An empty entry in a list is left out: one broken train must not cost the whole answer. */
function withoutHoles(x: unknown): unknown {
  if (Array.isArray(x)) return x.flatMap((v: unknown) => (v == null || broken(v) ? [] : [withoutHoles(v)]));
  if (typeof x === "object" && x !== null) for (const [k, v] of Object.entries(x)) if (typeof v === "object" && v !== null) (x as Record<string, unknown>)[k] = withoutHoles(v);
  return x;
}

async function ask(path: string): Promise<unknown> {
  let res;
  try {
    res = await fetch(config.routing.url + path, { headers: { "User-Agent": config.routing.userAgent, Accept: "application/json" }, signal: AbortSignal.timeout(PATIENCE) });
  } catch (e) { throw new PlannerError(null, e instanceof Error ? e.name : "error"); }
  if (!res.ok) throw new PlannerError(res.status);
  return withoutHoles(await res.json());
}

/** fresh: how old (ms) an answer may be that someone else got. 0: only one that is on its way right now. */
export function routerGet<T>(path: string, fresh = 0): Promise<T> {
  const now = Date.now(), hit = saved.get(path);
  if (hit && (hit.running || now - hit.at < fresh)) { count.shared++; return hit.answer as Promise<T>; }
  for (const [k, v] of saved) if (!v.running && now - v.at >= KEPT) saved.delete(k);
  if (saved.size >= MOST) saved.delete(saved.keys().next().value!);
  count.asked++;
  const mine: Asked = { at: now, running: true, answer: ask(path) };
  saved.delete(path);
  saved.set(path, mine);
  const forgetIt = () => { if (saved.get(path) === mine) saved.delete(path); };
  mine.answer.then(() => { mine.running = false; if (!fresh) forgetIt(); }, forgetIt); // a failed one may be tried again right away
  return mine.answer as Promise<T>;
}
/** Would asking this cost nothing? */
export const isKnown = (path: string, fresh: number): boolean => { const hit = saved.get(path); return !!hit && (hit.running || Date.now() - hit.at < fresh); };

/** For tests: nothing was ever asked. */
export function forgetPlanner(): void { saved.clear(); count.asked = count.shared = 0; }
/** Once an hour: how much we ask of the volunteers. They want to hear from apps with more than about 720 requests a day. */
export function reportCalls(every = 3600_000): void {
  setInterval(() => { if (count.asked) log("timetable", { requests: count.asked, shared: count.shared }); count.asked = count.shared = 0; }, every).unref();
}
