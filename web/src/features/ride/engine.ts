// The live trip: from "Start trip" to "You're there". Plain TypeScript without React: tick.ts looks every second,
// this file starts and ends it and takes your answers. Only features/ride writes app/stores/ride.ts.

import type { Query, Trip } from "../../../../shared/contracts.ts";
import { useMe } from "../../app/stores/me.ts";
import { liveTrip, rideStore, useRide, type RideStore, type Run } from "../../app/stores/ride.ts";
import { currentTrip, search, useSearch } from "../../app/stores/search.ts";
import { show, useView } from "../../app/stores/view.ts";
import { onTick } from "../../app/ticker.ts";
import { hopeFor } from "../../core/chance.ts";
import { clockRate, now, onClockSet } from "../../core/clock.ts";
import { placeAt } from "../../core/geo.ts";
import { onLangChange, t } from "../../core/i18n/index.ts";
import { brokenRide } from "../../core/moving.ts";
import { isRide } from "../../core/transport.ts";
import { goalName, plannedEnd, tidyTrip, tripKey } from "../../core/trip.ts";
import type { AlertsSaved, Promised, TrackerSaved } from "../../core/where.ts";
import { buzz, toast } from "../../ui/toast.ts";
import { device } from "../device/index.ts";
import { setMeIcon, showGuess } from "../map/index.ts";
import { answered, silence } from "./alarm.ts";
import { mayRun, resetBefore } from "./boards/before.ts";
import { clearInfo, useRideInfo } from "./info.ts";
import { check, checkSoon, startChecks, stopChecks } from "./look/checks.ts";
import { lookForLast } from "./look/last.ts";
import { wayAhead } from "./look/overtake.ts";
import { loadSplits } from "./look/splits.ts";
import { backOnline, firstWay, forgetWay, loadWays, nextOne, startWays } from "./look/ways.ts";
import { inVehicle, moreTime, sample } from "./look/you.ts";
import { forgetRide, savedRide } from "./saved.ts";
import { alerts, gpsComes, resetTick, save, sayAgain, tick, tracker } from "./tick.ts";

/** What you can tell the engine by tapping. Every answer also means "I'm awake". */
export type RideCommand =
  | "aboard" | "missed" | "gone" | "off"       // I'm in it / it left without me / it never came / I got off
  | "alt" | "take" | "ahead" | "backup"         // look for another way / take the first one found / the way with a chance / the next connection
  | "notthere" | "there"                        // the vehicle I hoped for isn't there / I'm at the new platform
  | "run-no" | "run-try"                        // I can't run / I'll try anyway
  | "awake";                                    // stop ringing (also before opening "which one am I in?")

export interface RideEngine {
  /** "Start trip": the trip on screen. aboard: you're in its first ride already. Call it inside the tap (sound, motion). */
  start: (options?: { aboard?: boolean }) => void;
  /** After a reload: goes on with the saved trip. False: there is none, or it's over. */
  resume: () => boolean;
  /** undo: offer "go on" in a message for a few seconds. */
  end: (options?: { undo?: boolean }) => void;
  /** Another connection instead of the running one ("another train", a way round). Keeps the promise; send("aboard") right after it counts. */
  change: (trips: Trip[], sel: number, query: Query) => void;
  send: (command: RideCommand) => void;
  /** Look at the live data now. shown: of the trip on screen instead of the running one. */
  check: (options?: { shown?: boolean }) => Promise<void>;
  /** The phone goes into the pocket or comes out. Call it inside the tap. */
  setPocket: (on: boolean) => void;
}

