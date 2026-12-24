// Late for your train? How fast you must go, how fast you really come closer, and whether it will do. Pure maths, no page.

import { IMPOSSIBLE, paceFor } from "../../core/pace.ts";
import type { RunView } from "./view.ts";

const RUN = 3;                      // place in PACES
const GIVE_UP = 4_000;              // "won't make it" must stay true this long, one bad GPS fix is not enough
const WINDOW = 15_000;              // your real progress is measured over the last 15 seconds

/** One look at the dash. speed: your own, m/s. at: ms. vague: GPS too rough or too old for a speed. norun: you can't. force: "I'll try anyway". */
export interface Dash { key: string; meters: number; secs: number; at: number; moreTime?: boolean; speed?: number | null; norun?: boolean; force?: boolean; vague?: boolean }
/**
 * i: pace you need: 0 easy walk, 1 fast walk, 2 jog, 3 run. calm: don't chase it: it can't be made (or not without running, and you can't run).
 * kmh: speed you need. you: speed at which you come closer now. gap: seconds missing, null = no sensible number.
 * verdict: "ok" | "slow" | "go" (you're standing) | "away" (you get further away) | "" (not known yet).
 */
export type Chased = Pick<RunView, "i" | "calm" | "verdict" | "vague" | "meters" | "secs" | "gap" | "kmh" | "you" | "done" | "due">;

/** Follows one dash to a platform. */
export function createChase(): { update: (look: Dash) => Chased } {
  let key = "", held = 0, trail: { at: number; meters: number }[] = [], start: { meters: number; left: number } | null = null;
  let said: RunView["verdict"] = "", saidAt = 0, hopeless: number | null = null;

  /** The pace only changes when the difference is clear, so the advice doesn't jump back and forth. */
  function steady(meters: number, secs: number, moreTime: boolean): number {
    let { i } = paceFor(meters, secs, moreTime);
    if (i !== held) {
      const sure = paceFor(meters * (i < held ? 1.12 : 0.92), secs, moreTime).i;
      if (i < held ? sure >= held : sure <= held) i = held;
    }
    return (held = i);
  }

  return {
    update({ key: k, meters, secs, speed = null, at, moreTime = false, norun = false, force = false, vague = false }) {
      const left = secs - Math.min(20, secs * 0.25);                 // doors close before the train leaves
      if (k !== key || at < (trail.at(-1)?.at ?? -Infinity)) {
        key = k; trail = []; start = null; said = "";
        held = paceFor(meters, left, moreTime).i;
        hopeless = held === IMPOSSIBLE ? -Infinity : null;
      }
      if (vague) trail = [];
      const last = trail.at(-1);
      if (!last || at - last.at >= 1000) trail.push({ at, meters });
      while (trail.length > 2 && at - trail[1]!.at >= WINDOW) trail.shift();

      let i = steady(meters, left, moreTime);
      if (i !== IMPOSSIBLE) hopeless = null; else hopeless ??= at;
      if (i === IMPOSSIBLE && (force || meters <= 60 || at - (hopeless ?? at) < GIVE_UP)) i = norun && !force ? 1 : RUN; // the last steps are always worth it
      const calm = i === IMPOSSIBLE || (norun && !force && i >= 2);
      if (i > 0) start ??= { meters, left }; else start = null;

      const first = trail[0]!, span = (at - first.at) / 1000, closing = span >= 6 ? (first.meters - meters) / span : null;
      const v = vague ? null : closing ?? speed, own = vague ? null : speed ?? closing; // coming closer decides whether it will do; your own speed, whether you move at all
      const gap = v == null ? 0 : Math.round(meters / Math.max(0.3, v) - left);         // (along a platform you walk without coming much closer)
      const aside = closing != null && closing < 0.5 && (own ?? 0) > 0.6;                // you walk, but not towards it: metres / almost nothing says nothing
      const round = Math.max(5, Math.ceil(gap / 5) * 5), missing = v == null || aside || round > secs ? null : round; // never "10 min short" with 3 minutes left
      let verdict: RunView["verdict"] = v == null ? "" : closing != null && closing < -0.5 ? "away" : (own ?? 0) <= 0.6 ? "go" : gap > (said === "ok" ? 8 : 3) ? "slow" : "ok";
      if (verdict !== said && said && at - saidAt < 3000) verdict = said; // no flicker
      else if (verdict !== said) { said = verdict; saidAt = at; }

      const share = (x: number) => Math.max(0, Math.min(1, x));
      return {
        i, calm, verdict, vague, meters, secs, gap: missing,
        kmh: Math.min(20, Math.max(1, Math.ceil((meters / Math.max(1, left)) * 3.6))),
        you: own == null ? null : Math.max(0, Math.round(own * 3.6)),
        done: start ? share(1 - meters / start.meters) : 0, due: start ? share(1 - left / start.left) : 0,
      };
    },
  };
}
