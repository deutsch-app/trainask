// The strip: your train stands still, the stations come toward it, as you see it from the window. At most five of them are in the page.

import type { Iso } from "../../../../../shared/contracts.ts";
import { stopIndexAt, type Call } from "../../../../../shared/vehpos.ts";
import { short } from "../../../core/format.ts";
import { addMover, isCalm, nudge } from "./loop.ts";

export interface StripStop { name: string; arr: Iso | null; dep: Iso | null; yours?: boolean }
/** px between two stations; the train's place on the strip */
const GAP = 112, AT = 0.24;

/** Starts the strip. Call update() when the times changed, stop() at the end. */
export function runStrip(el: HTMLElement, belt: HTMLElement) {
  let stops: Call[] = [], yours: boolean[] = [], x: number | null = null;
  const marks = new Map<number, HTMLElement>();

  function markOf(k: number): HTMLElement {
    let mark = marks.get(k);
    if (!mark) {
      mark = document.createElement("span");
      mark.style.left = `${k * GAP}px`;
      mark.append(document.createElement("b"), document.createElement("i"));
      belt.append(mark);
      marks.set(k, mark);
    }
    const name = mark.firstElementChild!, text = short(stops[k]!.name);
    if (name.textContent !== text) name.textContent = text;
    return mark;
  }
  function move(at: number, jump: boolean): void {
    if (stops.length === 0) return;
    const exact = stopIndexAt(stops, at), i = Math.floor(exact), calm = isCalm(), p = calm ? (exact > i ? i + 0.5 : i) : exact;
    for (const [k, mark] of marks) if (k < i - 1 || k > i + 3 || k >= stops.length) { mark.remove(); marks.delete(k); }
    for (let k = Math.max(0, i - 1); k <= Math.min(stops.length - 1, i + 3); k++) {
      const mark = markOf(k), look = k <= p ? "past" : k === Math.floor(p) + 1 ? "next" : "far";
      if (mark.dataset.look !== look) mark.dataset.look = look;
      mark.toggleAttribute("data-yours", !!yours[k]);
    }
    const next = el.clientWidth * AT - p * GAP;
    if (x === next) return;
    belt.toggleAttribute("data-glide", x != null && !jump && !calm && Math.abs(x - next) < GAP);
    belt.style.transform = `translate3d(${next.toFixed(1)}px,0,0)`;
    x = next;
  }
  const done = addMover({ el, seen: () => el.clientWidth > 0, move });
  return {
    update(list: StripStop[]): void {
      const known = list.filter((s) => s.arr || s.dep);
      stops = known.map((s) => ({ name: s.name, arr: (s.arr || s.dep)!, dep: (s.dep || s.arr)! }));
      yours = known.map((s) => !!s.yours);
      nudge();
    },
    stop(): void { done(); belt.replaceChildren(); marks.clear(); },
  };
}
