// Late for your train? How fast you must go, how fast you really come closer, and whether it will do. Pure maths, no page.

import { paceFor } from "./pace.js";

const RUN = 3, IMPOSSIBLE = 4;      // places in PACES
const GIVE_UP = 4_000;              // "won't make it" must stay true this long, one bad GPS fix is not enough
const WINDOW = 15_000;              // your real progress is measured over the last 15 seconds

/**
 * Follows one dash to a platform.
 * update({ key, meters, secs, speed, at, norun, force, vague }) ->   vague: GPS too rough or too old for a speed
 *  -> { i, calm, kmh, you, verdict, gap, done, due }
 *   i        pace you need: 0 easy walk, 1 fast walk, 2 jog, 3 run
 *   calm     don't chase it: it can't be made (or not without running, and you can't run)
 *   kmh      speed you need · you: speed at which you come closer now (km/h, null = not known yet)
 *   verdict  "ok" | "slow" (gap = seconds missing, null = no sensible number) | "go" (you're standing) | "away" (you get further away) | "" (not known yet)
 *   done/due 0..1 of the way: where you are, and where you'd have to be by now
 */
export function createChase() {
  let key = "", held = 0, trail = [], start = null, said = "", saidAt = 0, hopeless = null;

  /** The pace only changes when the difference is clear, so the advice doesn't jump back and forth. */
  function steady(meters, secs) {
    let i = paceFor(meters, secs).i;
    if (i !== held) {
      const sure = paceFor(meters * (i < held ? 1.12 : 0.92), secs).i;
      if (i < held ? sure >= held : sure <= held) i = held;
    }
    return (held = i);
  }

  return {
    update({ key: k, meters, secs, speed = null, at, norun = false, force = false, vague = false }) {
      const left = secs - Math.min(20, secs * 0.25);                 // doors close before the train leaves
      if (k !== key || (trail.length && at < trail[trail.length - 1].at)) { key = k; trail = []; start = null; said = ""; held = paceFor(meters, left).i; hopeless = held === IMPOSSIBLE ? -Infinity : null; }
      if (vague) trail = [];
      const last = trail[trail.length - 1];
      if (!last || at - last.at >= 1000) trail.push({ at, meters });
      while (trail.length > 2 && at - trail[1].at >= WINDOW) trail.shift();

      let i = steady(meters, left);
      if (i !== IMPOSSIBLE) hopeless = null; else hopeless ??= at;
      if (i === IMPOSSIBLE && (force || meters <= 60 || at - hopeless < GIVE_UP)) i = norun && !force ? 1 : RUN; // the last steps are always worth it
      const calm = i === IMPOSSIBLE || (norun && !force && i >= 2);
      if (i > 0) start ??= { meters, left }; else start = null;

      const span = (at - trail[0].at) / 1000, closing = span >= 6 ? (trail[0].meters - meters) / span : null;
      const v = vague ? null : closing ?? speed, own = vague ? null : speed ?? closing; // coming closer decides whether it will do; your own speed, whether you move at all
      const gap = v == null ? null : Math.round(meters / Math.max(0.3, v) - left);      // (along a platform you walk without coming much closer)
      const aside = closing != null && closing < 0.5 && own > 0.6;                       // you walk, but not towards it: metres / almost nothing says nothing
      const round = Math.max(5, Math.ceil(gap / 5) * 5), missing = gap == null || aside || round > secs ? null : round; // never "10 min short" with 3 minutes left
      let verdict = v == null ? "" : closing != null && closing < -0.5 ? "away" : own <= 0.6 ? "go" : gap > (said === "ok" ? 8 : 3) ? "slow" : "ok";
      if (verdict !== said && said && at - saidAt < 3000) verdict = said; // no flicker
      else if (verdict !== said) { said = verdict; saidAt = at; }

      const share = (x) => Math.max(0, Math.min(1, x));
      return {
        i, calm, verdict, vague, meters, secs, gap: missing,
        kmh: Math.min(20, Math.max(1, Math.ceil((meters / Math.max(1, left)) * 3.6))),
        you: own == null ? null : Math.max(0, Math.round(own * 3.6)),
        done: start ? share(1 - meters / start.meters) : 0, due: start ? share(1 - left / start.left) : 0,
      };
    },
  };
}
