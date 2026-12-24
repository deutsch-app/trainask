// The last minute of GPS, without the readings nobody should believe.

import type { Sample } from "../../../core/where.ts";
import { apart, SEC } from "./line.ts";
import type { Reading } from "./memory.ts";

export interface Trail {
  /** Take a new fix in. True: it is new and believable. */
  accept: (s: Sample) => boolean;
  /** m/s: what the phone reports, else from fixes at least 8 s apart (closer ones are mostly GPS noise). */
  speed: (s: Sample) => number | null;
  last: () => Reading | undefined;
  /** the newest reading at least `ms` older than the last one */
  before: (ms: number) => Reading | undefined;
  clear: () => void;
}

export function createTrail(): Trail {
  let trail: Reading[] = [];
  let odd: { fix: Reading; n: number } | null = null; // a fix that looked impossible; believed only when others agree
  return {
    accept(s) {
      if (!s.pos || s.fixAt == null) return false;
      const last = trail.at(-1);
      if (last && s.fixAt <= last.t) return false;
      if ((s.accuracy ?? 30) > 300) return false;
      const fix: Reading = { p: s.pos, t: s.fixAt, acc: s.accuracy ?? 30 };
      const jump = (a: Reading) => Math.max(0, apart(a.p, fix.p) - a.acc - fix.acc) / Math.max(1, (fix.t - a.t) / SEC);
      if (last && (jump(last) > 100 || (s.speed != null && s.speed >= 0 && s.speed < 3 && jump(last) > 25 && fix.t - last.t < 60 * SEC))) {
        odd = { fix, n: odd && jump(odd.fix) < 60 ? odd.n + 1 : 1 };
        if (odd.n < 3) return false;
        trail = []; // three in a row agree: the old position was the wrong one
      }
      odd = null;
      // keep a minute, one fix about every 4 s, however often the phone reports
      if (trail.length > 1 && last && last.t - trail.at(-2)!.t < 4 * SEC) trail.pop();
      trail.push(fix);
      trail = trail.filter((x) => fix.t - x.t <= 60 * SEC);
      return true;
    },
    speed(s) {
      if (s.speed != null && s.speed >= 0) return s.speed;
      const b = trail.at(-1), a = b && trail.find((x) => b.t - x.t <= 40 * SEC);
      if (!a || b.t - a.t < 8 * SEC) return null;
      const d = apart(a.p, b.p);
      return d <= (a.acc + b.acc) * 0.7 ? 0 : d / ((b.t - a.t) / SEC);
    },
    last: () => trail.at(-1),
    before: (ms) => { const last = trail.at(-1); return last && trail.findLast((x) => last.t - x.t >= ms); },
    clear() { trail = []; odd = null; },
  };
}
