// ?demo in the address: ride a trip at your desk. Pick a connection first, then a scenario; time runs faster.

import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { rideEngine, SCENARIOS, startSim, stopSim, type Scenario } from "../features/ride/index.ts";
import { Button } from "../ui/Button.tsx";
import { cx } from "../ui/cx.ts";
import { useT } from "../ui/T.tsx";
import { isLive } from "./stores/ride.ts";
import { currentTrip } from "./stores/search.ts";
import css from "./Demo.module.css";

const RATES = [1, 10, 20, 60];

export function Demo() {
  const t = useT(), [scenario, setScenario] = useState<Scenario>("ride"), [rate, setRate] = useState(20);
  const play = () => {
    const trip = currentTrip();
    if (!trip) return document.querySelector<HTMLElement>("#ask, main textarea, main input")?.focus();
    if (isLive()) rideEngine.end();
    if (startSim(trip, { rate, scenario })) rideEngine.start();
  };
  return (
    <form className={cx("demo", css.bar)} onSubmit={(e) => { e.preventDefault(); play(); }}>
      <select aria-label="Scenario" value={scenario} onChange={(e) => setScenario(e.target.value as Scenario)}>{SCENARIOS.map((s) => <option key={s} value={s}>{t(`demo.${s}`)}</option>)}</select>
      <select aria-label="Speed" value={rate} onChange={(e) => setRate(Number(e.target.value))}>{RATES.map((r) => <option key={r} value={r}>{r}×</option>)}</select>
      <Button submit className={css.go}>{t("demo.go")}</Button>
      <Button className={css.go} onClick={() => { if (isLive()) rideEngine.end(); stopSim(); }}>{t("demo.stop")}</Button>
    </form>
  );
}
/** Its own small page part below the app. */
export function mountDemo(): void {
  const box = document.body.appendChild(document.createElement("div"));
  createRoot(box).render(<StrictMode><Demo /></StrictMode>);
}
