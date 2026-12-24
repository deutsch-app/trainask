// Trains on one rail: they glide toward the platform, stand there, and pull out to the left.
// Only transform changes. Widths come from observers and are never measured in a step.

import { addMover, isCalm, nudge } from "./loop.ts";
import { along, LEAVE, railSpan } from "./times.ts";

const MIN = 60_000;
/** px between the end of the rail and a standing train */
const STAND = 6;
interface Track { width: number; seen: boolean; jump: boolean; still: boolean }
interface Moving { width: number; x: number | null }
const moving = new WeakMap<Element, Moving>(), tracks = new WeakMap<Element, Track>();

let io: IntersectionObserver | null = null, ro: ResizeObserver | null = null;
function observers(): void {
  if (typeof IntersectionObserver !== "undefined") io ??= new IntersectionObserver((list) => {
    for (const e of list) {
      const r = tracks.get(e.target);
      if (!r) continue;
      r.seen = e.isIntersecting;
      if (r.seen) { r.width = e.boundingClientRect.width; r.jump = true; }
    }
    nudge();
  });
  ro ??= new ResizeObserver((list) => {
    for (const e of list) { const r = tracks.get(e.target); if (r) { r.width = e.contentRect.width; r.jump = true; } }
  });
}

/** Let the trains in this rail move. still: they were here before, so they don't roll in. Returns a function that stops it. */
export function observeRail(el: HTMLElement, { still = false } = {}): () => void {
  observers();
  const track: Track = { width: el.clientWidth, seen: !io, jump: true, still };
  tracks.set(el, track);
  io?.observe(el);
  ro?.observe(el);
  const done = addMover({ el, seen: () => track.seen, move: (at, jump) => { place(el, track, at, jump || track.jump); track.jump = track.still = false; } });
  return () => { done(); io?.unobserve(el); ro?.unobserve(el); tracks.delete(el); };
}

/** Put the trains of one rail where they belong at this moment. */
function place(el: HTMLElement, { width: room, still }: Track, at: number, jump: boolean): void {
  const all = railSpan(), calm = isCalm(), list = [...el.children].filter((x): x is HTMLElement => x instanceof HTMLElement && !!x.dataset.arr).sort((a, b) => +a.dataset.arr! - +b.dataset.arr!);
  // on its way and new here: it rolls in from the far end, once
  const fresh = new Set(calm || still ? [] : list.filter((tr) => !moving.has(tr) && +tr.dataset.arr! > at));
  for (const tr of fresh) tr.style.transform = `translate3d(${room}px,0,0)`;
  if (fresh.size) void el.offsetWidth;
  let edge = -Infinity, order = 99;
  for (const tr of list) {
    const arr = +tr.dataset.arr!, dep = +tr.dataset.dep!, off = "off" in tr.dataset, isNew = !moving.has(tr);
    const m = moving.get(tr) ?? { width: tr.offsetWidth, x: null }, min = (arr - at) / MIN;
    let x: number, quick = false;
    if (at >= dep) {
      x = off ? STAND : STAND - ((at - dep) / LEAVE) ** 1.6 * (STAND + m.width + 30);
      quick = !off && at < dep + LEAVE + 2000;
    } else {
      x = Math.max(STAND + along(min, all) * (room - STAND), edge); // two trains never share a place: the next one follows as this one pulls out
      quick = min > 0 && min < 1.2;
    }
    if (!off || at < dep) edge = Math.max(edge, x + m.width + 8);
    if (m.x != null && Math.abs(x - m.x) > 0.6) quick = true;
    m.x = x;
    moving.set(tr, m);
    const gone = x < -m.width - 24 || x > room || (off && at >= dep), rank = order--;
    if (gone && "hid" in tr.dataset) continue;
    if (isNew) tr.style.zIndex = String(rank); // the light of the next train shines behind this one
    tr.toggleAttribute("data-intro", fresh.has(tr));
    tr.toggleAttribute("data-glide", quick && !jump && !calm); // only fast trains glide; slow ones creep by less than a pixel
    tr.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
    tr.toggleAttribute("data-hid", gone);
    tr.toggleAttribute("data-halt", at >= arr && at < dep); // standing: headlight off
  }
}
