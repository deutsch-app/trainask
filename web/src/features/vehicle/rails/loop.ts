// Moves everything that runs on rails, outside React: once a second, and only what can be seen.
// Under an open dialog the rails behind it stand still; what is inside the dialog moves.

import { now } from "../../../core/clock.ts";
import { onTick } from "../../../app/ticker.ts";

export interface Mover {
  el: HTMLElement;
  seen: () => boolean;
  /** jump: without gliding (first look, or after a pause) */
  move: (at: number, jump: boolean) => void;
}
const PAUSE = 2500;
const movers = new Map<Mover, number>(); // when it was last moved
let stop: (() => void) | null = null, asked = false;

export const isCalm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Does an open dialog lie over this element? */
export function covered(el: Element | null): boolean {
  const dialog = document.querySelector("dialog[open]");
  return !!dialog && !(el && dialog.contains(el));
}

function step(): void {
  let any = false;
  const at = now(), real = Date.now();
  for (const [m, last] of movers) {
    if (!m.seen()) continue;
    any = true;
    if (covered(m.el)) continue;
    movers.set(m, real);
    m.move(at, real - last > PAUSE);
  }
  if (any) stop ??= onTick(step);
  else { stop?.(); stop = null; }
}
/** Something is new on the rails: put it in its place before it is painted, and keep moving. */
export function nudge(): void {
  if (asked) return;
  asked = true;
  queueMicrotask(() => { asked = false; if (!document.hidden) step(); else if (movers.size) stop ??= onTick(step); });
}
export function addMover(m: Mover): () => void {
  movers.set(m, 0);
  nudge();
  return () => { movers.delete(m); };
}
