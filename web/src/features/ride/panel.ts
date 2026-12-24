// What stands around the board: how you're moving, what comes next, the plan B, the train on the platform track, the pocket screen.

import type { Pos, Ride, Trip } from "../../../../shared/contracts.ts";
import { useMe } from "../../app/stores/me.ts";
import { now } from "../../core/clock.ts";
import { t } from "../../core/i18n/index.ts";
import { brokenRide, pastStop } from "../../core/moving.ts";

import { hm, mins } from "../../core/time.ts";
import { iconOf, isRide, stopWordInline, trackInline } from "../../core/transport.ts";
import { walkTitle } from "../../core/walk.ts";
import type { Movement, Where } from "../../core/where.ts";
import { asChance, minutesTo, trouble } from "./boards/parts.ts";
import { checkedText } from "./look/checks.ts";
import { wayAhead } from "./look/overtake.ts";
import { firstWay, newRide, nextOne } from "./look/ways.ts";
import { gpsFresh, inVehicle, moreTime } from "./look/you.ts";
import { plain, sayMoved, sayText } from "./spoken.ts";
import { pointAt, rideLine, shapeOf } from "./track/line.ts";
import type { BackupView, Board, NextView, PocketView, SenseView } from "./view.ts";

const RAIL = 20;                                 // minutes before departure the train comes into the picture
export const onFoot = (where: Where): boolean => where.movedAs === "walk" || where.movedAs === "run";

const MOVES: Record<Movement, SenseView["icon"]> = { walk: "walk", run: "run", still: "still", vehicle: "train" };
/** How the app thinks you're moving, so you can see (and correct) what it believes. */
export function senseNow(trip: Trip, where: Where): SenseView | null {
  if (where.state === "done" && !onFoot(where)) return null; // you've arrived: never "you're riding"
  const ride = trip.legs[where.li], riding = inVehicle(where) && !!ride && isRide(ride), gps = gpsFresh(60), pos = useMe.getState().pos;
  const text = riding ? plain(where.ask || !where.sure ? "sense.maybe" : "sense.onboard", { line: ride.line }) : where.movedAs ? t(`sense.${where.movedAs}`) : "";
  const how = gps || where.state === "done" ? "" : t(pos ? "sense.noSignal" : "sense.noGps");
  return { icon: riding ? iconOf(ride.mode) : where.movedAs ? MOVES[where.movedAs] : "pin", text: text || (how ? "" : t(gps ? "lt.gpsOn" : "sense.searching")), how, checked: checkedText() };
}

/** What comes after the step you're at. */
export function nextNow(trip: Trip, where: Where): NextView | null {
  const { legs } = trip, { li } = where, ride = legs[li];
  if (!ride || !isRide(ride) || where.state === "missed" || pastStop(where) || brokenRide(trip, where, moreTime()) >= 0) return null; // the board shows the way on
  if (!inVehicle(where)) return { is: "ride", ride, stops: ride.stops.length + 1 }; // still before the ride: what happens on it
  const after = legs[li + 1];
  if (!after) return null;
  if (isRide(after)) return { is: "change", ride: after };
  const [title, sub] = walkTitle(legs, li + 1);
  return { is: "walk", title, sub };
}

/** "If you miss it: RE60 at 15:12, 14 min later": before the first ride from what's already loaded; at a change what was just loaded. */
export function backupNow(trip: Trip, where: Where, bad: number): BackupView | null {
  if (bad >= 0 || !["heading", "atStop", "boarding"].includes(where.state)) return null;
  const change = where.li > trip.legs.findIndex(isRide), other = change && (where.ask || where.waits) ? firstWay() : null;
  if (change && !other) return null;
  const way = where.waits ? wayAhead() : null, bus = way?.legs.find(isRide); // nobody knows if it still comes: this one overtakes it
  if (way?.chance && bus) return { command: "ahead", ride: bus, later: 0, way: asChance(way.chance) };
  const next = other ? null : nextOne(), ride = other ? newRide(other) : next?.trip.legs.find(isRide);
  if (!ride) return null;
  return { command: other ? "take" : "backup", ride, later: Math.max(0, other ? mins(trip.end, other.trip.end) : next!.later), way: null };
}

/** The train to draw gliding in on the platform track, during the last minutes before you board. */
export function railNow(trip: Trip, where: Where, bad: number, board: Board): Ride | null {
  const instead = (bad >= 0 && where.state !== "alight") || where.state === "missed" || board.board === "calm" || pastStop(where) ? firstWay() : null; // the train that gets you there instead
  const ride = instead ? newRide(instead) : trip.legs[where.li];
  if (!ride || !isRide(ride)) return null;
  if (!instead && (bad >= 0 || where.ask || !["heading", "atStop", "boarding"].includes(where.state))) return null;
  const left = (Date.parse(ride.dep) - now()) / 60_000;
  return left <= RAIL && left >= -0.4 ? ride : null;
}

/** On board without GPS (tunnel): where the train should be by now. */
export function guessNow(trip: Trip, where: Where): Pos | null {
  const ride = trip.legs[where.li];
  if (!ride || !isRide(ride) || !inVehicle(where) || where.offRoute || gpsFresh(30)) return null;
  const shape = shapeOf(ride);
  return shape.line.length ? pointAt(shape, rideLine(ride).alongAt(now())) : null; // with its stands at the stops
}

/** What went wrong, for the pocket: cancelled, broken change, missed, past your stop ("" = nothing). */
export function wrongNow(trip: Trip, where: Where, bad: number): string {
  const ride = trip.legs[where.li], broken = trip.legs[bad];
  if (!ride || !isRide(ride)) return "";
  if (pastStop(where)) return plain("pk.past", { stop: ride.to });
  if (where.state === "missed") return plain(where.offRoute ? "pk.left" : "pk.missed", { line: ride.line });
  return broken && isRide(broken) && where.state !== "alight" && where.stage !== "off" ? sayText(trouble(broken)) : "";
}
/** The dark screen in your pocket: the one number that matters now. */
export function pocketNow(trip: Trip, where: Where, why: string): PocketView | null {
  const ride = trip.legs[where.li], riding = inVehicle(where);
  if (!ride || !isRide(ride) || where.state === "done") return null;
  const minutes = `${Math.max(0, minutesTo(riding ? ride.arr : ride.dep))} min`, ready = `${t("al.ready")}: ${ride.to}`, { moved, stage } = where;
  if (!riding && moved) return { big: `${stopWordInline(ride)} ${moved.to}`, sub: sayMoved(ride, moved), mood: "track" };
  if (why) return stage === "ready" ? { big: minutes, sub: `${ready}. ${why}`, mood: "bad" } : { big: t("pk.look"), sub: why, mood: "bad" };
  const mood = !riding ? "" : where.state === "alight" ? "off" : stage ?? "";
  const sub = mood === "ready" ? ready : riding ? ride.to : [ride.line, trackInline(ride), hm(ride.dep)].filter(Boolean).join(" · ");
  return { big: mood === "off" ? t("b.getOff") : minutes, sub, mood };
}
