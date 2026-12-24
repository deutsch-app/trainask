// What the station shows at one moment, worked out from the answer and the time. Pure: no page, no words.
// A lane that looks the same as before stays the same object, so only what really changed is drawn again.

import type { StationAnswer, StationTrain } from "../../../../shared/contracts.ts";
import { lateBy } from "./figures.ts";
import { phase, railSpan, times } from "../vehicle/index.ts";

const MIN = 60_000, FEW = 6;
/** Pulled out: its picture stays two seconds longer than its words, until it has slid away. */
const AFTER = 2000;

/** far: not in the picture yet | near: under a minute | in: stands here | out: pulls out | off: cancelled */
export type Look = "free" | "far" | "coming" | "near" | "in" | "out" | "off";
export interface LaneView {
  key: string;
  /** "" = nobody knows the platform yet */
  platform: string;
  look: Look;
  /** the train the words are about */
  first: StationTrain | null;
  /** the train a tap opens: never a cancelled one */
  next: StationTrain | null;
  late: number;
  /** the trains on the rail */
  trains: StationTrain[];
  wish: boolean;
}
export interface FreeView { platform: string; next: StationTrain | null; wish: boolean }
export interface Picture {
  known: LaneView[];
  open: LaneView[];
  /** how many lanes without a platform there are, shown or not */
  openAll: number;
  /** "show all" or "show fewer" makes sense */
  more: boolean;
  free: FreeView[];
  /** no train in view tells its platform: those come first, the free platforms below them */
  untracked: boolean;
}
/** The first ride of a result. */
export interface Pointed { tripId: string; line: string; dep: string }
export interface Wants { showAll?: boolean; wished?: Pointed | null; yours?: Pointed[] }

export const trainKey = (x: StationTrain): string => `${x.tripId}|${x.planned}|${x.cancelled ? 1 : 0}`;
export const sameTrain = (ride: Pointed, x: StationTrain): boolean => x.tripId === ride.tripId || (x.line === ride.line && Math.abs(Date.parse(x.dep) - Date.parse(ride.dep)) < 3 * MIN);

/** A train on its way out stays until it has left the picture, also when the answer no longer has it. */
export const stillLeaving = (before: StationTrain[], fresh: StationTrain[], at: number): StationTrain[] =>
  before.filter((x) => phase(times(x), at) === "out" && !fresh.some((y) => y.tripId === x.tripId));

interface Lane { key: string; platform: string; list: StationTrain[] }
/** Every known platform, then one lane per line and direction for trains without one. A platform is never guessed. */
function lanesOf(data: StationAnswer, trains: StationTrain[]): [Lane[], Lane[]] {
  const known: Lane[] = data.platforms.map((platform) => ({ key: `p${platform}`, platform, list: [] })), byPlatform = new Map(known.map((l) => [l.platform, l])), open = new Map<string, Lane>();
  for (const train of trains) {
    const key = `l${train.line}|${train.headsign}`, lane = byPlatform.get(train.track) ?? open.get(key) ?? { key, platform: "", list: [] };
    if (!lane.platform) open.set(key, lane);
    lane.list.push(train);
  }
  return [known, [...open.values()]];
}

/** Which train speaks for this lane, and how it looks. */
function laneView({ key, platform, list }: Lane, at: number, wished: Pointed | null): LaneView {
  const here = list.filter((x) => phase(times(x), at) !== "gone"), runs = here.filter((x) => !x.cancelled), span = railSpan() * MIN;
  // the train at the platform counts first; a cancelled one is news while it is close, but never "the next train"
  let first = runs.find((x) => phase(times(x), at) === "in") ?? here[0] ?? null;
  if (first?.cancelled && times(first).arr - at > span) first = runs[0] ?? first;
  // while one pulls out, the words already belong to it; the next train takes over once it is gone
  const what = first ? phase(times(first), at) : "gone", left = first ? times(first).arr - at : 0;
  const far = !first || (what === "coming" && left > span);
  const look: Look = far ? (platform || !first ? "free" : "far") : first!.cancelled ? "off" : what === "coming" && left < MIN ? "near" : what as Look;
  return {
    key, platform, look, first, next: first?.cancelled ? runs[0] ?? null : first, late: first ? lateBy(first) : 0,
    trains: list.filter((x) => { const { arr, dep } = times(x); return arr < at + span + MIN && (phase({ arr, dep }, at) !== "gone" || phase({ arr, dep }, at - AFTER) !== "gone"); }),
    wish: !!wished && list.some((x) => sameTrain(wished, x)),
  };
}
const signOf = (x: StationTrain | null) => x && [trainKey(x), x.arr, x.dep, x.headsign, x.last, x.section, x.line, x.mode, x.ends];
const laneSign = (l: LaneView) => JSON.stringify([l.look, l.late, l.wish, signOf(l.first), signOf(l.next), l.trains.map(signOf)]);
const freeSign = (f: FreeView) => JSON.stringify([f.wish, signOf(f.next)]);
/** The old objects wherever nothing changed; the old list if nothing changed at all. */
function reuse<T>(fresh: T[], before: T[] | undefined, key: (x: T) => string, sign: (x: T) => string): T[] {
  if (!before) return fresh;
  const old = new Map(before.map((x) => [key(x), x])), list = fresh.map((x) => { const was = old.get(key(x)); return was && sign(was) === sign(x) ? was : x; });
  return list.length === before.length && list.every((x, i) => x === before[i]) ? before : list;
}

export function paint(data: StationAnswer, leaving: StationTrain[], at: number, { showAll = false, wished = null, yours = [] }: Wants = {}, before: Picture | null = null): Picture {
  const span = railSpan() * MIN, [all, unknown] = lanesOf(data, [...leaving, ...data.trains]);
  const inView = (x: StationTrain) => { const p = phase(times(x), at); return p === "out" || (p !== "gone" && times(x).arr - at <= span); };
  const open = unknown.filter((l) => l.list.some((x) => phase(times(x), at) !== "gone"));
  const untracked = open.length > 0 && !data.trains.some((x) => x.track && inView(x)), limit = untracked ? 2 * FEW : FEW;
  // the trains of your results are never hidden behind "show all"
  const few = showAll ? open : open.filter((l, i) => i < limit || l.list.some((x) => yours.some((ride) => sameTrain(ride, x))));
  const view = (l: Lane) => laneView(l, at, wished), laneKey = (l: LaneView) => l.key;
  const picture: Picture = {
    known: reuse(all.filter((l) => l.list.some(inView)).map(view), before?.known, laneKey, laneSign),
    open: reuse(few.map(view), before?.open, laneKey, laneSign),
    openAll: open.length, more: open.length > (showAll ? limit : few.length), untracked,
    free: reuse(all.filter((l) => !l.list.some(inView)).map((l): FreeView => ({
      platform: l.platform, next: l.list.find((x) => !x.cancelled && phase(times(x), at) === "coming") ?? null, wish: !!wished && l.list.some((x) => sameTrain(wished, x)),
    })), before?.free, (f) => f.platform, freeSign),
  };
  const same = before && (Object.keys(picture) as (keyof Picture)[]).every((k) => picture[k] === before[k]);
  return same ? before : picture;
}
