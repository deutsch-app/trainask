// "Where am I on my trip?" from GPS, the motion sensor and the timetable. Pure maths (no page, no AI), so it can be tested.
//
//   heading   – on your way to the next ride
//   atStop    – in the station zone, the ride hasn't left yet
//   boarding  – it should be leaving / have left and you're near it, but nothing proves you're on it
//   onboard   – you're riding (stays through tunnels, stops, red signals and delays)
//   alight    – your stop is next / now
//   missed    – it left without you: you said so, or you were clearly away from the stop, on foot, for a while.
//               In the station zone it's never decided for you (you may sit in a train that hasn't left): it asks.
//               With offRoute: you were on it, but got off before your stop.
//   done      – every ride is over
//
// While riding it also says: `lag`, how many minutes later than its live times the vehicle really is (GPS, null = not sure),
// `clear`, has it left the last stop before yours (null = GPS can't tell): before that nobody is told to get off,
// and `doubt`, { why: "skipped" | "early", stop }: it drove past a planned stop or runs early, so it may be another train.

import type { Leg, Pos, Ride } from "../../../../../shared/contracts.ts";
import type { RideState, Sample, TrackerSaved, Where } from "../../../core/where.ts";
import { isRide, rideAfter } from "../../../core/transport.ts";
import { countHits, steadyRide } from "./evidence.ts";
import { createTrail } from "./gps.ts";
import { alongAt, apart, isRoadMode, MIN, ms, project, SEC, shapeOf, timeAt, zoneOf } from "./line.ts";
import { lookAtRide, lookAtYou, say, type Place, type You } from "./look.ts";
import { freshRide, keyOf, readMemory, type Ended, type RideMemory } from "./memory.ts";
import { whileRiding } from "./riding.ts";

/** aboard: I'm on it | missed: I'm not | gone: it left without me | off: I got off */
export type Answer = "aboard" | "missed" | "gone" | "off";
export interface Tracker {
  update: (legs: Leg[], sample: Sample) => Where;
  answer: (what: Answer, now?: number) => void;
  reset: () => void;
  /** Plain data to keep, and back. */
  serialize: () => TrackerSaved;
  restore: (saved: TrackerSaved | null | undefined) => void;
}
const rideAt = (legs: Leg[], i: number): Ride => legs[i] as Ride; // the memory only ever points at rides

/** First look (app just opened): which ride is it about? null: everything is over. */
function pickRide(legs: Leg[], now: number, here: Pos | null, acc: number): number | null {
  for (const [i, leg] of legs.entries()) {
    if (!isRide(leg)) continue;
    if (ms(leg.arr) > now) return i;
    if (here && now - ms(leg.arr) < 40 * MIN) { // over by the timetable, but you're still out on its line (late train)
      const sh = shapeOf(leg), pr = project(sh, here), zone = zoneOf(leg.mode);
      if (pr.off <= 80 + acc + pr.slack && pr.along > zone && sh.total - pr.along > zone + acc) return i;
    }
  }
  return null;
}

/** Near the boarding point, on the platform beside it, or standing still somewhere in the zone (people wait at the far end, too)? */
function reachStop(m: RideMemory, you: You, at: Place): boolean {
  const { here, acc, now, speed, inVehicle, isNew, last } = you, platform = at.zone >= 200 ? 100 : 40;
  const atPoint = at.toStop <= 40 + Math.min(60, acc) || (at.toStop <= platform + acc && at.alongTrack <= 25 + acc * 0.5);
  const calm = !you.steps && !((speed ?? 0) > 0.6) && !inVehicle;
  m.quietSince = calm ? m.quietSince || now : 0;
  const quiet = calm && now - m.quietSince >= 20 * SEC;
  if (isNew && here && last) {
    if (!at.inZone) m.there = null;
    else if (atPoint || (calm && (m.fixes === 0 || quiet))) m.there ||= here;
    else if (m.there && you.onFoot && m.foot && last.t - m.foot.t >= 15 * SEC && apart(m.there, here) > 25 + acc * 0.5
      && at.leg.fromPos && apart(m.there, at.leg.fromPos) > platform + acc) m.there = null; // that was only a pause on the way
  }
  return !!m.there || (!here && m.wasNear && quiet); // phones that lie still send no new GPS
}

