// One look, every second: where are you, what must ring, is another way needed, what does the screen show.

import type { Ride, Trip } from "../../../../shared/contracts.ts";
import { api } from "../../app/api.ts";
import { useMe } from "../../app/stores/me.ts";
import { liveTrip, rideStore, useRide } from "../../app/stores/ride.ts";
import { useView } from "../../app/stores/view.ts";
import { isRealTime, now } from "../../core/clock.ts";
import { brokenRide, measured, pastStop } from "../../core/moving.ts";
import { iconOf, isRide, isWalk, rideAfter } from "../../core/transport.ts";
import { sameTrip, tripKey } from "../../core/trip.ts";
import type { Where } from "../../core/where.ts";
import { say } from "../../ui/say.ts";
import { buzz } from "../../ui/toast.ts";
import { device } from "../device/index.ts";
import { setMeIcon, showGuess, showLeg } from "../map/index.ts";
import { hush, isRinging } from "./alarm.ts";
import { createAlerts } from "./alerts.ts";
import { boardFor } from "./boards/index.ts";
import { chanceOf } from "./boards/parts.ts";
import { publish, same, useRideInfo } from "./info.ts";
import { startChecks, stopChecks } from "./look/checks.ts";
import { lastConnection } from "./look/last.ts";
import { lookAhead, wayAhead } from "./look/overtake.ts";
import { firstWay, forgetWay, needWay, nextOne } from "./look/ways.ts";
import { atSpot, gpsFresh, inVehicle, lastMetres, mayBeWalking, moreTime, sample } from "./look/you.ts";
import { pocketTrouble, resetMoments, ringAll, runNudge } from "./moments.ts";
import { backupNow, guessNow, nextNow, onFoot, pocketNow, railNow, senseNow, wrongNow } from "./panel.ts";
import { saveRide } from "./saved.ts";
import { spoken, spokenCalm, spokenRun } from "./spoken.ts";
import { rideLine } from "./track/line.ts";
import { createTracker } from "./track/tracker.ts";
import type { Board } from "./view.ts";

const MIN = 60_000, CLOSE = 10 * MIN;            // real time after arriving: then the trip ends by itself
const LOOK = 120_000;                            // real time between two looks which vehicle this is
const SLEPT = 90_000, GPS_WAKES = 6000, GPS_SLOW = 30_000;          // the phone slept: when you open the app, GPS needs a moment as well

export const tracker = createTracker(), alerts = createAlerts();
export const save = (): void => saveRide(tracker.serialize(), alerts.serialize());

const START = { situation: "", pace: "", ways: "", doubted: "", looked: 0, lastLook: 0, awakeAt: 0, wasSpot: false, resting: false, arrivedAt: 0 };
let mem = { ...START };
let close = () => {};
/** A trip begins. over: end it, you arrived long ago. */
export function resetTick(over: () => void): void { mem = { ...START }; close = over; resetMoments(); }
/** After a reload in the middle of a ride: GPS needs a moment. */
export function gpsComes(): void { mem.awakeAt = Date.now(); }
/** You look at the live screen again: say and show the situation once more. */
export function sayAgain(): void { mem.situation = ""; }

let looking = false, again = false;
/** Look now. Something new while it is looking (an answer, another way): once more right after. */
export function tick(): void {
  again = true;
  if (looking) return;
  looking = true;
  try { for (let n = 0; again && n < 3; n++) { again = false; look(); } } finally { looking = false; }
}

/** The arrival at your last stop as your phone measured it: the last look counts, not the worst one, and never later than now. */
function reachedNow(trip: Trip, where: Where): string | null {
  const { reached } = useRide.getState(), ride = trip.legs[where.li], last = trip.legs.at(-1)!;
  if (ride && isRide(ride) && inVehicle(where)) return ride.measured && rideAfter(trip.legs, where.li) < 0 ? trip.end : null;
  if (where.state !== "done" || mem.resting || !reached) return reached;
  const walk = isWalk(last) ? last.minutes * MIN : 0;
  return Date.parse(reached) - walk > now() ? new Date(now() + walk).toISOString() : reached;
}
function hasArrived(trip: Trip, where: Where): boolean {
  if (where.state !== "done") return false;
  return useRide.getState().arrived || (!lastMetres(trip) && !mayBeWalking(trip)) || now() > Date.parse(trip.end) + 10 * MIN; // stays, even if you walk on
}

