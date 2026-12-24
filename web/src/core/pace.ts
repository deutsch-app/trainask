// "Catch it": how fast must you go to make a change or reach a platform? Pure maths, no AI.
// moreTime: the "More time" button (settings store). Always handed in, so nobody forgets it.

import type { Leg } from "../../../shared/contracts.ts";
import { metersBetween } from "./geo.ts";
import { isWalk, previousRide } from "./transport.ts";

/** Speeds a normal adult manages, in metres per second. Name: t(`pace.${key}`). */
export const PACES = [
  { max: 1.3, key: "easy", icon: "walk", color: "#1f7a3d" },
  { max: 1.8, key: "fast", icon: "walk", color: "#6d8f1f" },
  { max: 2.8, key: "jog", icon: "run", color: "#b87800" },
  { max: 4.2, key: "run", icon: "run", color: "#c2500f" },
  { max: Infinity, key: "no", icon: "x", color: "#c3122f" },
] as const;
/** The change can't be made. */
export const IMPOSSIBLE = 4;
const SLOW = [0.9, 1.25];     // "More time": an easy and a brisk walk with luggage, a pram or sore feet. There is no jog and no run

const getOff = (moreTime: boolean) => (moreTime ? 75 : 45);          // seconds to get out of the train
const perFloor = (moreTime: boolean) => (moreTime ? 60 : 25);        // stairs or escalator; with "more time" the lift
/** Normal walking speed in m/s. */
export const walkSpeed = (moreTime: boolean): number => (moreTime ? 0.9 : 1.25);

/** i: index in PACES (0 easy … 4 impossible). */
export type Pace = (typeof PACES)[number] & { i: number; kmh: number | null; meters: number; seconds: number };
export type ChangePace = Pace & { floors: number; line: string };

/** The pace needed to cover `meters` in `seconds`. */
export function paceFor(meters: number, seconds: number, moreTime: boolean): Pace {
  if (seconds <= 0) return { i: IMPOSSIBLE, ...PACES[IMPOSSIBLE], kmh: null, meters, seconds };
  const speed = meters / seconds;
  const slow = SLOW.findIndex((max) => speed <= max);
  const i = moreTime ? (slow < 0 ? IMPOSSIBLE : slow) : PACES.findIndex((p) => speed <= p.max);
  return { i, ...PACES[i]!, kmh: Math.round(speed * 36) / 10, meters, seconds };
}

/** The pace needed for the change before ride `li`: walking distance, stairs, and the time between arriving and leaving. null: no change. */
export function changePace(legs: Leg[], li: number, moreTime: boolean): ChangePace | null {
  const ride = legs[li];
  if (!ride || isWalk(ride)) return null;
  const prev = previousRide(legs, li);
  if (prev < 0) return null;
  const before = legs[prev]!;

  let meters = 0, walkMinutes = 0;
  for (const walk of legs.slice(prev + 1, li)) { meters += walk.meters || 0; walkMinutes += walk.minutes; }
  if (!meters) meters = walkMinutes ? walkMinutes * 60 * 1.25 : 60; // no distance given: estimate

  const floors = Math.abs((ride.fromLevel ?? 0) - (before.toLevel ?? 0));
  const seconds = (Date.parse(ride.dep) - Date.parse(before.arr)) / 1000 - getOff(moreTime) - floors * perFloor(moreTime);
  return { ...paceFor(meters, seconds, moreTime), floors, line: ride.line };
}
/** A change of this trip can't be made any more. */
export const hasLostChange = (legs: Leg[], moreTime: boolean): boolean => legs.some((_, li) => changePace(legs, li, moreTime)?.i === IMPOSSIBLE);

// ---- your speed from GPS ----
/** walking: smoothed walking speed; moving: any speed, shows when you're on a train. m/s */
export interface Speeds { walking: number | null; moving: number | null; last: { lat: number; lon: number; t: number } | null }
export const NO_SPEED: Speeds = { walking: null, moving: null, last: null };

/** Feed a new GPS fix in. phoneSpeed: what the phone itself reports. */
export function trackSpeed(was: Speeds, fix: { lat: number; lon: number; t: number }, phoneSpeed: number | null): Speeds {
  let v = phoneSpeed;
  const { last } = was, smooth = (old: number | null, x: number) => (old == null ? x : old * 0.6 + x * 0.4); // GPS jumps
  if ((v == null || v < 0) && last && fix.t - last.t > 1500) v = metersBetween([last.lat, last.lon], [fix.lat, fix.lon]) / ((fix.t - last.t) / 1000);
  return {
    walking: v != null && v >= 0 && v < 12 ? smooth(was.walking, v) : was.walking,
    moving: v != null && v >= 0 && v < 90 ? smooth(was.moving, v) : was.moving,
    last: { lat: fix.lat, lon: fix.lon, t: fix.t },
  };
}
