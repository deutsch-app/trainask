// When to say something without being asked: "Get ready", "Get off", "Your platform changed". Each one exactly once per ride.
// Pure logic without sound or page (alarm.ts makes the noise), so it can be tested.

import type { Leg, Ride } from "../../../../shared/contracts.ts";
import { isRide, isRoad, kindOf, rideAfter, trackText } from "../../core/transport.ts";
import type { AlertsSaved, Where } from "../../core/where.ts";

const SEC = 1000;
const idOf = (leg: Leg) => (leg.tripId ? `${leg.tripId}@${leg.depPlanned}` : `${leg.line}@${leg.depPlanned || leg.dep}`);
/** Get ready and get off belong to the stop, too: with another connection you may stay in the same train for longer. */
const exitOf = (leg: Leg) => `${idOf(leg)}>${leg.toStopId || leg.to}`;

export interface Look { legs: Leg[]; where: Where; now: number; /** GPS is recent */ fresh?: boolean; /** it will be back any moment: not yet the early times of a tunnel */ soon?: boolean; metersLeft?: number | null; /** m/s */ speed?: number | null }
/** id: of the ride. track: from = what you were told last. */
export type AlertEvent = { id: string; li: number } & ({ kind: "ready" | "off" } | { kind: "track"; from: string; to: string });
export interface Told { stage: "" | "ready" | "off"; moved: { li: number; from: string; to: string } | null; events: AlertEvent[] }
/** at: where you stood when it first moved. from: what you were told last */
interface Moved { id: string; at: string; from: string; to: string }
interface Memory { tracks: Record<string, string>; fired: Record<string, 1>; moved: Moved | null; /** "get off" came without GPS */ blind: Record<string, 1> }

/** Seconds before arrival at which "Get ready" and "Get off" come. Without GPS both come earlier. */
export function leadTimes(leg: Leg, fresh: boolean): { ready: number; off: number } {
  const city = isRoad(leg) || kindOf(leg.mode) === "U-Bahn", whole = (Date.parse(leg.arr) - Date.parse(leg.dep)) / SEC;
  const ready = (city ? 120 : 300) + (fresh ? 0 : city ? 60 : 120), off = (city ? 40 : 75) + (fresh ? 0 : 45);
  return { ready: Math.min(ready, whole * 0.5), off: Math.min(off, whole * 0.3) }; // one-stop rides: not the moment you get on
}

export interface Alerts {
  update: (look: Look) => Told;
  /** An event that could not be heard (no sound yet): it comes again with the next look, until heard() or an answer. */
  again: (e: AlertEvent) => void;
  /** You tapped something, so you're awake and have seen it. */
  heard: () => void;
  /** "I'm there": you stand at the new platform. */
  there: () => void;
  reset: () => void;
  serialize: () => AlertsSaved;
  restore: (saved: AlertsSaved | null | undefined) => void;
}

export function createAlerts(): Alerts {
  const empty = (): Memory => ({ tracks: {}, fired: {}, moved: null, blind: {} });
  let mem = empty(), unheard: AlertEvent[] = [];
  let late: string | null = null; // the ride whose "get off" came too early (the train waits outside)

  /** The platform of the ride you're about to take. */
  function platform({ legs, where }: Look, riding: boolean, mine: Leg | undefined, events: AlertEvent[]): void {
    const next = riding ? rideAfter(legs, where.li) : where.li, leg = legs[next];
    if (!leg || !isRide(leg) || where.state === "done") return;
    const id = idOf(leg), track = trackText(leg.track), was = mem.tracks[id];
    if (!track) return;
    if (mem.moved?.id === id && mem.moved.at === track) mem.moved = null; // back to where you still stand: nothing to do
    else if (was && was !== track && (!riding || (mine && mem.fired[`ready|${exitOf(mine)}`]))) { // on the way there it's just the platform; once you were told, it's news
      mem.moved = { id, at: mem.moved?.id === id ? mem.moved.at : was, from: was, to: track };
      events.push({ kind: "track", id, li: next, from: was, to: track });
    }
    mem.tracks[id] = track;
  }

  /** Your stop: how close is it? */
  function exit({ where, now, fresh = true, soon = false, metersLeft = null, speed = null }: Look, leg: Ride, events: AlertEvent[]): Told["stage"] {
    const id = exitOf(leg), lead = leadTimes(leg, fresh || soon), { fired, blind } = mem, li = where.li;
    for (const kind of ["ready", "off"]) { // a trip saved by the old app: it didn't write down which stop
      const old = `${kind}|${idOf(leg)}`;
      if (fired[old]) { delete fired[old]; fired[`${kind}|${id}`] = 1; }
    }
    const last = where.stopsLeft === 1 && where.clear !== false; // not while it rolls into the stop before yours
    const sched = (Date.parse(leg.arr) - now) / SEC;
    const eta = last && fresh && metersLeft != null && speed != null && speed > 5 ? metersLeft / speed : sched; // no more stops: distance and speed know best
    // it rang on the timetable's word, and now GPS shows that the stop is still ahead: it may ring once more
    if (blind[id] && fresh && where.state !== "alight" && eta > lead.off + 30) { delete fired[`off|${id}`]; delete blind[id]; }
    let stage: Told["stage"] = "";
    if (where.state === "alight" || (last && eta <= lead.off)) stage = "off";
    else if (fired[`off|${id}`] && late !== id && eta <= 180) stage = "off";
    else if (Math.min(sched, eta) <= lead.ready || fired[`ready|${id}`]) stage = "ready";
    if (fired[`off|${id}`] && stage === "ready") late = id;
    if (stage === "off" && !fired[`off|${id}`]) {
      if (!fresh) blind[id] = 1;
      fired[`ready|${id}`] = fired[`off|${id}`] = 1;
      events.push({ kind: "off", id, li });
    } else if (stage === "ready" && !fired[`ready|${id}`]) { fired[`ready|${id}`] = 1; events.push({ kind: "ready", id, li }); }
    return stage;
  }

  return {
    update(look) {
      unheard = [];                              // what still can't be heard comes again right now
      const { legs, where } = look, events: AlertEvent[] = [], riding = where.state === "onboard" || where.state === "alight", mine = legs[where.li];
      platform(look, riding, mine, events);
      const { moved } = mem, rideOf = (id: string) => legs.findIndex((l) => isRide(l) && idOf(l) === id);
      if (moved && (where.state === "done" || (riding && mine && idOf(mine) === moved.id) || rideOf(moved.id) < 0)) mem.moved = null; // you're on it
      const stage = riding && mine && isRide(mine) && !where.far && !(where.offRoute && where.stopsLeft === 0) ? exit(look, mine, events) : "";
      return { stage, events, moved: mem.moved ? { li: rideOf(mem.moved.id), from: mem.moved.from, to: mem.moved.to } : null };
    },
    again(e) {
      unheard.push(e);
      if (e.kind === "track") mem.tracks[e.id] = e.from; else delete mem.fired[`${e.kind}|${e.id}`];
    },
    heard() {
      for (const e of unheard) if (e.kind === "track") mem.tracks[e.id] = e.to; else mem.fired[`${e.kind}|${e.id}`] = 1;
      unheard = [];
    },
    there() { mem.moved = null; },
    reset() { mem = empty(); unheard = []; late = null; },
    serialize: () => ({ ...mem }),
    restore(saved) { mem = { ...empty(), ...(saved as Partial<Memory> | null | undefined ?? {}) }; unheard = []; late = null; },
  };
}
