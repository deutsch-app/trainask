// One connection: its two times, the timeline, and "Start trip".

import { useEffect, useLayoutEffect, useRef } from "react";
import type { Trip } from "../../../../shared/contracts.ts";
import { isLive, useRide } from "../../app/stores/ride.ts";
import { goBack, show, useView } from "../../app/stores/view.ts";
import { changesText } from "../../core/format.ts";
import { dayLabel, dur, hm } from "../../core/time.ts";
import { firstRide, isCancelled, notChecked, tripKey } from "../../core/trip.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { useCarry } from "../../ui/carry.ts";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useT } from "../../ui/T.tsx";
import { useTick } from "../../ui/Ticking.tsx";
import { useIsPhone } from "../../ui/useMedia.ts";
import { rideEngine } from "../ride/index.ts";
import { isTight, leaveLine } from "./leave.ts";
import { lookAhead } from "./lookAhead.ts";
import { ShareTrip } from "./ShareTrip.tsx";
import { shown, takeRunningPlan, useShown } from "./shown.ts";
import { Timeline } from "./Timeline.tsx";
import css from "./TripScreen.module.css";

/** fade: the rest of the screen, while the two times fly in from the list. */
function Head({ trip, fade }: { trip: Trip; fade: () => (Element | null)[] }) {
  const t = useT(), phone = useIsPhone(), dep = useRef<HTMLElement>(null), arr = useRef<HTMLElement>(null);
  const day = useTick(() => dayLabel(trip.start)), unchecked = useTick(() => notChecked(trip));
  useCarry("trip", "results", () => [dep.current, arr.current], fade);
  return (
    <header className={css.head}>
      {!phone && <IconButton icon="back" label={t("back")} onClick={goBack} />}
      <div>
        <h1><b ref={dep}>{hm(firstRide(trip).dep)}</b> <span><Icon name="go" size={24} /></span> <b ref={arr}>{hm(trip.end)}</b></h1>
        <p>{day && `${day} · `}{dur(trip.minutes)} · {changesText(trip.transfers)}{unchecked && <><br />{t("unchecked")}</>}</p>
      </div>
      {!phone && <ShareTrip />}
    </header>
  );
}

function Leave({ trip }: { trip: Trip }) {
  const line = useTick(() => leaveLine(trip)), tight = useTick(() => isTight(trip));
  return line && <p className={cx(css.leave, tight && "late")}>{line}</p>;
}

export function TripScreen() {
  const t = useT(), { trip, mine } = useShown(), li = useRide((s) => s.where?.li ?? -1), key = trip && tripKey(trip);
  const list = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null);
  // back from the running trip. Before the first drawing, so the old plan never flashes up
  useLayoutEffect(() => { if (useView.getState().before === "live" && isLive()) takeRunningPlan(); }, []);
  useEffect(() => {
    if (key === undefined) return;
    if (!shown().mine) void rideEngine.check({ shown: true }); // the newest delays for exactly these trains; for your own trip the engine looks by itself
    return lookAhead();
  }, [key, mine]);
  if (!trip) return null;
  const off = isCancelled(trip) && !mine;
  return (
    <>
      <Head trip={trip} fade={() => [list.current, bar.current]} />
      <div ref={list}><Timeline key={key} trip={trip} current={mine ? li : -1} /></div>
      <div ref={bar} className={css.cta}>
        {!mine && !off && <Leave trip={trip} />}
        <Button look="main" wide icon={off ? undefined : "play"} onClick={() => { if (mine) show("live"); else if (off) goBack(); else rideEngine.start(); }}>{t(mine ? "trip.back" : off ? "trip.cancelled" : "trip.start")}</Button>
      </div>
    </>
  );
}
