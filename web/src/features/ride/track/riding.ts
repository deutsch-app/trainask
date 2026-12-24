// You're in the vehicle (or probably are): how far, which stop is next, and has the ride ended?
// A ride only ends when *you* moved away on foot (GPS and not just steps: people walk to the door of a train that waits
// outside the station), or when nothing else is possible any more.

import type { Leg } from "../../../../../shared/contracts.ts";
import type { Where } from "../../../core/where.ts";
import { rideAfter } from "../../../core/transport.ts";
import { hasLeft, walkedOff } from "./evidence.ts";
import { measure } from "./lateness.ts";
import { alongAt, directionAt, isRoadMode, MIN, movement, ms, SEC, timeAt } from "./line.ts";
import { say, type Place, type You } from "./look.ts";
import type { RideMemory } from "./memory.ts";

/** "over": the ride has ended, the next one is up. */
export function whileRiding(legs: Leg[], m: RideMemory, you: You, at: Place): Where | "over" {
  const { s, now, here, acc, speed, isNew, inVehicle, steps, onFoot, last, trail } = you, { leg, li, sh, zone, arr, pr, corridor, onLine, toExit } = at;
  const seen = here && pr && last ? { here, pr, last } : null;                       // GPS knows where you are
  const slowly = speed != null && speed < 1;
  measure(m, sh, leg, now, isNew && seen && onLine && acc <= 100 && !onFoot && seen.pr.along < sh.total - 5 ? { t: seen.last.t, along: seen.pr.along, v: s.speed != null && s.speed >= 0 ? s.speed : null, acc } : null);

  // how far along: GPS, else carry on from the last known spot at timetable speed
  const since = m.along == null ? 0 : Math.max(0, m.alongT - timeAt(sh, m.along));   // it was this late there
  const along = seen && onLine ? seen.pr.along : m.along != null ? Math.max(m.along, alongAt(sh, now - since)) : at.expected;
  const left = Math.max(0, sh.total - along), road = isRoadMode(leg.mode);
  const ahead = sh.marks.filter((x) => x.i != null && x.along > along + (road ? 25 : 60)), nextStop = ahead[0]?.i == null ? undefined : leg.stops[ahead[0].i];
  const stopsLeft = ahead.length + 1;
  const nearExit = (toExit <= zone + acc || (onLine && left <= zone)) && (!onLine || along > sh.total * 0.5);
  const atExit = toExit <= Math.min(zone, 200) + acc;                                // surely at the platform, not waiting outside the station
  if (isNew && nearExit) { m.reachedExit = true; if (speed != null && speed < 0.8) m.halted = true; }
  if (isNew && nearExit && steps && !inVehicle) m.exitSteps++;

  const gone = (): Where => { m.aboard = null; m.missed = "seen"; m.left = true; m.hits = 0; return say(you, "missed", li, { sure: true, offRoute: true }); };

  // ---- walked away? ----
  if (seen && !inVehicle && m.foot) {
    const { foot } = m, time = seen.last.t - foot.t;
    let way = walkedOff(foot, seen.last, acc, directionAt(sh, along), s.speed != null, s.activity, seen.pr);
    // you walk to the door while the train creeps in: steps, and forwards along the line, but it hasn't stood at the platform yet
    if (way && onLine && nearExit && !m.halted && foot.along != null && seen.pr.along - foot.along > way.dist * 0.6 && time < 60 * SEC) way = null;
    if (way) {
      if (nearExit) return "over";
      if (!onLine && toExit < 2500 && now > arr) return "over";
      // between stops it takes more: a train waits, GPS drifts
      if (seen.pr.off > 40 + acc && way.dist > 40 + acc * 1.5 && time >= 25 * SEC && !m.pastExit) return gone();
    }
  }
  // away from the line and not riding, after the arrival (you put the phone away and got off)
  if (onLine || inVehicle) m.awaySince = 0; else if (isNew && last) m.awaySince ||= last.t;
  if (m.awaySince && last && now > arr + 2 * MIN && last.t - m.awaySince >= (steps ? 20 : 60) * SEC && (m.reachedExit || toExit < 2500 || now > arr + 30 * MIN)) return "over";
  // standing at the exit's platform, long enough for any train to have opened its doors
  const waited = m.stay ? now - m.stay.t : 0, ni = rideAfter(legs, li), next = legs[ni];
  if (atExit && !inVehicle && slowly && waited > 90 * SEC && now > arr + 3 * MIN) return "over";
  if (next && atExit && !inVehicle && waited > 40 * SEC && now > arr + 45 * SEC && now > ms(next.dep) - 2 * MIN) return "over";
  // no GPS: the timetable has to do
  if (!here && now > arr + (m.stepSince > arr - MIN && now - m.stepSince >= 20 * SEC ? 30 * SEC : last ? 10 * MIN : 4 * MIN)) return "over";

  // ---- carried past your stop, or driving off in something else? ----
  const end = sh.line.at(-1), beyond = here && end ? movement(end, here, directionAt(sh, sh.total)) : null;
  if (beyond && inVehicle && toExit > zone + acc + 300 && !(onLine && left > zone + 300)) {
    const straightOn = beyond.fwd > beyond.dist * 0.6 || onLine;                     // within ~53° of the line's direction
    if (m.reachedExit || (now > arr && straightOn && m.aboard !== "guess")) {
      if (!straightOn && (m.exitSteps >= 1 || (m.pastSince && now - m.pastSince > 2 * MIN))) return "over";
      m.pastSince ||= now;
      m.pastExit = straightOn;
    }
  }
  if (m.pastSince) return say(you, "onboard", li, m.pastExit ? { sure: true, progress: 1, offRoute: true } : { progress: 1, offRoute: true, ask: "aboard" });

  // ---- off its line for a while: a detour, the wrong vehicle, or you got off early ----
  if (isNew && pr && last) {
    if (pr.off > corridor + 250) { m.offSince ||= last.t; m.offFixes++; } else { m.offSince = 0; m.offFixes = 0; }
  }
  const off = m.offFixes >= 3 && now - m.offSince >= 45 * SEC;
  if (off && ((!inVehicle && now - m.offSince >= 90 * SEC) || now - m.offSince >= 10 * MIN)) return gone();

  // the phone slept through your stop and GPS now shows you kilometres beyond the end of the ride: never "get off now" by the timetable
  const far = !!seen && !onLine && now > arr + MIN && toExit > Math.max(2500, zone + 1000) + acc;
  if (far && seen && (sh.total - seen.pr.along < zone + 300 || (beyond && beyond.fwd > beyond.dist * 0.6))) return say(you, "onboard", li, { progress: 1, offRoute: true });

  // ---- staying put while the vehicle should be far away: you got off early, or it's stuck. Ask first, decide later ----
  let stuck = false;
  if (seen && !inVehicle && !nearExit && at.vehicleAway > Math.min(1500, sh.total * 0.3)) {
    const beside = sh.real && seen.pr.off > 40 + acc + seen.pr.slack;                // too far from the track to be in it
    if (waited > (beside ? 6 : 25) * MIN) return gone();
    stuck = waited > (beside ? 2 : 12) * MIN;
  }
  if (nearExit && !atExit && !inVehicle && now > arr + 4 * MIN && waited > 3 * MIN) stuck = true; // outside the station, or at the far end of the platform
  if (m.stay && stuck) m.stuckAt = m.stay.t;                                         // keep asking until you move or answer
  else if (m.stay && m.stuckAt === m.stay.t && !inVehicle) stuck = true;

  // ---- your stop is next, and close? ----
  const clear = hasLeft(m, sh, leg, along, !!here && onLine, s.speed, now, trail);
  const soon = here && onLine ? left <= Math.min(road ? 350 : 1500, sh.total * 0.4) || (nearExit && along > sh.total * 0.5) : now >= arr - MIN && (m.along == null || now - since >= arr - MIN);
  return say(you, stopsLeft === 1 && soon && !far && clear !== false ? "alight" : "onboard", li, {
    clear, far, sure: !off && !stuck && !m.doubt && (m.aboard === "sure" || m.aboard === "user"), offRoute: off || far, ask: off || stuck || m.doubt || m.aboard === "likely" ? "aboard" : null,
    lag: m.lag, doubt: m.doubt, stopsLeft, progress: sh.total ? Math.min(1, Math.max(0, along / sh.total)) : 0,
    next: nextStop ? { name: nextStop.name, time: m.lag ? new Date(ms(nextStop.time) + m.lag * MIN).toISOString() : nextStop.time } : null,
  });
}
