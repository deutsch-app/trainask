// What screen readers hear when the situation changes: where you are, the question the board asks and what went wrong
// with a later ride. None of them hides another. Also what the voice says before you get off.

import type { Leg, Ride, Trip } from "../../../../shared/contracts.ts";
import { now } from "../../core/clock.ts";
import { t, type TextKey } from "../../core/i18n/index.ts";
import type { Vars } from "../../core/i18n/text.ts";
import { pastStop } from "../../core/moving.ts";
import { fmtSec, hm } from "../../core/time.ts";
import { isRide, isRoad, rideAfter, stopWordInline, trackInline, trackText } from "../../core/transport.ts";
import type { RideState, Where } from "../../core/where.ts";
import { chanceOf, trouble } from "./boards/parts.ts";
import { atSpot, awayFrom, inVehicle, lastMetres } from "./look/you.ts";
import { wayAhead } from "./look/overtake.ts";
import type { Board, RunView, Say } from "./view.ts";

/** Texts may carry <b> and <strong>: not in what is spoken. */
export const plain = (k: TextKey, v?: Vars): string => t(k, v).replace(/<[^>]+>/g, "");
export const sayText = ({ k, v }: Say): string => plain(k, v);
const sentence = (parts: string[]): string => parts.filter(Boolean).map((x) => (/[.?!:]$/.test(x) ? x : `${x}.`)).join(" ");

/** "Get ready: Darmstadt in 5 minutes. Then S3 at 15:12, platform 4." */
export function sayReady(legs: Leg[], li: number): string {
  const ride = legs[li]!, next = legs[rideAfter(legs, li)], n = Math.max(1, Math.ceil((Date.parse(ride.arr) - now()) / 60_000));
  return plain(n === 1 ? "al.sayReady1" : "al.sayReady", { stop: ride.to, n })
    + (next && isRide(next) ? ` ${plain("al.sayThen", { line: next.line, time: hm(next.dep), place: trackInline(next) || t("al.checkSign") })}` : "");
}
export const sayMoved = (ride: Ride, { from, to }: { from: string; to: string }): string => plain("al.moved", { word: stopWordInline(ride), to, from });

const STATE: Partial<Record<RideState, TextKey>> = { heading: "say.heading", atStop: "say.atStop", boarding: "say.boarding", onboard: "say.onboard" };
let toldSplit = "";                              // that the train is divided: once, when you start waiting
export function spoken(trip: Trip, where: Where, bad: number, arrived: boolean): string {
  const { legs } = trip, ride = legs[where.li];
  if (!ride || !isRide(ride)) return t(arrived || !lastMetres(trip) ? "b.done" : "b.lastWalk");
  const { state, stage, doubt, moved } = where, riding = inVehicle(where), past = pastStop(where), missed = state === "missed";
  const off = !riding && bad === where.li;       // it doesn't run, so nothing about how to catch it
  const asks = !!where.ask && !missed && !(riding && where.offRoute), track = trackText(ride.track), there = state === "atStop" && atSpot(ride, where);
  const v = { line: ride.line, stop: ride.to, n: where.stopsLeft || 1, from: ride.from, time: hm(ride.dep), place: ride.track ? `, ${trackInline(ride)}` : "" };
  const chance = chanceOf(trip, where), way = missed ? wayAhead() : null, c = way?.chance;
  if (chance?.where === "there" && bad < 0) {
    const safe = legs[chance.li] as Ride;
    return sentence([plain("ah.look", { line: chance.line }), plain("ah.safe", { line: safe.line, time: hm(safe.dep), end: hm(trip.end) })]);
  }
  if (way && c) return sentence([plain("ah.title", { line: ride.line }), plain("b.take", { line: (way.legs[0] as Ride).line, time: hm(way.legs[0]!.dep) }), plain(c.live ? "ah.then" : "ah.maybe", { stop: c.stop, line: c.line, time: hm(c.dep) })]);

  const say: string[] = [], broken = legs[bad], placed = !asks && state === "atStop";
  if (past) say.push(plain("b.past", v));
  else if (off && !missed) { /* what went wrong comes below */ }
  else if (where.waits) say.push(plain("b.waits", v));
  else if (missed) say.push(plain(where.offRoute ? "b.leftEarly" : "b.missed", v));
  else if (state === "alight" || (riding && stage === "off")) say.push(plain("say.alight", v));
  else if (riding && stage === "ready") say.push(sayReady(legs, where.li));
  else if (riding && doubt) say.push(plain(doubt.stop ? "ms.skipped" : "ms.early", { line: ride.line, stop: doubt.stop }));
  else if (moved?.li === where.li && !riding && !asks) say.push(sayMoved(ride, moved));
  else if (placed && there && !isRoad(ride)) say.push(plain("al.sayStation", v), plain(track ? "al.checkTrack" : "al.checkSign", { track }));
  else if (placed && !there) say.push(aheadText(ride));
  else if (!asks) { const k = STATE[state]; if (k) say.push(plain(k, v)); }
  if (state === "atStop" && !off && ride.split?.at && toldSplit !== ride.tripId) { toldSplit = ride.tripId; say.push(plain("b.split", { at: ride.split.at, to: ride.split.to })); }
  if (asks && !past && !off) say.push(plain("b.areYouOn", v));
  if (broken && isRide(broken) && !(bad === where.li && missed)) say[past || missed ? "unshift" : "push"](sayText(trouble(broken))); // "Your next option:" stays last
  return sentence(say);
}
/** "Platform 6, 250 m ahead" */
function aheadText(ride: Ride): string {
  const away = awayFrom(ride), place = trackInline(ride) || ride.from;
  return away === null ? place : plain("b.ahead", { place, m: Math.max(10, Math.round((away * 1.3) / 10) * 10) });
}

const PACE = ["easy", "fast", "jog", "run"] as const;
const paceName = (run: RunView) => t(`run.${PACE[run.i] ?? "run"}`);
/** When the pace or the verdict changes. */
export const spokenRun = (run: RunView): string => [
  paceName(run), plain(run.vague ? "run.sayVague" : "run.say", { m: run.meters, place: run.place, time: fmtSec(run.secs), kmh: run.kmh }),
  run.verdict === "ok" ? t("run.ok") : run.verdict === "away" ? plain("run.away", { place: run.place }) : "",
].filter(Boolean).join(" ");
/** "Don't run": the reason and what the way round costs. */
export function spokenCalm({ ride, needsRun, cost }: Extract<Board, { board: "calm" }>): string {
  const price = !cost ? "" : cost.is === "arrives" ? plain("b.arrives", { time: hm(cost.at) }) : plain(cost.much ? "fin.costMore" : "fin.cost", { n: cost.n });
  return sentence([plain(needsRun ? "run.calmWalk" : "run.calm", { line: ride.line }), price]);
}
