import type { Leg, Ride, Split } from "../../../../shared/contracts.ts";
import { short, towards } from "../../core/format.ts";
import { dur, hm } from "../../core/time.ts";
import { iconOf, isRoad, kindOf, levelText, stopWordInline, trackMoved, trackText, vehiclesWord } from "../../core/transport.ts";
import { cancelText } from "../../core/trip.ts";
import { Button } from "../../ui/Button.tsx";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Clock, LineBadge, Note, PlatformSign } from "../../ui/signs.tsx";
import { T, useT } from "../../ui/T.tsx";
import { openVehicle } from "../vehicle/index.ts";
import { ChangeNote } from "./Change.tsx";
import { splitOf, useSplits } from "./splits.ts";
import css from "./Timeline.module.css";

/** Which part of the train is yours. The data doesn't say front or rear, so neither do we. */
function SplitNote({ split }: { split: Split }) {
  const t = useT();
  return <Note look="warn" icon="split"><b className={css.splits}>{t("sp.title", { at: short(split.at) })}</b> {t("sp.text", { to: short(split.to), other: split.others.map(short).join(" / ") })}</Note>;
}

/** Where you wait: the side of the road, or the level of the platform. */
function Side({ ride }: { ride: Ride }) {
  useT();
  const way = towards(ride);
  if (isRoad(ride) && way !== ride.line) return <small className={css.side}><T k="ride.roadSide" v={{ vehicles: vehiclesWord(ride), to: way }} /></small>;
  return ride.fromLevel ? <small className={css.side}>{levelText(ride.fromLevel)}</small> : null;
}

/** The stops between, and where the vehicle is now. */
function More({ ride }: { ride: Ride }) {
  const t = useT(), stops = ride.stops ?? [], kind = kindOf(ride.mode);
  return (
    <div className={css.more}>
      <details>
        <summary>{stops.length ? t("ride.stops", { n: stops.length + 1 }) : t("ride.nonstop")} · {dur(ride.minutes)}</summary>
        {stops.length > 0 && (
          <ol className={css.stops}>{stops.map((s, i) => <li key={i}><time className={cx(s.cancelled && "gone")}>{hm(s.time)}</time><span className={cx(s.cancelled && "gone")}>{s.name}</span>{s.cancelled && <> <span className="late">{t("cancel.stop")}</span></>}</li>)}</ol>
        )}
      </details>
      {ride.tripId && <Button look="link" onClick={() => openVehicle(ride)}><Icon name={iconOf(ride.mode)} size={18} />{t(kind === "bus" ? "veh.btnBus" : kind === "ferry" ? "veh.btnFerry" : "veh.btn")}</Button>}
    </div>
  );
}

export function RideRow({ legs, li, ride }: { legs: Leg[]; li: number; ride: Ride }) {
  const t = useT(), split = useSplits((s) => splitOf(s.known, ride)), way = towards(ride);
  return (
    <>
      {ride.cancelled ? <Note look="bad" icon="alert"><b>{cancelText(ride)}</b></Note> : <><ChangeNote legs={legs} li={li} />{split && <SplitNote split={split} />}</>}
      <div className={css.stop}><time><Clock at={ride.dep} planned={ride.depPlanned} /></time><b>{ride.from}</b><PlatformSign ride={ride} /></div>
      {trackMoved(ride) && <Note look="bad" icon="swap"><T k="ride.changed" v={{ word: stopWordInline(ride), track: trackText(ride.track), was: trackText(ride.trackPlanned) }} /></Note>}
      <div className={css.line}><LineBadge line={ride.line} mode={ride.mode} />{way !== ride.line && <span><Icon name="go" size={16} /> {way}</span>}</div>
      <Side ride={ride} />
      {(ride.alerts ?? []).slice(0, 2).map((a, i) => <details key={i} className={css.notice}><summary><Icon name="alert" size={18} /> {a.title || t("notice")}</summary><p>{a.text}</p></details>)}
      <More ride={ride} />
      <div className={css.stop}><time><Clock at={ride.arr} planned={ride.arrPlanned} /></time><b>{ride.to}</b><PlatformSign ride={ride} track={ride.toTrack} planned={null} /></div>
    </>
  );
}
