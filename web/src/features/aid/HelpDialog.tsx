// The help sheet: where you are, a German sentence to show someone, emergency numbers. Works without internet.
// It shows the moment you opened it and stays like that, so nothing moves while you point at it.

import { useEffect, useState, type ReactNode } from "react";
import type { Trip } from "../../../../shared/contracts.ts";
import { liveTrip, useRide } from "../../app/stores/ride.ts";
import { short, towards } from "../../core/format.ts";
import { hm } from "../../core/time.ts";
import { isRide, stopWord, trackText } from "../../core/transport.ts";
import { goalName } from "../../core/trip.ts";
import type { Where } from "../../core/where.ts";
import { Breakable } from "../../ui/Breakable.tsx";
import { Button } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { Fill } from "../../ui/Fill.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { LineBadge } from "../../ui/signs.tsx";
import { useLang, useT } from "../../ui/T.tsx";
import { useRideInfo } from "../ride/index.ts";
import { BEFORE, canSpeak, questions, quiet, RIDING, sentence, speak, type Question } from "./help.ts";
import { closeAid } from "./open.ts";
import css from "./aid.module.css";

const ICONS: Record<Question, IconName> = { right: "check", where: "pin", off: "exit", help: "help" };
const Phone = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 3H5a2 2 0 0 0-2 2.200A17 17 0 0 0 18.800 21a2 2 0 0 0 2.200-2v-2.500l-4.500-2-2 2.200a13 13 0 0 1-7.200-7.200l2.200-2z" /></svg>;

const rideNow = (trip: Trip, where: Where | null) => {
  const leg = where && where.state !== "done" ? trip.legs[where.li] : null;
  return leg && isRide(leg) ? leg : null;
};
/** Where you are, as facts from the timetable: which train and which stop next, or where you wait. */
export function WhereYouAre({ trip, where }: { trip: Trip; where: Where | null }) {
  const ride = rideNow(trip, where), now = where?.state, bold = (x: string): ReactNode => <b>{short(x)}</b>;
  const next = where?.next ?? (ride && { name: ride.to, time: ride.arr });
  return (
    <>
      {ride && <p className={css.ride}><Fill k="hc.ride" v={{ line: <LineBadge line={ride.line} mode={ride.mode} />, way: <Breakable name={short(towards(ride))} /> }} /></p>}
      {ride && now && RIDING.includes(now) && next && <p><Fill k="hc.next" v={{ stop: bold(next.name), time: hm(next.time) }} /></p>}
      {ride && now && BEFORE.includes(now) && <p><Fill k={now === "heading" ? "hc.from" : "hc.at"} v={{ stop: bold(ride.from), time: hm(ride.dep) }} />{ride.track && `, ${stopWord(ride)} ${trackText(ride.track)}`}</p>}
      <p><Fill k="hc.dest" v={{ to: bold(goalName(trip.legs.at(-1)!)) }} /></p>
    </>
  );
}
/** The trip as it is this moment, with the delay your phone measured. */
const snapshot = () => ({ where: useRide.getState().where, trip: useRideInfo.getState().view?.trip ?? liveTrip() });

export function HelpDialog() {
  const t = useT(), lang = useLang(), [card, setCard] = useState<Question | null>(null), [{ trip, where }] = useState(snapshot);
  useEffect(() => quiet, []);
  if (!trip) return null;
  const ride = rideNow(trip, where), text = card && sentence(card, ride);
  return (
    <Dialog title={t(card ? "hc.ask" : "hc.title")} onClose={closeAid}>
      {text ? (
        <>
          <div className={css.card}><p lang="de">{text}</p>{lang !== "de" && <small>{t(`hc.mean.${card!}`)}</small>}</div>
          <div className={css.two}>
            <Button icon="back" onClick={() => { quiet(); setCard(null); }}>{t("hc.back")}</Button>
            {canSpeak() && <Button icon="speak" onClick={() => speak(text)}>{t("hc.speak")}</Button>}
          </div>
        </>
      ) : (
        <>
          <section className={css.where}><h3>{t("hc.where")}</h3><WhereYouAre trip={trip} where={where} /></section>
          <h3>{t("hc.ask")}</h3>
          <p className={css.sub}>{t("hc.askSub")}</p>
          <div className={css.list}>
            {questions(ride, where?.state).map((what) => <button key={what} type="button" className={css.row} onClick={() => setCard(what)}><Icon name={ICONS[what]} size={22} /><span>{t(`hc.mean.${what}`)}</span><Icon name="right" size={20} /></button>)}
          </div>
          <h3>{t("hc.sos")}</h3>
          <div className={css.list}>{(["112", "110"] as const).map((number) => <a key={number} className={css.row} href={`tel:${number}`}><Phone /><span>{t(`hc.${number}`)}</span></a>)}</div>
        </>
      )}
    </Dialog>
  );
}
