// Is this train divided on the way?
// Nobody says so in the open data, but it can be seen: two trains leave the same platform at the same minute, call at the
// same stops at the same times, and then go different ways. Whoever sits in the wrong part ends up somewhere else.
// Anything unsure is null: a wrong warning is worse than none.

import type { Split } from "../../shared/contracts.ts";
import { memory } from "../memory.ts";
import { routerGet, type RawBoard, type RawDeparture } from "./planner.ts";
import { lineName } from "./shape.ts";
import { parentStop } from "./status.ts";

const LONG_DISTANCE = ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL"];
export const DIVIDED = [...LONG_DISTANCE, "REGIONAL_FAST_RAIL", "REGIONAL_RAIL", "SUBURBAN"]; // buses, trams and U-Bahn trains aren't
const board = memory<Train[]>(30 * 60_000, 200);

interface Call { name: string; id: string; time: number }
interface Train { tripId: string; name: string; mode: string; headsign: string; dep: number; track: string; cancelled: boolean; next: Call[] }

const sameStop = (a: Omit<Call, "time">, b: Omit<Call, "time">) => a.name === b.name || (!!a.id && a.id === b.id);
const sameCall = (a: Call, b: Call) => sameStop(a, b) && a.time === b.time;
const bare = (name: string) => !name || /^(Hauptbahnhof|Hbf\.?|Bahnhof)$/i.test(name);
const goesTo = (train: Train) => (bare(train.headsign) ? train.next.at(-1)!.name : train.headsign);
/** Two entries for one and the same train: the timetables of two countries both know "IC 63". An S-Bahn's "S1" is no train number. */
function sameNumber(a: Train, b: Train): boolean {
  const number = (x: Train) => lineName(x.name).number || (LONG_DISTANCE.includes(x.mode) ? x.name.match(/\d+/)?.[0] : "");
  return !!number(a) && number(a) === number(b);
}

/** A departure from the planner, only what is needed here. */
const toTrain = (s: RawDeparture): Train => ({
  tripId: s.tripId ?? "", name: s.displayName || s.routeShortName || "", mode: s.mode, headsign: (s.headsign || "").trim(),
  dep: Date.parse(s.place?.scheduledDeparture ?? ""), track: s.place?.track || s.place?.scheduledTrack || "",
  cancelled: !!(s.cancelled || s.tripCancelled || s.place?.cancelled),
  next: (s.nextStops || []).map((n) => ({ name: n.name ?? "", id: n.parentId || parentStop(n.stopId), time: Date.parse((n.scheduledArrival || n.scheduledDeparture) ?? "") })),
});

export interface SplitRide { tripId: string; depPlanned: string; toStopId: string; toName: string }
/** Where your train is divided before your stop, and where the other part goes. trains: the departures of your stop. */
export function splitFrom(trains: Train[], { tripId, depPlanned, toStopId, toName }: SplitRide): Split | null {
  const dep = Date.parse(depPlanned), own = trains.find((x) => x.tripId === tripId && x.dep === dep) || trains.find((x) => x.tripId === tripId);
  if (!own || own.cancelled) return null;
  const goal = { name: toName, id: parentStop(toStopId) }, mine = own.next.findIndex((s) => sameStop(s, goal));
  if (mine < 0) return null;
  const parts: { k: number; to: string }[] = [];
  for (const x of trains) {
    if (x.tripId === tripId || x.cancelled || x.dep !== own.dep || sameNumber(x, own) || (x.track && own.track && x.track !== own.track)) continue;
    let k = 0;
    while (k < own.next.length && k < x.next.length && sameCall(own.next[k], x.next[k])) k++;
    if (k < 2 && !(k === 1 && own.track && x.track)) continue;             // one stop in common can be chance, unless they share a platform
    if (k === own.next.length || k === x.next.length) continue;            // one of them only ends earlier
    if (mine < k || x.next.some((s) => sameStop(s, goal))) continue;       // either part takes you there
    parts.push({ k, to: goesTo(x) });
  }
  const to = goesTo(own), others = [...new Set(parts.sort((a, b) => a.k - b.k).map((p) => p.to))].filter((name) => name !== to).slice(0, 2);
  return others.length ? { at: own.next[parts[0].k - 1].name, to, others } : null;
}

export const trainsOf = (answer: RawBoard): Train[] => (answer.stopTimes || []).filter((s) => !!s).map(toTrain);

/** The departures of a stop at this minute. Timetables of a day don't change: one request for everybody. */
export function trainsAt(stopId: string, depPlanned: string, mode: string): Promise<Train[]> {
  const minute = new Date(Math.floor(Date.parse(depPlanned) / 60_000) * 60_000 - 60_000).toISOString(); // from a minute before, so nothing is missed
  return board(`${stopId}|${minute}|${mode}`, async () =>
    trainsOf(await routerGet<RawBoard>(`/api/v5/stoptimes?${new URLSearchParams({ stopId, time: minute, n: "12", fetchStops: "true", mode })}`)));
}