/** What a new fix proves about this ride. */
function learn(m: RideMemory, { s, here, last, now, speed, steps, inVehicle, acc, isNew }: You, { pr, onLine, plausible, inZone, dep }: Place): void {
  if (isNew && here && pr && last) {
    m.fixes++;
    if (now < dep + 3 * MIN) m.wasNear = inZone || (m.wasNear && now >= dep);
    countHits(m, pr, last.t, onLine && inVehicle && plausible); // riding along its line, forwards, at a time that fits
    if (!onLine) m.hits = 0;
    if (onLine) { m.along = pr.along; m.alongT = last.t; }
    m.steady = onLine && plausible ? [...m.steady.filter((x) => last.t - x.t <= 2 * MIN && x.t !== last.t), { t: last.t, along: pr.along, steps }] : [];

    // the walk you're on (a red light or a bad fix doesn't end it); creeping into the station is no walk
    if (speed != null && speed >= 0.5 && speed <= (s.activity === "walk" ? 2.6 : 4.8) && s.activity !== "vehicle") {
      m.foot ||= { t: last.t, p: here, along: pr.along, n: 0, steps: 0, gap: 0 };
      m.foot.n++; m.foot.gap = 0;
      if (steps) m.foot.steps++;
    } else if (m.foot && (++m.foot.gap > 2 || (speed ?? 0) > 4.8)) m.foot = null;

    if (inVehicle || (speed ?? 0) > 2.6) m.stay = null;
    else if (!m.stay || apart(m.stay.p, here) > 80 + acc) m.stay = { p: here, t: last.t };
  }
  m.stepSince = steps && !inVehicle ? m.stepSince || now : 0;
}

/** Are you on it? Writes `aboard`. everGps: a location was known at some time. */
function decideAboard(m: RideMemory, you: You, at: Place, ridden: number, everGps: boolean): void {
  const { s, now, here, acc, isNew, inVehicle, steps } = you, { dep, pr, lag, zone } = at;
  if ((!m.aboard || m.aboard === "guess" || m.aboard === "likely") && ((m.hits >= 2 && ridden > 100) || (isNew && steadyRide(m, s.activity, acc)))) m.aboard = "sure";
  if (!m.aboard || m.aboard === "guess") { // app opened during the ride: where you are fits where the vehicle should be
    const fits = !!pr && at.onLine && !you.onFoot && now > dep + MIN && pr.along > zone + acc && lag > -3 * MIN && lag < 12 * MIN;
    m.aboard = fits && !m.wasNear ? "guess" : null;
  }
  if (!m.aboard && !here && now > dep + MIN) { // no GPS (tunnel, underground, location off)
    const quiet = !steps && s.activity !== "still";
    if (m.wasNear && quiet && (s.activity === "vehicle" || now > dep + 3 * MIN)) m.aboard = "likely";
    if (!everGps && quiet && now > dep + 2 * MIN) m.aboard = "likely"; // location is off: follow the timetable
  }
  if (m.aboard === "likely" && here && m.fixes > 1 && at.inZone && !inVehicle && now > dep + 2 * MIN) m.aboard = null; // GPS is back: still at the stop
}

