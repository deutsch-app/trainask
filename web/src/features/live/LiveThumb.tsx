// Phones: the three things you need with one thumb, below the panel. It has its own place, so it never lies on top of anything.

import { useSettings } from "../../app/stores/settings.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useT } from "../../ui/T.tsx";
import { toast } from "../../ui/toast.ts";
import { openAid } from "../aid/index.ts";
import { alarm, rideEngine, useRideInfo } from "../ride/index.ts";
import { shareArrival } from "../trip/index.ts";
import { useFocusKept } from "./useFocusKept.ts";
import css from "./LiveThumb.module.css";

export function LiveThumb() {
  const t = useT(), kept = useFocusKept<HTMLElement>(), view = useRideInfo((s) => s.view), wake = useSettings((s) => s.wake);
  if (!view || view.over) return null;
  const bell = () => {
    if (view.board.ringing) return rideEngine.send("awake"); // half asleep you tap the bell: "I'm awake", not "never wake me again"
    toast(t(alarm.toggle("wake") ? "lt.wakeOn" : "lt.wakeOff"));
  };
  return (
    <nav {...kept} className={css.thumb} aria-label={t("lt.bar")}>
      <button type="button" aria-pressed={wake} onClick={bell}><Icon name="bell" size={22} /><span>{t("lt.wake")}</span></button>
      <button type="button" onClick={() => void shareArrival(view.trip)}><Icon name="share" size={22} /><span>{t("lt.share")}</span></button>
      <button type="button" onClick={() => openAid("help")}><Icon name="help" size={22} /><span>{t("lt.help")}</span></button>
    </nav>
  );
}
