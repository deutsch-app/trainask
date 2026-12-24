// The rows of the list. Only the countdown inside is drawn again while time goes by.

import { useState, type AnimationEvent, type CSSProperties, type ReactNode } from "react";
import type { CancelledDeparture, HereDeparture, Iso, Trip } from "../../../../shared/contracts.ts";
import { changesText, short, towards } from "../../core/format.ts";
import { dur, hm, lateLook } from "../../core/time.ts";
import { isRide, lateBy, trackInline } from "../../core/transport.ts";
import { firstRide, isCancelled, leaveText, longWait, notChecked } from "../../core/trip.ts";
import { Button } from "../../ui/Button.tsx";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { LineBadge, PlatformSign, Tag } from "../../ui/signs.tsx";
import { useT } from "../../ui/T.tsx";
import { useTick } from "../../ui/Ticking.tsx";
import { ribbonOf, type Axis } from "./axis.ts";
import { urgency, type TripTag } from "./list.ts";
import { tellStation } from "./tellStation.ts";
import css from "./results.module.css";

/** enter: it slides in as the n-th new row; -1: it was here before. */
function Item({ enter, className, children }: { enter: number; className?: string; children: ReactNode }) {
  const [n, setN] = useState(enter); // later drawings don't cut the movement short
  const done = (e: AnimationEvent) => { if (/rib/.test(e.animationName) || !e.currentTarget.querySelector("[data-rib]")) setN(-1); }; // the ribbon takes longest
  return <li className={cx(className, n >= 0 && "in")} style={n >= 0 ? { "--i": n } as CSSProperties : undefined} onAnimationEnd={n >= 0 ? done : undefined}>{children}</li>;
}

const Gone = ({ children }: { children: ReactNode }) => <strong className={css.gonetag}><Icon name="alert" size={18} />{children}</strong>;
const Line = ({ of }: { of: CancelledDeparture | HereDeparture }) => <span className={css.lines}><LineBadge line={of.line} mode={of.mode} /><span className={css.to}>{short(towards(of))}</span></span>;

/** A train that doesn't run today, in its place between the others. Nothing to tap. */
export function GoneRow({ dep, enter }: { dep: CancelledDeparture; enter: number }) {
  const t = useT();
  return <Item enter={enter} className={css.gonerow}><b className={css.time}>{hm(dep.planned)}</b><span className={css.main}><Line of={dep} /></span><Gone>{t("cancelled")}</Gone></Item>;
}

/** Due now, or just gone by the timetable: you can see whether it's there, the app can't. */
export function HereRow({ dep, onBoard }: { dep: HereDeparture; onBoard: () => void }) {
  const t = useT(), track = trackInline(dep);
  return (
    <li className={css.hererow}>
      <b className={css.time}>{hm(dep.dep)}</b>
      <span className={css.main}><Line of={dep} /><small>{t(dep.realTime ? "ah.leaving" : "ah.here")}{track && `, ${track}`}</small></span>
      <Button className={css.on} onClick={onBoard}>{t("b.imOn")}</Button>
    </li>
  );
}

/** "go in 6 min". day: a time on the day that is written above the list already. */
function Go({ trip, day }: { trip: Trip; day: Iso }) {
  const text = useTick(() => leaveText(trip, day)), look = useTick(() => urgency(trip));
  return <span className={cx(css.go, look && css[look])}>{text}</span>;
}

/** i: its number in the store. first: the one to take now. */
export interface TripRowProps { trip: Trip; i: number; axis: Axis; day: Iso; first: boolean; tags: TripTag[]; enter: number; onOpen: () => void }
export function TripRow({ trip, i, axis, day, first, tags, enter, onOpen }: TripRowProps) {
  const t = useT(), ride = firstRide(trip), rides = trip.legs.filter(isRide), off = isCancelled(trip), wait = off ? null : longWait(trip);
  const late = off ? 0 : lateBy(ride), look = lateLook(late), why = rides.find((l) => l.cancelled);
  const tell = () => tellStation(trip), quiet = () => tellStation(null);
  return (
    <Item enter={enter}>
      <button type="button" className={cx(css.con, off && css.off, first && css.first)} data-i={i} onClick={onOpen} onPointerEnter={tell} onPointerLeave={quiet} onFocus={tell} onBlur={quiet}>
        <span className={css.top}>
          <span className={css.dep}>
            <span className="sr">{t("rs.dep")} </span><b data-time className={cx(look === "late" && "late")}>{hm(off ? ride.depPlanned || ride.dep : ride.dep)}</b>
            {look === "late" ? <em><s className="was">{hm(ride.depPlanned)}</s> <span className="late">+{late}</span></em>
              : look === "few" ? <em className="few">+{late}</em>
              : !off && ride.realTime && trip.checked !== false && <em className="ontime">{t("ontime")}</em>}
          </span>
          <span><span className="sr"> {t("arr")} </span><b data-time>{hm(trip.end)}</b></span>
        </span>
        <span className={css.rib} data-rib aria-hidden="true"><span>
          {ribbonOf(trip, axis).map((p, n) => <i key={n} className={css[p.is]} style={{ left: `${p.left.toFixed(2)}%`, width: `${p.width.toFixed(2)}%`, "--c": p.color } as CSSProperties} />)}
        </span></span>
        <span className={css.low}>
          <span className={css.lines}>{rides.length ? rides.map((l, n) => <span key={n} className={cx(l.cancelled && "gone")}><LineBadge line={l.line} mode={l.mode} className={css.line} /></span>) : <><Icon name="walk" size={20} /> {t("kind.walk")}</>}</span>{" "}
          {off ? <Gone>{why ? t("live.cancelled", { line: why.line }) : t("cancelled")}</Gone> : <>
            <span className={css.facts}><span>{dur(trip.minutes)}</span> <span>{changesText(trip.transfers)}</span></span>{" "}
            {ride.track && <span className={css.plat}><PlatformSign ride={ride} /></span>}{" "}
            {tags.map((x) => <Tag key={x.k} look={x.look}>{t(x.k, x.v)}</Tag>)}{" "}
            <span className={css.foot}>{notChecked(trip) && <small>{t("unchecked")}</small>} <Go trip={trip} day={day} /></span>
          </>}
        </span>
        {wait && <small className={css.wait}><Icon name="clock" size={18} />{t("rs.wait", { time: dur(wait.minutes), stop: short(wait.at).replace(/,? (Bahnhof|Bf)$/, "") })}</small>}
      </button>
    </Item>
  );
}
