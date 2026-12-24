// The boards before a ride: still at home, on the way, running for it, waiting in the right place.

import type { Iso, Leg, Ride } from "../../../../../shared/contracts.ts";
import { rideStore, useRide } from "../../../app/stores/ride.ts";
import { useMe } from "../../../app/stores/me.ts";
import { now } from "../../../core/clock.ts";
import { short } from "../../../core/format.ts";
import { DETOUR } from "../../../core/geo.ts";
import { IMPOSSIBLE, walkSpeed } from "../../../core/pace.ts";
import { isRoad, isWalk, previousRide, trackInline, trackText } from "../../../core/transport.ts";
import type { Where } from "../../../core/where.ts";
import { createChase } from "../chase.ts";
import { atSpot, awayFrom, gpsFresh, moreTime, rideKey } from "../look/you.ts";
import type { Board, SpotLine, Until, WayLine } from "../view.ts";
import { costNow, otherNow, splitAhead } from "./parts.ts";

const MIN = 60_000;
const NEAR = 5000, ROUGH = 50;                   // metres: near enough to walk; a position this blurred is good for a distance, not for a speed

/** Minutes left as a big number, or the clock time when it's more than an hour. */
export function until(at: Iso): Until {
  const s = (Date.parse(at) - now()) / 1000, n = Math.floor(s / 60);
  return n >= 60 ? { is: "at", at } : s < 60 ? { is: "now" } : { is: "min", n };
}
/** A straight line and a guess for the corners, to 10 m. */
const walkMeters = (straight: number) => Math.round((straight * DETOUR) / 10) * 10;

/** Waiting: how long, which platform, and whether you're in the right place. */
export function waiting(ride: Ride, where: Where): Board {
  const away = awayFrom(ride);
  const spot: SpotLine = !atSpot(ride, where) ? { is: "ahead", meters: away === null ? null : Math.max(10, walkMeters(away)) }
    : Date.parse(ride.dep) - now() < MIN ? { is: "getOn" }
    : isRoad(ride) ? { is: "road", to: ride.headsign || ride.to }
    : { is: "rail" };                            // GPS can't tell two platforms apart: never "right place"
  return { board: "waiting", ride, until: until(ride.dep), spot, split: splitAhead(ride, where) };
}

let chase = createChase();
let gaveUp = "";                                 // the ride that can't be made any more: the advice stays when its time has come, you're still on the way
export function resetBefore(): void { chase = createChase(); gaveUp = ""; }

/** Running after it only hurts: say so, and show the way that works. */
const hopeless = (ride: Ride, pace: number): Board =>
  ({ board: "calm", ride, needsRun: pace !== IMPOSSIBLE, cost: costNow(), other: otherNow(), canTry: !moreTime() && Date.parse(ride.dep) >= now() });
/** Its time has come and you're still far away: no question whether you're on it. */
export const tooFar = (ride: Ride, where: Where): boolean =>
  where.state === "heading" && gaveUp === rideKey(ride) && where.movedAs !== "vehicle" && Date.parse(ride.dep) <= now() && (awayFrom(ride) ?? 0) > 300;

/** How fast to go. A board of its own when you have to hurry, or can't make it; otherwise a line. */
function hurry(ride: Ride, straight: number, secs: number): WayLine | Board {
  const key = rideKey(ride), blur = useMe.getState().accuracy ?? 0, meters = walkMeters(straight), { tryRun, norun } = useRide.getState(), slow = moreTime();
  const c = chase.update({ key, meters, secs, speed: useMe.getState().speeds.walking, at: now(), vague: blur > ROUGH || !gpsFresh(15), norun: norun || slow, force: tryRun === key && !slow });
  // a rough position: you may be much closer than it looks, then nobody can say "hardly possible"
  const unsure = c.calm && blur > ROUGH && (Math.max(0, straight - blur) * DETOUR) / Math.max(1, secs - 20) < (slow || norun ? 1.3 : 2.8);
  gaveUp = c.calm && !unsure ? key : "";
  if (unsure) return { is: "place" };
  if (c.calm) return hopeless(ride, c.i);
  if (c.i > 0 && !slow) return { board: "run", ride, run: { ...c, key, norun, place: trackInline(ride) || short(ride.from), sign: /^\w{1,3}(?=\s|$)/.exec(trackText(ride.track))?.[0] ?? "" } };
  return { is: "pace", i: c.i, meters, stop: ride.from }; // "more time": a line of text, no race
}
export function heading(ride: Ride, legs: Leg[], where: Where): Board {
  if (atSpot(ride, where)) return waiting(ride, where); // already there: no "run", also not in the front car far from the stop's point
  if (tooFar(ride, where)) return hopeless(ride, IMPOSSIBLE);
  const secs = (Date.parse(ride.dep) - now()) / 1000, straight = awayFrom(ride), near = straight !== null && straight < NEAR, before = legs[where.li - 1];
  const walkSecs = near ? walkMeters(straight) / walkSpeed(moreTime()) : before && isWalk(before) ? before.minutes * 60 : 0;
  const moving = where.movedAs === "walk" || where.movedAs === "run" || where.movedAs === "vehicle";
  if (previousRide(legs, where.li) < 0 && !moving && secs - walkSecs - 60 >= 60) { // still at home: when do I have to go?
    const leave = new Date(Date.parse(ride.dep) - (walkSecs + 60) * 1000).toISOString();
    return { board: "leave", ride, until: until(leave), walk: { stop: ride.from, minutes: Math.max(1, Math.round(walkSecs / 60)) } };
  }
  let way: WayLine = { is: "stop", stop: ride.from };
  if (!gpsFresh(60)) way = { is: "noGps" };      // underground: you may be at the platform long ago
  else if (near && secs > 0) {
    const meters = walkMeters(straight);
    if (where.movedAs === "vehicle") way = { is: "toGo", meters, stop: ride.from }; // still in the bus or car
    else if ((useMe.getState().accuracy ?? 0) > Math.max(120, meters * 0.6)) way = { is: "place" }; // somewhere within half a kilometre: no distance, and never "hardly possible"
    else {
      const next = hurry(ride, straight, secs);
      if ("board" in next) return next;
      way = next;
    }
  }
  return { board: "heading", ride, until: until(ride.dep), way };
}
/** "I can't run": for this trip. "I'll try anyway": for this ride. */
export function mayRun(yes: boolean, ride: Ride | null): void {
  rideStore.patch(yes ? { norun: false, tryRun: ride && rideKey(ride) } : { norun: true, tryRun: null });
}