/** Another way is worth loading when something broke, or when a change may have been missed. */
function lookForWays(trip: Trip, where: Where, bad: number, board: Board): void {
  const { alt } = useRide.getState(), { state, li } = where, ride = trip.legs[li], missed = state === "missed", past = pastStop(where), calm = board.board === "calm";
  if (!where.offRoute && (missed || where.waits) && ride && isRide(ride) && !(alt && "loading" in alt) && (alt || !missed))
    void lookAhead(ride, trip.legs, li, firstWay()?.trip.end ?? nextOne()?.trip.end, tick);
  const unsure = (where.ask || where.waits) && !inVehicle(where) && li > trip.legs.findIndex(isRide);
  if (bad >= 0 || calm || missed || past || unsure) needWay(`${missed ? "missed" : past ? "past" : bad >= 0 ? "broken" : calm ? "late" : "unsure"}|${li}|${bad}`);
  else if (alt) forgetWay();                     // it was fine after all
}

/** In some other vehicle, or it skipped a stop: a quiet look which one this is. Only a sure answer is worth a question. */
async function whichVehicle(): Promise<void> {
  const { trail } = useMe.getState(), trip = liveTrip();
  if (!trail.length || !trip || !isRealTime()) return;
  try {
    const { sure, candidates } = await api.detect({ fixes: trail, prefer: trip.legs.map((l) => l.tripId).filter(Boolean) }), [first] = candidates;
    const live = liveTrip(), li = useRide.getState().where?.li ?? -1; // as it is now: you may have changed trains meanwhile
    if (sure && first && sameTrip(live, trip) && first.tripId !== live?.legs[li]?.tripId) useRideInfo.setState((s) => ({ other: { n: (s.other?.n ?? 0) + 1, list: candidates } }));
  } catch { /* the next look comes */ }
}
function doubts(ride: Ride, where: Where): void {
  const driving = where.offRoute && where.movedAs === "vehicle" && !pastStop(where) && Date.now() - mem.looked > LOOK, doubted = !!where.doubt && mem.doubted !== ride.tripId;
  if (driving) mem.looked = Date.now();
  if (doubted) mem.doubted = ride.tripId;
  if (driving || doubted) void whichVehicle();
}

/** You're there: no more requests, sensors or bright screen. Taken back if you turn out to be still riding. */
function rest(where: Where, arrived: boolean): void {
  const over = where.state === "done";
  if (over !== mem.resting) {
    mem.resting = over;
    if (over) { stopChecks(); device.stopMotion(); } else { startChecks(tick); void device.startMotion(); }
  }
  if (arrived && !mem.arrivedAt) { mem.arrivedAt = Date.now(); void device.stayAwake(false); }
  else if (!arrived && mem.arrivedAt) { mem.arrivedAt = 0; void device.stayAwake(true); }
}

/** The situation changed: say it, feel it, show it on the map, keep it. told: the alarm said something already. */
function announce(trip: Trip, where: Where, bad: number, board: Board, told: string): void {
  const { arrived } = useRide.getState(), ride = trip.legs[where.li], run = board.board === "run" ? board.run : null, live = useView.getState().view === "live";
  const situation = [tripKey(trip), where.li, where.state, where.ask, bad, pastStop(where), where.stage, where.moved?.to, ride && isRide(ride) ? ride.track : "", !!where.doubt, arrived].join("#");
  const pace = [run ? `${run.i}${run.verdict === "ok" || run.verdict === "away" ? run.verdict : ""}` : board.board === "calm" ? "calm" : "", wayAhead()?.legs[0]?.tripId, chanceOf(trip, where)?.where].join("#");
  const spot = where.state === "atStop" && !!ride && isRide(ride) && atSpot(ride, where), text = () => told || (run ? spokenRun(run) : board.board === "calm" ? spokenCalm(board) : spoken(trip, where, bad, arrived));
  const fresh = situation !== mem.situation;
  if (fresh || pace !== mem.pace) say(text());
  else if (spot && !mem.wasSpot) say(text());    // you've reached the right place
  if (fresh) {
    if (told || where.state === "alight") { /* the alarm did already */ } else buzz(bad >= 0 || where.ask ? [80, 60, 80] : 25);
    if (where.li >= 0 && live) showLeg(where.li, where.state === "atStop" ? "board" : "path");
  }
  const ways = `${nextOne()?.i}#${firstWay()?.trip.end}`, news = fresh || pace !== mem.pace || ways !== mem.ways;
  Object.assign(mem, { situation, pace, ways, wasSpot: spot });
  if (news) save();
}

