// Your GPS position: start point for questions, dot on the map, speed, and the trail used to recognise your train.
// The simulator (?demo) feeds the same handleFix().

import { $ } from "./util.js";
import { t } from "./i18n.js";
import { state } from "./state.js";
import { showMe } from "./map.js";
import { trackSpeed } from "./pace.js";
import { now } from "./clock.js";

const APART = 10_000, KEEP = 30; // the trail: a point every 10 s for 5 minutes, enough to tell a bus from a car

let first = true;
let faked = false; // the simulator is running: ignore the real GPS
const listeners = [];
/** Run `fn` after every new position. */
export const onFix = (fn) => listeners.push(fn);
export const setFakeGps = (on) => { faked = on; if (on) { state.fixes = []; state.lastFix = null; state.mySpeed = state.moveSpeed = null; } };

/** key: text key, so the line follows language changes (applyStatic re-reads data-i18n). */
function setStatus(ok, key) {
  $("loc").className = ok ? "ok" : key === "loc.ask" ? "ask" : "";
  $("loc").setAttribute("aria-disabled", ok || !navigator.geolocation); // known: nothing left to tap
  const span = $("loc").querySelector("span");
  span.dataset.i18n = key;
  span.textContent = t(key);
}

/** One GPS reading, real or simulated. */
export function handleFix({ lat, lon, accuracy = 30, speed = null, t: at = now() }) {
  if (accuracy > 300 && state.accuracy < 150 && at - state.lastFix?.t < 90000) return; // a phone mast in between: the good point from just now says more
  const fix = { lat, lon, t: at };
  state.accuracy = accuracy; // metres – rough inside stations and trains
  if (state.lastFix) trackSpeed(fix, speed); else state.lastFix = fix;
  state.pos = { lat, lon };
  // the newest point always counts; it stays in the trail once it is 10 s after the one before
  const f = state.fixes, stays = f.length < 2 || f.at(-1).t - f.at(-2).t >= APART;
  state.fixes = [...(stays ? f : f.slice(0, -1)), { lat, lon, t: at, speed, accuracy }].slice(-KEEP);
  showMe(state.pos, { center: first && !state.trips.length });
  if (first) { first = false; setStatus(true, "loc.on"); }
  listeners.forEach((fn) => fn());
}

let watching = false;
let delays = []; // how old the last readings were by the phone's clock
/** When was this reading taken, by the phone's own clock? GPS has its own time: on a phone that is a minute fast, everything would look a minute old. */
export function takenAt(stamp, at) {
  if (!stamp) return at;
  delays = [...delays, at - stamp].slice(-10);
  return stamp + Math.min(...delays);
}
const reading = (p) => { if (!faked) handleFix({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, speed: p.coords.speed, t: takenAt(p.timestamp, now()) }); };
const off = () => { if (!state.pos) setStatus(false, "loc.ask"); };
function watch() {
  if (watching) return;
  watching = true;
  navigator.geolocation.watchPosition(reading, (e) => { if (e.code === 1) watching = false; off(); }, { timeout: 10000, enableHighAccuracy: true, maximumAge: 5000 }); // refused: the browser has stopped watching
}

/** You tapped "location": ask for it now. "ok" | "blocked" | "slow" */
export function locate() {
  if (!navigator.geolocation) return Promise.resolve("blocked");
  if (state.pos) return Promise.resolve("ok");
  setStatus(false, "loc.finding");
  return new Promise((done) => navigator.geolocation.getCurrentPosition(
    (p) => { reading(p); watch(); done(state.pos ? "ok" : "slow"); },
    (e) => { setStatus(false, e.code === 1 ? "loc.blocked" : "loc.ask"); done(e.code === 1 ? "blocked" : "slow"); },
    { timeout: 10000, enableHighAccuracy: true, maximumAge: 5000 },
  ));
}

export function initLocation() {
  if (!navigator.geolocation) return setStatus(false, "loc.off");
  $("loc").addEventListener("click", () => { if (!state.pos) locate(); });
  watch();
}