let stops: (() => void)[] = [];                  // undoes everything a running trip listens to
function listen(): void {
  let stopBeat = () => {};
  const beat = () => { // the demo's clock runs faster: then four looks a second
    stopBeat();
    if (clockRate() > 1) { const timer = setInterval(tick, 250); stopBeat = () => clearInterval(timer); } else stopBeat = onTick(tick, { inBackground: true });
  };
  beat();
  const seen = () => { if (document.hidden) return save(); checkSoon(); tick(); };
  const online = () => { checkSoon(); backOnline(); void lookForLast(tick); };
  document.addEventListener("visibilitychange", seen);
  addEventListener("online", online);
  stops = [
    () => stopBeat(), onClockSet(beat), onLangChange(tick), device.onMovement(tick), device.watchLocation(),
    useMe.subscribe((s, was) => { if (s.fixAt !== was.fixAt) tick(); }),
    useView.subscribe((s, was) => { if (s.view === "live" && was.view !== "live") { sayAgain(); tick(); } }),
    () => document.removeEventListener("visibilitychange", seen), () => removeEventListener("online", online),
  ];
}
function stopListening(): void { for (const stop of stops) stop(); stops = []; }

type Carried = Partial<Pick<RideStore, "promise" | "norun" | "tryRun" | "reached" | "arrived" | "alt">>;
interface How { reloaded?: boolean; tracker?: TrackerSaved | null; alarms?: AlertsSaved | null; aboard?: boolean; replace?: boolean }
/** Start, or go on, with this trip. carried: what stays from before. */
function begin(run: Run, carried: Carried, { tracker: known, alarms, aboard = false, replace = false, reloaded = false }: How): void {
  stopListening();
  tracker.reset();
  if (known) tracker.restore(known);
  alerts.reset();
  if (alarms) alerts.restore(alarms);
  resetBefore();
  resetTick(() => end());
  if (reloaded && known?.everGps) gpsComes();
  rideStore.begin(run, carried);
  startWays(tick, carried.alt ?? null);
  useRideInfo.setState({ other: null });
  device.unlockSound();                          // sound needs a tap, and "Start trip" is one
  void device.startMotion();                     // iPhones ask for it here, which needs a tap too
  void device.stayAwake(true);
  show("live", { replace });
  const trip = liveTrip()!;
  if (aboard) { tracker.update(trip.legs, sample()); tracker.answer("aboard", now()); }
  startChecks(tick);
  void lookForLast(tick);
  void loadSplits(trip, tick);
  listen();
  tick();
  save();
}
/** The plan you start with: every "later than planned" is measured against it. */
function promiseOf(found: Trip, query: Query): Promised {
  const trip = tidyTrip(found, query.to.name), rides = trip.legs.filter(isRide);
  return {
    start: trip.start, planned: plannedEnd(trip), to: goalName(trip.legs.at(-1)!),
    rides: rides.map((l) => ({ mode: l.mode, line: l.line, from: l.from, to: l.to, dep: l.depPlanned || l.dep, arr: l.arrPlanned || l.arr })),
  };
}

function start({ aboard = false } = {}): void {
  const { trips, sel, query } = useSearch.getState(), trip = currentTrip();
  if (trip && query) begin({ trips, sel, query }, { promise: promiseOf(trip, query) }, { aboard });
}
/** The list behind the live screen is the one you're on. */
function onScreen({ trips, sel, query }: Run): void { search.setTrips(trips, { query }); search.select(sel); }

