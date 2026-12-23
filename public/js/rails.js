// Trains on rails. A rail is a time line: its left end is the platform (now), its right end is 15-20 minutes away.
// Trains glide toward the platform, stand there, and pull out to the left. Used by the station and by the live board.
//
// One timer moves everything once a second, and only rails you can see. Nothing runs while the page is hidden,
// another screen is open or a dialog covers the station.

import { esc, short } from "./util.js";
import { kindOf } from "./transport.js";
import { now } from "./clock.js";
import { stopIndexAt } from "./vehpos.js";

const SEC = 1000, MIN = 60_000;
const STAND = 6;              // px between the end of the rail and a standing train
const LEAVE = 25 * SEC;       // pulling out
const SHAPE = { train: "k-train", "S-Bahn": "k-s", "U-Bahn": "k-u", tram: "k-tram", bus: "k-bus", ferry: "k-ferry" };
const CARS = { train: 1, "S-Bahn": 1, "U-Bahn": 1, tram: 1, bus: 0, ferry: 0 };
const ms = (iso) => Date.parse(iso);

/** How many minutes one rail shows. */
export const span = () => (matchMedia("(max-width:860px)").matches ? 15 : 20);
/** Minutes until arrival -> 0 (platform) .. 1 (far end). The last minutes get more room, so arriving is easy to see. */
export const along = (min, all = span()) => Math.max(0, min / all) ** 0.8;

/** When a train comes in and pulls out (ms). Trains that start here stand 5 minutes before they leave. */
export function times(ride) {
  const dep = ms(ride.dep) + (ride.ends ? 3 * MIN : 0);  // a train that ends here stands a while before it is moved away
  const arr = ride.starts ? dep - 5 * MIN : ride.ends ? dep - 3 * MIN : ride.arr ? Math.min(ms(ride.arr), dep) : dep;
  return { arr: Math.min(arr, dep - 40 * SEC), dep };
}
/** "coming" | "in" (standing at the platform) | "out" (pulling out) | "gone" */
export function phase({ arr, dep }, at = now()) {
  return at < arr ? "coming" : at < dep ? "in" : at < dep + LEAVE ? "out" : "gone";
}