/** Not on it (yet), and its time hasn't come or has just passed. */
function whileWaiting(m: RideMemory, you: You, at: Place, there: boolean, everGps: boolean): Where {
  const { s, now, here, acc, last, inVehicle, onFoot, steps, speed, isNew } = you, { leg, li, dep, pr, onLine, inZone, zone } = at;
  if (now < dep) return say(you, there ? "atStop" : "heading", li, { sure: !!here });
  // It should have left. Is there lasting proof that it's gone and you aren't on it?
  const gone = at.vehicleAway > Math.min(1500, at.sh.total * 0.6) && now > dep + MIN + (leg.realTime ? 0 : 2 * MIN); // without live data it may well be late
  const footOrStill = (!inVehicle && speed != null) || steps || s.activity === "still";
  if (isNew && pr && last) {
    const riding = onLine && !onFoot && (m.wasNear || (pr.along > zone + acc && at.lag < 12 * MIN));
    if (!inZone && gone && acc <= 100 && footOrStill && !riding) { m.missSince ||= last.t; m.missFixes++; }
    else { m.missSince = 0; m.missFixes = 0; }
  }
  if (here && !inZone && m.missFixes >= 4 && now - m.missSince >= 90 * SEC) { m.missed = "seen"; return say(you, "missed", li, { sure: true }); }
  const near = inZone || (!here && (m.wasNear || !everGps)) || (!!pr && onLine && pr.along <= zone * 3 && !onFoot);
  return say(you, near ? "boarding" : "heading", li, { ask: now > dep + 45 * SEC && !m.waits ? "aboard" : null, waits: m.waits, offRoute: inVehicle && !onLine });
}

