// ?demo in the URL: ride a trip at your desk. Pick a connection first, then a scenario; time runs faster.

import { $ } from "./util.js";
import { t } from "./i18n.js";
import { state, currentTrip } from "./state.js";
import { startSim, stopSim, SCENARIOS } from "./sim.js";
import { setFakeGps } from "./location.js";
import { startRide, endRide } from "./ride.js";

export function initDemo() {
  const box = document.createElement("form");
  box.className = "demo";
  box.innerHTML = `<b>Demo</b><select name="scenario" aria-label="Scenario">${SCENARIOS.map((s) => `<option value="${s}">${t(`demo.${s}`)}</option>`).join("")}</select>
    <select name="rate" aria-label="Speed">${[1, 10, 20, 60].map((r) => `<option value="${r}"${r === 20 ? " selected" : ""}>${r}×</option>`).join("")}</select>
    <button class="btn">${t("demo.go")}</button><button type="button" class="btn" data-stop>${t("demo.stop")}</button>`;
  document.body.append(box);
  box.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentTrip()) return $("q").focus();
    stopSim();
    setFakeGps(true);
    await startSim(currentTrip(), { rate: +box.rate.value, scenario: box.scenario.value });
    startRide();
  });
  box.querySelector("[data-stop]").addEventListener("click", () => { stopSim(); setFakeGps(false); if (state.live) endRide(); });
}