/** One train (HTML). It only shows what the text beside it says, so screen readers skip it. */
export function railTrain(ride) {
  const kind = kindOf(ride.mode), at = times(ride);
  const cars = CARS[kind] + (["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL"].includes(ride.mode) ? 1 : 0);
  return `<span class="tr ${SHAPE[kind] || "k-train"}${ride.cancelled ? " off" : ""}" data-arr="${at.arr}" data-dep="${at.dep}" aria-hidden="true"><b>${esc(ride.line)}</b>${"<i></i>".repeat(cars)}</span>`;
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const rails = new Map();      // rail element -> { width, seen }
const listeners = new Set();
let timer = null, last = 0;

let io, ro;                        // made with the first rail, so the strip can also be used without a browser (tests)
function observers() {
  io = new IntersectionObserver((list) => {
    for (const e of list) {
      const r = rails.get(e.target);
      if (!r) continue;
      r.seen = e.isIntersecting;
      if (r.seen) { r.width = e.boundingClientRect.width; r.fresh = true; }
    }
    startRails();
  });
  ro = new ResizeObserver((list) => { for (const e of list) { const r = rails.get(e.target); if (r) { r.width = e.contentRect.width; r.fresh = true; } } });
}

/** Let the trains in this rail move. Safe to call again; a removed rail is forgotten by itself. */
export function observeRail(el) {
  if (!el || rails.has(el)) return;
  if (!io) observers();
  rails.set(el, { width: el.clientWidth, seen: false, fresh: true });
  io.observe(el);
  ro.observe(el);
}
/** Run `fn` on every step of the mover. Returns a function that stops it. */
export const onRailTick = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

function forget(el) { io.unobserve(el); ro.unobserve(el); rails.delete(el); }

/** Place the trains of one rail. jump: without gliding (first look, after a pause, or less motion wanted). */
function place(el, r, at, jump) {
  const all = span();
  let edge = -Infinity, order = 99;
  const trains = [...el.children].filter((x) => x.dataset.arr).sort((a, b) => a.dataset.arr - b.dataset.arr);
  const fresh = calm.matches ? [] : trains.filter((tr) => !tr._in && tr.dataset.arr > at);  // on its way and new here: rolls in from the far end once
  for (const tr of fresh) tr.style.transform = `translate3d(${r.width}px,0,0)`;
  if (fresh.length) void el.offsetWidth;
  for (const tr of trains) {
    const arr = +tr.dataset.arr, dep = +tr.dataset.dep, width = (tr._w ||= tr.offsetWidth);
    const min = (arr - at) / MIN, isOff = tr.classList.contains("off");
    let x, quick = false;
    if (at >= dep) {
      x = isOff ? STAND : STAND - ((at - dep) / LEAVE) ** 1.6 * (STAND + width + 30);
      quick = !isOff && at < dep + LEAVE + 2 * SEC;
    } else {
      x = STAND + along(min, all) * (r.width - STAND);
      quick = min > 0 && min < 1.2;
    }
    if (at < dep) x = Math.max(x, edge);  // two trains never share the same place: the next one follows as this one pulls out
    if (!isOff || at < dep) edge = Math.max(edge, x + width + 8);
    if (tr._x != null && Math.abs(x - tr._x) > 0.6) quick = true;
    tr._x = x;
    const gone = x < -width - 24 || x > r.width || (isOff && at >= dep);
    if (gone && tr.classList.contains("hid")) continue;
    if (!tr._in) tr.style.zIndex = order;  // the light of the next train shines behind this one
    order--;
    tr.classList.toggle("intro", fresh.includes(tr));
    tr._in = true;
    tr.classList.toggle("glide", quick && !jump && !calm.matches);  // only fast trains glide; slow ones creep by less than a pixel
    tr.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
    tr.classList.toggle("hid", gone);
    tr.classList.toggle("halt", at >= arr && at < dep);  // standing: headlight off
  }
}

// ---- the strip: your train stands still, the stations come toward it, as you see it from the window ----
const GAP = 112, AT = 0.24;        // px between two stations; the train's place on the strip
const strips = new Map();          // strip element -> { stops, belt, shown, width, x }

/** ride: { line, mode }. stops: [{ name, arr, dep, yours }] in travel order. HTML; start it with observeStrip(). */
export const stopStrip = ({ ride, stops }) => `<div class="sstrip" aria-hidden="true" data-stops="${esc(JSON.stringify(stops.map((s) => [short(s.name), s.arr || s.dep, s.dep || s.arr, s.yours ? 1 : 0])))}"><div class="belt"></div><span class="now">${railTrain({ ...ride, cancelled: false, dep: ride.dep || stops[0].dep || stops[0].arr })}</span></div>`;
export function observeStrip(el) {
  if (!el || strips.has(el)) return;
  const stops = JSON.parse(el.dataset.stops).map(([name, arr, dep, yours]) => ({ name, arr, dep, yours }));
  strips.set(el, { stops, belt: el.querySelector(".belt"), marks: new Map(), x: null });
  startRails();
}
function slide(el, s, at) {
  const exact = stopIndexAt(s.stops, at), i = Math.floor(exact), p = calm.matches ? (exact > i ? i + 0.5 : i) : exact;
  for (const [k, mark] of s.marks) if (k < i - 1 || k > i + 3) { mark.remove(); s.marks.delete(k); }  // five stations at most
  for (let k = Math.max(0, i - 1); k <= Math.min(s.stops.length - 1, i + 3); k++) {
    let mark = s.marks.get(k);
    if (!mark) {
      mark = document.createElement("span");
      mark.style.left = `${k * GAP}px`;
      mark.innerHTML = `<b>${esc(s.stops[k].name)}</b><i></i>`;
      s.belt.append(mark);
      s.marks.set(k, mark);
    }
    const look = `${k <= p ? "past" : k === Math.floor(p) + 1 ? "next" : ""}${s.stops[k].yours ? " yours" : ""}`;
    if (mark.className !== look) mark.className = look;
  }
  const x = el.clientWidth * AT - p * GAP;
  if (s.x === x) return;
  s.belt.classList.toggle("glide", s.x != null && Math.abs(s.x - x) < GAP);
  s.belt.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
  s.x = x;
}

function step() {
  if (document.hidden) return stop();
  let any = false;
  const at = now(), dialog = document.querySelector("dialog[open]"), covered = !!dialog, paused = Date.now() - last > 2500;
  for (const [el, s] of strips) {
    if (!el.isConnected) { strips.delete(el); continue; }
    if (!el.clientWidth) continue;                                   // on a screen that is not shown
    any = true;
    if (!covered || dialog.contains(el)) slide(el, s, at);
  }
  for (const [el, r] of rails) {
    if (!el.isConnected) { forget(el); continue; }
    if (!r.seen) continue;
    any = true;
    if (covered) continue;
    place(el, r, at, r.fresh || paused);
    r.fresh = false;
  }
  if (!covered) { last = Date.now(); listeners.forEach((fn) => fn(at)); }
  if (!any) stop();
}
function stop() { clearInterval(timer); timer = null; }

/** Move everything now and keep moving (does nothing extra when it already runs). */
export function startRails() {
  if (document.hidden) return;
  timer ??= setInterval(step, SEC);
  step();
}
document.addEventListener("visibilitychange", () => (document.hidden ? stop() : startRails()));
