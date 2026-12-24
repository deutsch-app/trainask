// "Let me know": sound, voice, wake me, notifications; test the sound; the phone goes into the pocket.

import { useState } from "react";
import { useSettings } from "../../app/stores/settings.ts";
import { Button } from "../../ui/Button.tsx";
import { useT } from "../../ui/T.tsx";
import { device } from "../device/index.ts";
import { alarm, rideEngine } from "../ride/index.ts";
import { Sign } from "./icons.tsx";
import css from "./LiveScreen.module.css";

function Notifications() {
  const t = useT(), chosen = useSettings((s) => s.note), [blocked, setBlocked] = useState(false);
  const flick = async () => { try { setBlocked((await device.switchNotes()) === "blocked"); } catch { setBlocked(true); } };
  return (
    <button type="button" className={css.wide} data-do="note" aria-pressed={chosen && !blocked && device.notesOn()} onClick={() => void flick()}>
      <Sign name="note" /><span><b>{t("al.push")}</b><small role={blocked ? "alert" : undefined}>{t(blocked ? "al.pushNo" : "al.pushSub")}</small></span>
    </button>
  );
}
export function Switches() {
  const t = useT(), on = useSettings();
  return (
    <section className={css.alarm} aria-label={t("al.title")}>
      <h2>{t("al.title")}</h2>
      <div className={css.row}>
        {(["sound", "voice", "wake"] as const).map((what) => <button key={what} type="button" data-do={what} aria-pressed={on[what]} onClick={() => alarm.toggle(what)}><Sign name={what} /><span>{t(`al.${what}`)}</span></button>)}
      </div>
      <Notifications />
      <div className={css.two}>
        <Button data-do="test" onClick={() => alarm.test()}><Sign name="sound" /><span>{t("al.test")}</span></Button>
        <Button data-do="pocket" onClick={() => rideEngine.setPocket(true)}><Sign name="pocket" /><span>{t("pk.open")}</span></Button>
      </div>
      <p className={css.note}>{t("al.note")}</p>
    </section>
  );
}
