// Your GPS position: start point for questions, blue dot on the map, and speed for the pace coach.

import { $ } from "./util.js";
import { state } from "./state.js";
import { showMe } from "./map.js";
import { trackSpeed, updateCoach } from "./pace.js";

function setStatus(ok, text) {
  $("loc").className = ok ? "ok" : "";
  $("loc").querySelector("span").textContent = text;
}

export function initLocation() {
  const off = () => setStatus(false, 'Location off: start with "from …"');
  if (!navigator.geolocation) return off();

  let first = true;
  navigator.geolocation.watchPosition(
    (p) => {
      const fix = { lat: p.coords.latitude, lon: p.coords.longitude, t: p.timestamp || Date.now() };
      if (first) {
        first = false;
        state.lastFix = fix;
        state.pos = { lat: fix.lat, lon: fix.lon };
        setStatus(true, "Starting from your current location");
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
