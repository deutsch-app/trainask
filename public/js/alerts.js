// When to say something without being asked: "Get ready", "Get off", "Your platform changed". Each one exactly once per ride.
// Pure logic without sound or page (alarm.js makes the noise, board.js shows it), so it can be tested.

import { isWalk, trackText } from "./transport.js";

const SEC = 1000;
const ROAD = ["BUS", "COACH", "TRAM", "SUBWAY"];
const idOf = (leg) => `${leg.tripId || leg.line}@${leg.depPlanned || leg.dep}`;
const rideAfter = (legs, li) => legs.findIndex((l, i) => i > li && !isWalk(l));

/** Seconds before arrival at which "Get ready" and "Get off" come. Without GPS both come earlier. */
export function leadTimes(leg, fresh) {
  const city = ROAD.includes(leg.mode), whole = (Date.parse(leg.arr) - Date.parse(leg.dep)) / SEC;
  const ready = (city ? 120 : 300) + (fresh ? 0 : city ? 60 : 120), off = (city ? 40 : 75) + (fresh ? 0 : 45);
  return { ready: Math.min(ready, whole * 0.5), off: Math.min(off, whole * 0.3) }; // one-stop rides: not the moment you get on
}

export function createAlerts() {
  let tracks = {}, fired = {}, moved = null, late = null, blind = {}, unheard = []; // blind: "get off" came without GPS; late: the ride whose "get off" came too early (the train waits outside)

  const once = (events, kind, id, data) => { if (!fired[`${kind}|${id}`]) { fired[`${kind}|${id}`] = 1; events.push({ kind, id, ...data }); } };

  return {
    /**
     * @param {object} s  legs (with the best known times), where (tracker.js), now (ms), fresh (GPS is recent), metersLeft + speed (m/s) or null
     * @returns {{ stage: ""|"ready"|"off", moved: null|{ li, from, to }, events: object[] }}
     */
    update({ legs, where, now, fresh = true, metersLeft = null, speed = null }) {
      const events = [], riding = ["onboard", "alight"].includes(where.state), li = where.li;

      // ---- the platform of the ride you're about to take ----
      const next = riding ? rideAfter(legs, li) : li;
      if (next >= 0 && legs[next] && where.state !== "done") {
        const leg = legs[next], id = idOf(leg), track = trackText(leg.track), was = tracks[id];
        if (track) {
          if (moved?.id === id && moved.at === track) moved = null; // back to where you still stand: nothing to do
          else if (was && was !== track && (!riding || fired[`ready|${idOf(legs[li])}`])) { // on the way there it's just the platform; once you were told, it's news
            moved = { id, at: moved?.id === id ? moved.at : was, from: was, to: track }; // at: where you stood when it first moved. from: what you were told last
            events.push({ kind: "track", id, li: next, from: was, to: track });
          }
          tracks[id] = track;
        }
      }
      if (moved && (where.state === "done" || (riding && idOf(legs[li]) === moved.id) || !legs.some((l) => !isWalk(l) && idOf(l) === moved.id))) moved = null; // you're on it

      // ---- your stop ----
      let stage = "";
      if (riding && !where.far && !(where.offRoute && where.stopsLeft === 0)) {
        const leg = legs[li], id = idOf(leg), lead = leadTimes(leg, fresh), last = where.stopsLeft === 1 && where.clear !== false; // not while it rolls into the stop before yours
        const sched = (Date.parse(leg.arr) - now) / SEC;
        const gps = last && fresh && metersLeft != null && speed > 5 ? metersLeft / speed : null; // no more stops: distance and speed know best
        const eta = gps ?? sched;
        // it rang on the timetable's word, and now GPS shows that the stop is still ahead: it may ring once more
        if (blind[id] && fresh && where.state !== "alight" && eta > lead.off + 30) { delete fired[`off|${id}`]; delete blind[id]; }
        if (where.state === "alight" || (last && eta <= lead.off)) stage = "off";
        else if (fired[`off|${id}`] && late !== id && eta <= 180) stage = "off";
        else if (Math.min(sched, eta) <= lead.ready || fired[`ready|${id}`]) stage = "ready";
        if (fired[`off|${id}`] && stage === "ready") late = id;
        if (stage === "off") { if (!fired[`off|${id}`] && !fresh) blind[id] = 1; fired[`ready|${id}`] = 1; once(events, "off", id, { li }); }
        else if (stage === "ready") once(events, "ready", id, { li });
      }
      return { stage, events, moved: moved ? { li: legs.findIndex((l) => !isWalk(l) && idOf(l) === moved.id), from: moved.from, to: moved.to } : null };
    },
    /** An event that could not be heard (no sound yet): it comes again with the next look, until heard() or an answer. */
    again(e) {
      unheard.push(e);
      if (e.kind === "track") tracks[e.id] = e.from; else delete fired[`${e.kind}|${e.id}`];
    },
    /** You tapped something, so you're awake and have seen it. */
    heard() {
      for (const e of unheard) if (e.kind === "track") tracks[e.id] = e.to; else fired[`${e.kind}|${e.id}`] = 1;
      unheard = [];
    },
    /** "I'm there": you stand at the new platform. */
    there() { moved = null; },
    reset() { tracks = {}; fired = {}; blind = {}; unheard = []; moved = late = null; },
    serialize: () => ({ tracks, fired, moved, blind }),
    restore(s) { tracks = s?.tracks || {}; fired = s?.fired || {}; moved = s?.moved || null; blind = s?.blind || {}; unheard = []; late = null; },
  };
}