function resume(): boolean {
  const kept = savedRide();
  if (!kept) return false;
  try {
    const run: Run = { trips: [kept.trip, ...(kept.backup ? [kept.backup] : [])], sel: 0, query: kept.query };
    onScreen(run);
    begin(run, { promise: kept.promise ?? null, norun: !!kept.norun, reached: kept.reached ?? null, arrived: !!kept.arrived, alt: kept.alt ?? null }, { tracker: kept.tracker, alarms: kept.alarms, reloaded: true });
    return true;
  } catch { end(); return false; }               // broken data
}
function change(trips: Trip[], sel: number, query: Query): void {
  const { where, promise, norun, tryRun } = useRide.getState(), ride = inVehicle(where) ? liveTrip()?.legs[where!.li]?.tripId : "";
  const stay = !!ride && !!trips[sel]?.legs.some((l) => l.tripId === ride), known = tracker.serialize(), run = { trips, sel, query }; // still in the same train: keep what we know
  if (!trips[sel]) return;
  onScreen(run);
  begin(run, { promise, norun, tryRun }, { tracker: stay ? known : null, alarms: alerts.serialize(), replace: useView.getState().view === "live" });
}
function end({ undo = false } = {}): void {
  const { run, promise, norun, tryRun, reached, alt } = useRide.getState(), how: How = { tracker: tracker.serialize(), alarms: alerts.serialize() };
  stopListening();
  stopChecks();
  silence();
  void device.clearNotes(true);
  void device.stayAwake(false);
  device.stopMotion();
  setMeIcon(null);
  showGuess(null);
  forgetWay();
  rideStore.end();
  clearInfo();
  forgetRide();
  if (useView.getState().view === "live") show("home", { replace: true }); // it can end by itself while you look at something else
  if (undo && run) toast(t("live.ended"), "good", { label: t("undo"), run: () => { onScreen(run); begin(run, { promise, norun, tryRun, reached, alt: alt && "trips" in alt ? alt : null }, how); } });
}

/** The first other way found. Its lost change only just fails: have a look when you get there. */
function takeWay(trip: Trip): void {
  const { alt, where } = useRide.getState(), way = firstWay();
  if (!alt || !("trips" in alt) || !way) return;
  const bad = brokenRide(trip, where, moreTime()), chance = bad > 0 && way.keep ? hopeFor(trip, bad, way.keep - 1) : null;
  change(chance ? [{ ...way.trip, chance }, ...alt.trips.slice(1)] : alt.trips, 0, alt.query);
}
/** The bus that overtakes the one you missed. What you'd do otherwise stays the plan B. */
function takeAhead(query: Query): void {
  const way = wayAhead(), first = way?.legs[0], { alt } = useRide.getState();
  if (!way || !first) return;
  const others = alt && "trips" in alt ? alt.trips : [nextOne()?.trip];
  change([way, ...others.filter((x): x is Trip => !!x && tripKey(x) !== tripKey(way))], 0, { ...query, from: first.fromPos ? { name: first.from, place: placeAt(first.fromPos) } : query.from, time: first.dep, arriveBy: false });
}

function send(command: RideCommand): void {
  const { run, where } = useRide.getState(), trip = liveTrip();
  if (!run || !trip) return;
  buzz();
  answered();                                    // any answer means you're awake
  alerts.heard();
  switch (command) {
    case "aboard": case "missed": case "gone": tracker.answer(command, now()); forgetWay(); break;
    case "off": tracker.answer("off", now()); break;
    case "alt": void loadWays(); break;
    case "take": return takeWay(trip);
    case "ahead": return takeAhead(run.query);
    case "backup": { const next = nextOne(); if (next) change(run.trips, next.i, run.query); return; }
    case "there": alerts.there(); break;
    case "notthere":
      if (inVehicle(where)) tracker.answer("off", now()); // without a location: you're out, that's sure now
      if (trip.chance) rideStore.replaceTrip(trip, { ...trip, chance: { ...trip.chance, off: true } });
      save();
      break;
    case "run-no": mayRun(false, null); break;   // for this trip; "More time" on the first screen is for every trip
    case "run-try": { const ride = trip.legs[where?.li ?? -1]; mayRun(true, ride && isRide(ride) ? ride : null); break; }
    case "awake": break;
  }
  tick();
}
function setPocket(on: boolean): void {
  if (!liveTrip() || on === useRideInfo.getState().pocket) return;
  if (on) device.unlockSound(); else { answered(); alerts.heard(); } // you look at it again: that's an answer
  useRideInfo.setState({ pocket: on });
  tick();
}

export const rideEngine: RideEngine = { start, resume, end, change, send, check, setPocket };