/** Just woken, and the last position is from before: a few seconds without alarms, or it would say "get off now" for a stop long behind you. */
function wakingUp(): boolean {
  const at = Date.now(), slept = mem.lastLook > 0 && at - mem.lastLook > SLEPT;
  mem.lastLook = at;
  if (slept && !document.hidden && useMe.getState().fixAt) mem.awakeAt = at;
  return at - mem.awakeAt < GPS_WAKES && !gpsFresh(30);
}

function look(): void {
  const raw = liveTrip();
  if (!raw) return;
  if (mem.arrivedAt && Date.now() - mem.arrivedAt > CLOSE) return close();
  const seen = tracker.update(raw.legs, sample()), riding = inVehicle(seen);
  const bad = brokenRide(raw, seen, moreTime()), trip = measured(raw, seen, moreTime()); // trip: with the delay your phone measured, for everything you see
  if ((!riding || pastStop(seen)) && isRinging()) hush(); // you got off, or it's too late

  const mine = raw.legs[seen.li], next = trip.legs[rideAfter(trip.legs, seen.li)];
  const metersLeft = riding && mine && isRide(mine) && (seen.progress ?? 0) > 0 ? (1 - seen.progress!) * rideLine(mine).total : null;
  const was = useRide.getState(), { stage, moved, events } = wakingUp() ? { stage: was.where?.stage, moved: was.where?.moved, events: [] }
    : alerts.update({ legs: trip.legs, where: seen, now: now(), fresh: gpsFresh(30), soon: Date.now() - mem.awakeAt < GPS_SLOW, speed: useMe.getState().speeds.moving, metersLeft });
  const told = ringAll(alerts, events, trip, seen);
  const where: Where = { ...seen, stage, moved, ringing: isRinging(), risk: riding && !!next && isRide(next) && !!next.risk };
  const reached = reachedNow(trip, where);
  if (!same(where, was.where) || reached !== was.reached) rideStore.patch({ where, reached });
  const arrived = hasArrived(trip, where);
  if (arrived !== was.arrived) rideStore.patch({ arrived });

  const board = boardFor(trip, where, bad), ride = trip.legs[where.li], why = wrongNow(trip, where, bad), guess = guessNow(trip, where);
  lookForWays(trip, where, bad, board);
  if (ride && isRide(ride)) doubts(ride, where);
  pocketTrouble(why, useRideInfo.getState().pocket);
  runNudge(board.board === "run" ? board.run : null);
  setMeIcon(ride && isRide(ride) && riding ? iconOf(ride.mode) : onFoot(where) ? (where.movedAs as "walk" | "run") : null);
  showGuess(useView.getState().view === "live" ? guess : null);

  const pocket = pocketNow(trip, where, why);
  if (!pocket && useRideInfo.getState().pocket) useRideInfo.setState({ pocket: false });
  publish({
    board: { ...board, ringing: isRinging() }, rail: railNow(trip, where, bad, board), sense: senseNow(trip, where), next: nextNow(trip, where),
    backup: board.board === "calm" ? null : backupNow(trip, where, bad), // the board already offers the best way on
    last: lastConnection(), pocket, trip, current: where.li < 0 ? trip.legs.length : where.li, riding, over: where.state === "done", guess,
  });
  announce(trip, where, bad, board, told);
  rest(where, arrived);
}