export function createTracker(): Tracker {
  const trail = createTrail();
  let m: RideMemory | null = null;     // memory of the current ride
  let prev: Ended | null = null;
  let everGps = false, finished = false;
  let shown: RideState | null = null;  // the state last reported
  const reset = () => { m = prev = shown = null; everGps = finished = false; trail.clear(); };

  /** A ride was ended, but you're still rolling towards its exit: take it back. */
  function takeBack(legs: Leg[], { here, last, now, acc, speed, isNew }: You): void {
    if (!prev || !isNew || !here || !last || now - prev.at >= 40 * MIN || m?.aboard) return;
    const { user, m: r } = prev, i = legs.findIndex((l) => isRide(l) && keyOf(l) === r.key);
    if (i < 0) return;
    const leg = rideAt(legs, i), sh = shapeOf(leg), p = project(sh, here, r.along ?? sh.total);
    const on = p.off <= (isRoadMode(leg.mode) ? 40 : 60) + acc + p.slack && p.along < sh.total - 5;
    countHits(r, p, last.t, on && (speed ?? 0) > 4 && now - timeAt(sh, p.along) > -4 * MIN);
    if (!on && !(r.hits >= 2 && apart(here, sh.line.at(-1) ?? here) < 250)) r.hits = 0;
    if (on) r.along = p.along;
    if (r.hits >= (user ? 5 : 2) && p.along - r.hitAlong >= (user ? 500 : 80)) {
      m = { ...freshRide(i, r.key), aboard: "sure", wasNear: true, along: p.along, alongT: last.t, fixes: r.fixes };
      prev = null;
      finished = false;
    }
  }
  /** Already riding the *next* one (you changed without the app noticing)? */
  function skipAhead(legs: Leg[], { here, isNew, inVehicle, now, acc }: You): void {
    const ni = m ? rideAfter(legs, m.li) : -1;
    if (!m || ni < 0 || !here || !isNew || !inVehicle || now <= ms(legs[ni]!.dep) - 30 * SEC) return;
    const cur = shapeOf(rideAt(legs, m.li)), nx = shapeOf(rideAt(legs, ni)), a = project(cur, here), b = project(nx, here, alongAt(nx, now));
    if (b.off <= 80 + acc + b.slack && b.along > 100 && b.along < nx.total - 50 && (a.off > 300 + acc || cur.total - a.along < 50)) m = { ...freshRide(ni, keyOf(legs[ni])), wasNear: true };
  }
  /** Later news about "missed": it's only late, or you ride along its line after all. True: still missed. */
  function stillMissed(m: RideMemory, { now, here, last }: You, { leg, dep, inZone, lag }: Place, ridden: number): boolean {
    if (now < dep && !m.left) { m.missed = null; m.waits = false; } // the new time hasn't come yet
    if (m.waits && (leg.realTime || now > dep + 15 * MIN || (here && !inZone))) { m.waits = false; m.missed = "user"; }
    if (!m.missed) return false;
    const need = m.missed === "user" ? { hits: 5, time: 60 * SEC, lag: (leg.realTime ? 6 : 20) * MIN } : { hits: 3, time: 10 * SEC, lag: 20 * MIN };
    if (!last || m.hits < need.hits || last.t - m.hitSince < need.time || ridden <= 200 || lag >= need.lag) return true;
    m.missed = null; m.left = false; m.aboard = "sure";
    return false;
  }

  /** accepted: this look brought a new fix. */
  function look(legs: Leg[], s: Sample, accepted: boolean): Where {
    const you = lookAtYou(legs, s, trail, accepted, m), { now, here } = you;
    const done = () => { finished = true; return say(you, "done", -1, { sure: true, progress: 1 }); };
    takeBack(legs, you);
    if (finished) return done();

    if (m && keyOf(legs[m.li]) !== m.key) { // the plan may have been refreshed: find our ride again
      const key = m.key, i = legs.findIndex((l) => isRide(l) && keyOf(l) === key);
      if (i < 0) m = prev = null; else m.li = i;
    }
    if (!m) {
      const li = pickRide(legs, now, here, you.acc);
      if (li == null) return done();
      m = freshRide(li, keyOf(legs[li]));
    }
    skipAhead(legs, you);

    const mine = m, ride = rideAt(legs, mine.li), drawn = shapeOf(ride).line.length > 1;
    if (!drawn) Object.assign(you, { here: null, isNew: false }); // nobody knows where it runs: as without GPS, by the timetable
    const at = lookAtRide(you, ride, mine), there = reachStop(mine, you, at);
    learn(mine, you, at);
    const ridden = mine.hits >= 2 && at.pr ? at.pr.along - mine.hitAlong : 0;
    if (stillMissed(mine, you, at, ridden)) return say(you, "missed", mine.li, { sure: true, offRoute: mine.left });
    decideAboard(mine, you, at, ridden, everGps && drawn);
    if (!mine.aboard) return whileWaiting(mine, you, at, there, everGps && drawn);

    const where = whileRiding(legs, mine, you, at);
    if (where !== "over") return where;
    prev = { m: { ...mine, hits: 0 }, at: now };
    const n = rideAfter(legs, mine.li);
    if (n < 0) return done();
    m = freshRide(n, keyOf(legs[n]));
    return look(legs, s, false);
  }

  return {
    update(legs, s) {
      if (m?.over) {
        const n = rideAfter(legs, m.li);
        prev = { m: { ...m, over: null, hits: 0 }, at: s.now, user: true };
        if (n < 0) { finished = true; m = null; } else m = freshRide(n, keyOf(legs[n]));
      }
      const accepted = trail.accept(s);
      if (accepted) everGps = true;
      const where = look(legs, s, accepted);
      shown = where.state;
      return where;
    },
    /** "I'm not on it" at your own exit means you got off there; at the stop it may still come, without live data nobody knows. */
    answer(what, now) {
      if (!m) return;
      if (what === "missed" && m.aboard && (shown === "alight" || m.reachedExit)) what = "off";
      if (what === "missed" && !m.aboard && m.wasNear && shown === "boarding") { m.waits = true; m.hits = 0; return; }
      if (what === "gone") what = "missed";
      if (what === "aboard") {
        Object.assign(m, { waits: false, aboard: "user", doubt: null, missed: null, left: false, offFixes: 0, offSince: 0, pastExit: false, pastSince: 0, foot: null, awaySince: 0 } satisfies Partial<RideMemory>);
        if (m.stay) m.stay.t = now ?? m.stay.t;
      }
      if (what === "missed") Object.assign(m, { waits: false, left: !!m.aboard, missed: "user", aboard: null, hits: 0 } satisfies Partial<RideMemory>);
      if (what === "off") m.over = now ?? true;
    },
    reset,
    serialize: () => ({ m, prev, everGps, finished }),
    restore(saved) { reset(); ({ m, prev, everGps, finished } = readMemory(saved)); },
  };
}
