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
  $("loc").className = ok ? "ok" : "";
  const span = $("loc").querySelector("span");
  span.dataset.i18n = key;
  span.textContent = t(key);
}

/** One GPS reading, real or simulated. */
export function handleFix({ lat, lon, accuracy = 30, speed = null, t: at = now() }) {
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

export function initLocation() {
  const off = () => { if (!state.pos) setStatus(false, "loc.off"); };
  if (!navigator.geolocation) return off();
  navigator.geolocation.watchPosition(
    (p) => {
      if (faked) return;
      handleFix({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, speed: p.coords.speed, t: p.timestamp || now() });
    },
    off,
    { timeout: 10000, enableHighAccuracy: true, maximumAge: 5000 },
  );
}
