// The moments the app speaks up by itself: get ready, get off, platform changed, trouble while in the pocket, and the nudge while you run.

import type { Ride, Trip } from "../../../../shared/contracts.ts";
import { rideStore } from "../../app/stores/ride.ts";
import type { Where } from "../../core/where.ts";
import { buzz } from "../../ui/toast.ts";
import { device } from "../device/index.ts";
import { ring } from "./alarm.ts";
import type { AlertEvent, Alerts } from "./alerts.ts";
import { plain, sayMoved, sayReady } from "./spoken.ts";
import type { RunView } from "./view.ts";

/** Sound, voice, vibration and (in the background, if switched on) a notification. Returns what was said, or "". */
export function ringAll(alerts: Alerts, events: AlertEvent[], trip: Trip, where: Where): string {
  let text = "";
  for (const e of events) {
    const ride = trip.legs[e.li] as Ride;
    if (e.kind === "track") { text = sayMoved(ride, e); rideStore.patch({ spot: null }); } // "the right place" is somewhere else now
    else {
      text = e.kind === "ready" ? sayReady(trip.legs, e.li) : plain("say.alight", { stop: ride.to });
      if (where.ask || where.doubt) text = plain("al.if", { line: ride.line, text }); // not sure it's your train: ring all the same, someone asleep can't answer
    }
    if (e.kind !== "ready") void device.notify(e.kind, e.id, text);
    if (!ring(e.kind, text, e.kind === "track" ? `${e.id}>${e.to}` : e.id)) alerts.again(e);    // no sound yet: once more with the next look
  }
  return text;
}

let upset = "";                                  // the trouble you know about
/** In the pocket something new went wrong: that has a sound of its own, once per reason. What was wrong before stays quiet. */
export function pocketTrouble(why: string, pocket: boolean): void {
  if (!pocket || !why) upset = why;
  else if (why !== upset && ring("trouble", why, why)) upset = why;
}

let mood = "", nudged = 0;
/** You can feel it while you run: long-short-long = faster, one short = this will do. A nudge, not a nag. */
export function runNudge(run: RunView | null): void {
  const next = run ? `${run.key}|${run.i}|${run.verdict}` : "";
  if (next === mood) return;
  mood = next;
  if (run?.verdict === "ok") buzz(40);
  else if (run?.verdict && Date.now() - nudged > 20_000) { buzz([180, 70, 60, 70, 180]); nudged = Date.now(); }
}
export function resetMoments(): void { upset = mood = ""; }
