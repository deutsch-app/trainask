// "Where am I on my trip?" from GPS + the timetable. Pure maths (no page, no AI), so it can be tested.
//
//   heading  – the next train/bus hasn't left; you're on your way to it   -> pace coach (walk / jog / run)
//   atStop   – you're at its boarding point (or near enough – GPS in stations is rough)
//   onboard  – it has left and you're moving along its line              -> "next stop … get off at …"
//   missed   – it has left without you                                   -> offer a new connection from here
//   done     – every ride is over

import { metersBetween } from "./util.js";
import { isWalk } from "./transport.js";

const ms = (iso) => new Date(iso).getTime();

/** Shortest distance in metres from a point to a line through `path` ([lat, lon] points). */
export function metersToPath(point, path) {
  if (!path.length) return Infinity;
  if (path.length === 1) return metersBetween(point, path[0]);
  const k = Math.cos((point[0] * Math.PI) / 180), M = 111320; // flat map around the point – fine for a few km
  const xy = ([lat, lon]) => [(lon - point[1]) * k * M, (lat - point[0]) * M];
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = xy(path[i - 1]), [bx, by] = xy(path[i]);
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const f = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(ax + f * dx, ay + f * dy));
  }
  return best;
}

const pathLength = (path) => path.slice(1).reduce((sum, p, i) => sum + metersBetween(path[i], p), 0);

/**
 * @param {Array}  legs  the trip's legs
 * @param {{lat, lon}} pos  your GPS position
 * @param {number} now   ms
 * @param {object} gps   { accuracy: metres, speed: m/s or null }
 * @returns {{ state: string, li: number }}  li = the ride it's about (-1 when done)
 */
export function whereAmI(legs, pos, now, { accuracy = 30, speed = null } = {}) {
  const here = [pos.lat, pos.lon];
  const nearStop = Math.max(150, accuracy + 60);   // platforms are long and GPS indoors is rough
  const inVehicle = speed != null && speed > 7;    // faster than 25 km/h: not on foot

  for (let li = 0; li < legs.length; li++) {
    const leg = legs[li];
    if (isWalk(leg) || ms(leg.arr) <= now) continue; // walks, and rides that are already over

    const realPath = leg.path.length > 1;
    const path = realPath ? leg.path : [leg.fromPos, leg.toPos].filter(Boolean);
    const onLine = realPath ? Math.max(300, accuracy * 2) : 3000; // without the real line, only a rough check
    const toLine = metersToPath(here, path);
    const toStop = leg.fromPos ? metersBetween(here, leg.fromPos) : Infinity;

    if (now <= ms(leg.dep) + 60_000) {                                          // not left yet (or just leaving)
      if (inVehicle && toLine <= onLine && now >= ms(leg.dep) - 60_000) return { state: "onboard", li };
      return { state: toStop <= nearStop ? "atStop" : "heading", li };
    }

    // It has left. Are you with it?
    if (toLine <= onLine || (inVehicle && toLine <= onLine * 3)) {
      // standing still at the boarding point while the train should be far away by now = it left without you
      const shouldBe = ((now - ms(leg.dep)) / Math.max(1, ms(leg.arr) - ms(leg.dep))) * pathLength(path);
      if (!inVehicle && toStop <= nearStop && shouldBe > 1500) return { state: "missed", li };
      return { state: "onboard", li };
    }
    return { state: "missed", li };
  }
  return { state: "done", li: -1 };
}

/** While on board: the next stop (name + time), or null when the next stop is where you get off. */
export function nextStop(leg, now) {
  const s = leg.stops.find((x) => x.time && ms(x.time) > now);
  return s ? { name: s.name, time: s.time } : null;
}
