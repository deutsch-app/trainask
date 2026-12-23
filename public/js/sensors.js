// How you are moving, from the phone's motion sensor: standing still, walking, running or shaking along in a vehicle.
// It notices a run within ~3 s – much faster than GPS – and it works underground.
// "vehicle" is only a hint (a train on good track feels like a hand holding a phone); tracker.js treats it as one.

const WINDOW = 2400;      // ms of movement looked at
const HZ = 50;
const CHECK_EVERY = 400;  // ms between checks

let samples = [];         // { t, m } – m: strength of the acceleration incl. gravity, m/s²
let current = { activity: null, cadence: null, at: 0 };
let pending = null;       // a new activity must show up twice in a row
let fake;                 // set by the demo; undefined = use the real sensor
let listening = false, lastCheck = 0;
const listeners = new Set();

/**
 * Work out the movement from sensor samples. Pure maths, so it can be tested.
 * @param {Array<{t: number, m: number}>} list  oldest first, about 2–3 s
 * @returns {{ activity: "still"|"walk"|"run"|"vehicle"|null, cadence: number|null }}  cadence = steps per second
 */
export function classify(list) {
  const none = { activity: null, cadence: null };
  if (list.length < 20 || list[list.length - 1].t - list[0].t < 1700) return none;

  // same spacing for every phone (they report anywhere from 15 to 100 times a second)
  const x = [];
  for (let t = list[0].t, i = 0; t <= list[list.length - 1].t; t += 1000 / HZ) {
    while (i < list.length - 2 && list[i + 1].t < t) i++;
    const a = list[i], b = list[i + 1];
    x.push(a.m + (b.m - a.m) * Math.min(1, Math.max(0, (t - a.t) / Math.max(1, b.t - a.t))));
  }
  const mean = x.reduce((s, v) => s + v, 0) / x.length;
  const d = x.map((v) => v - mean);
  const power = d.reduce((s, v) => s + v * v, 0) / d.length;
  const rms = Math.sqrt(power);
  if (rms < 0.12) return { activity: "still", cadence: null };

  // steps repeat: find the rhythm between 1.2 and 4 steps per second
  const like = (lag) => {
    let s = 0;
    for (let i = lag; i < d.length; i++) s += d[i] * d[i - lag];
    return s / (d.length - lag) / power;
  };
  const from = Math.floor(HZ / 4), to = Math.ceil(HZ / 1.2);
  const score = [];
  for (let lag = from - 1; lag <= to + 1; lag++) score[lag] = like(lag);
  let best = 0;
  for (let lag = from; lag <= to; lag++) if (score[lag] > (score[best] ?? 0)) best = lag;
  // left and right foot differ a little, so two steps can match better than one: prefer the shorter rhythm
  for (let lag = from; lag < best; lag++) {
    if (score[lag] > 0.75 * score[best] && score[lag] >= score[lag - 1] && score[lag] >= score[lag + 1]) { best = lag; break; }
  }
  let rate = null;
  if (best && score[best] > 0.4) {
    // between two samples: fit a curve through the peak
    const [a, b, c] = [score[best - 1], score[best], score[best + 1]], bend = a - 2 * b + c;
    rate = HZ / (best + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * bend))) : 0));
    if (rate < 1.7 && rms >= 2.5) rate *= 2; // nobody hits the ground this hard this slowly: that was every second step
  }
  const cadence = rate && Math.round(rate * 10) / 10;

  // Running is quick steps; in the hand it doesn't shake harder than a firm walk with the phone in a pocket.
  if (rate && ((rate >= 2.42 && rms >= 1.8) || rms >= 6)) return { activity: "run", cadence };
  if (rate && (rms >= 0.5 || (rms >= 0.3 && score[best] > 0.65 && rate >= 1.4))) return { activity: "walk", cadence };
  return { activity: rms < 1.5 ? "vehicle" : null, cadence: null };
}

function set(activity, cadence, at) {
  const changed = activity !== current.activity;
  current = { activity, cadence, at };
  if (changed) listeners.forEach((fn) => fn(current));
}

function onDeviceMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return;
  const t = Date.now();
  samples.push({ t, m: Math.hypot(a.x, a.y, a.z) });
  if (t - lastCheck < CHECK_EVERY || fake !== undefined) return;
  lastCheck = t;
  samples = samples.filter((s) => t - s.t <= WINDOW);
  const r = classify(samples);
  if (r.activity === current.activity) { pending = null; set(r.activity, r.cadence, t); }
  else if (pending === r.activity) { pending = null; set(r.activity, r.cadence, t); }
  else pending = r.activity;
}

let wanted = false;
/** Start listening. Call it from a tap: iPhones ask for permission. Resolves to true when the sensor may be used. */
export async function startSensors() {
  wanted = true;
  if (listening) return true;
  const Motion = globalThis.DeviceMotionEvent;
  if (!Motion) return false;
  if (typeof Motion.requestPermission === "function") {
    try { if ((await Motion.requestPermission()) !== "granted") return false; } catch { return false; }
  }
  if (!wanted) return false;                                 // the trip ended while the phone was asking
  if (!listening) addEventListener("devicemotion", onDeviceMotion);
  listening = true;
  return true;
}

export function stopSensors() {
  wanted = false;
  if (listening) removeEventListener("devicemotion", onDeviceMotion);
  listening = false;
  samples = [];
  pending = null;
  if (fake === undefined) set(null, null, 0);
}

/** { activity, cadence, at }. activity is null when the sensor is off or has gone quiet. */
export function getMotion() {
  if (fake === undefined && current.activity && Date.now() - current.at > 5000) return { activity: null, cadence: null, at: current.at };
  return current;
}

/** Run `fn({ activity, cadence, at })` when the movement changes. Returns a function that stops it. */
export function onMotion(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Demo only: pretend to move like this. setFakeMotion(undefined) = back to the real sensor. */
export function setFakeMotion(activity) {
  fake = activity;
  set(activity ?? null, activity === "run" ? 2.8 : activity === "walk" ? 1.9 : null, Date.now());
}
