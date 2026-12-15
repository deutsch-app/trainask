// Your GPS position: start point for questions, blue dot on the map, and speed for the pace coach.

import { $ } from "./util.js";
import { t } from "./i18n.js";
import { state } from "./state.js";
import { showMe } from "./map.js";
import { trackSpeed } from "./pace.js";
import { updateCoach } from "./coach.js";

/** key: text key, so the line follows language changes (applyStatic re-reads data-i18n). */
function setStatus(ok, key) {
  const span = $("loc").querySelector("span");
  $("loc").className = ok ? "ok" : "";
  span.dataset.i18n = key;
  span.textContent = t(key);
}

export function initLocation() {
  const off = () => setStatus(false, "loc.off");
  if (!navigator.geolocation) return off();

  let first = true;
  navigator.geolocation.watchPosition(
    (p) => {
      const fix = { lat: p.coords.latitude, lon: p.coords.longitude, t: p.timestamp || Date.now() };
      state.accuracy = p.coords.accuracy; // metres – rough inside stations and trains
      if (first) {
        first = false;
        state.lastFix = fix;
        state.pos = { lat: fix.lat, lon: fix.lon };
        setStatus(true, "loc.on");
        showMe(state.pos, { center: !state.trips.length });
        return;
      }
      trackSpeed(fix, p.coords.speed);
      state.pos = { lat: fix.lat, lon: fix.lon };
      showMe(state.pos);
      updateCoach();
    },
    off,
    { timeout: 10000, enableHighAccuracy: true, maximumAge: 5000 },
  );
}
