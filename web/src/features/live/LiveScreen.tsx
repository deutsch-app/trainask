// Below the board: how you move, what comes next, the switches, the whole trip.

import { liveTrip, useRide } from "../../app/stores/ride.ts";
import { setBigMap } from "../../app/stores/view.ts";
import { short, towards } from "../../core/format.ts";
import { hm } from "../../core/time.ts";
import { iconOf } from "../../core/transport.ts";
import { Button } from "../../ui/Button.tsx";

import { Icon } from "../../ui/Icon.tsx";
import { LineBadge } from "../../ui/signs.tsx";
import { T, useT } from "../../ui/T.tsx";
import { useIsPhone, useMedia } from "../../ui/useMedia.ts";
import { openAid } from "../aid/index.ts";
import { rideEngine, useRideInfo, type BackupView, type NextView, type SenseView } from "../ride/index.ts";
import { shareArrival, Timeline } from "../trip/index.ts";
import { Pocket } from "./Pocket.tsx";
import { Switches } from "./Switches.tsx";
import { useFocusKept } from "./useFocusKept.ts";
import "./tokens.css";
import css from "./LiveScreen.module.css";

/** Phones without a map strip: held sideways, or while riding on a low screen. */
const LYING = "(max-width:860px) and (max-height:500px) and (orientation:landscape)", LOW = "(max-width:860px) and (max-height:620px)";

function Sense({ sense }: { sense: SenseView }) {
  return (
    <div className={css.sense}>
      <Icon name={sense.icon} size={22} />
      <span>{[sense.text, sense.how].filter(Boolean).map((x, i) => <span key={x}>{i > 0 && " · "}<b>{x}</b></span>)}<small>{sense.checked}</small></span>
    </div>
  );
}
/** "If you miss it: …" */
function Backup({ backup: { command, ride, later, way } }: { backup: BackupView }) {
  const t = useT(), v = { line: ride.line, time: hm(ride.dep) };
  return (
    <button type="button" className={css.backup} data-do={command} onClick={() => rideEngine.send(command)}>
      <span>
        <T k={way ? "ah.backup" : "backup"} v={v} />, {way ? t(way.live ? "ah.then" : "ah.maybe", { stop: short(way.stop), line: way.line, time: hm(way.dep) }) : later > 0 ? t("backup.later", { n: later }) : t("backup.same")}
      </span>
      <Icon name="right" size={20} />
    </button>
  );
}
function Next({ next }: { next: NextView }) {
  const t = useT();
  return (
    <div className={css.next}>
      <h2>{t("then")}</h2>
      {next.is === "ride" && <p><Icon name={iconOf(next.ride.mode)} /><span><b>{t("then.ride", { n: next.stops, stop: next.ride.to })}</b><small>{t("arr")} {hm(next.ride.arr)}</small></span></p>}
      {next.is === "change" && <p><LineBadge line={next.ride.line} mode={next.ride.mode} /><span><b>{towards(next.ride)}</b><small>{hm(next.ride.dep)}</small></span></p>}
      {next.is === "walk" && <p><Icon name="walk" /><span><b>{next.title}</b><small>{next.sub}</small></span></p>}
    </div>
  );
}
function Whole({ current }: { current: number }) {
  const t = useT(), trip = useRide(liveTrip);
  return <details className={css.whole}><summary>{t("live.whole")}</summary>{trip && <Timeline trip={trip} current={current} />}</details>;
}

export function LiveScreen() {
  const t = useT(), kept = useFocusKept(), view = useRideInfo((s) => s.view), pocket = useRideInfo((s) => s.pocket);
  const phone = useIsPhone(), lying = useMedia(LYING), low = useMedia(LOW);
  if (!view) return null;
  const { sense, last, backup, next, over, riding, trip } = view, bar = phone && !over;
  return (
    <div {...kept} className={css.live}>
      {sense && <Sense sense={sense} />}
      {last && <p className={css.last}><Icon name="clock" size={22} /><span>{t("ms.last", { time: hm(last) })}</span></p>}
      {backup && <Backup backup={backup} />}
      {next && <Next next={next} />}
      <div className={css.two}>
        {!over && <Button icon="swap" data-do="other" onClick={() => openAid("other")}>{t("live.other")}</Button>}
        {!bar && <Button icon="share" onClick={() => void shareArrival(trip)}>{t("share")}</Button>}
        {!bar && !over && <Button icon="help" onClick={() => openAid("help")}>{t("lt.help")}</Button>}
      </div>
      {(lying || (low && riding)) && <Button wide icon="map" className={css.map} data-do="map" onClick={() => setBigMap(true)}>{t("lt.map")}</Button>}
      {!over && <Switches />}
      <Whole current={view.current} />
      {view.board.board !== "arrived" && <Button look="quiet" wide data-do="end" onClick={() => rideEngine.end({ undo: !over })}>{t("live.end")}</Button>}
      {pocket && view.pocket && <Pocket {...view.pocket} />}
    </div>
  );
}
