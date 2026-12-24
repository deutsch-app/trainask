// You're in it: how many stops, get ready with the change that comes next, get off.

import { useMemo, type CSSProperties, type ReactNode } from "react";
import type { Ride } from "../../../../../shared/contracts.ts";
import { short, towards } from "../../../core/format.ts";
import { hm } from "../../../core/time.ts";
import { stopWord, stopWordInline, trackMoved, trackText } from "../../../core/transport.ts";
import { Breakable } from "../../../ui/Breakable.tsx";
import { cx } from "../../../ui/cx.ts";
import { Fill } from "../../../ui/Fill.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { LineBadge } from "../../../ui/signs.tsx";
import { T, useT } from "../../../ui/T.tsx";
import { Flaps } from "../../../ui/Ticking.tsx";
import { openAid } from "../../aid/index.ts";
import { rideEngine, type BoardOf, type ChanceView, type ChangeView, type Question } from "../../ride/index.ts";
import { StopStrip, type StripStop } from "../../station/index.ts";
import { SplitStrip } from "./Before.tsx";
import { Act, Acts, Arriving, Fact, Label, Main, Words, Sign, StopName, Strip } from "./parts.tsx";
import css from "./board.module.css";

/** Every stop of your ride with the best known times: where you got on, those in between, yours. */
const calls = (ride: Ride): StripStop[] => [
  { name: ride.from, arr: null, dep: ride.dep },
  ...ride.stops.filter((s) => !s.cancelled && s.time).map((s) => ({ name: s.name, arr: s.time, dep: s.time })),
  { name: ride.to, arr: ride.arr, dep: null, yours: true },
];
function Belt({ ride, stops, of }: { ride: Ride; stops: number; of: number }) {
  const t = useT(), list = useMemo(() => calls(ride), [ride]);
  return <div className={css.belt} role="img" aria-label={t("b.progress", { a: of - stops, b: of })}><StopStrip ride={ride} stops={list} /></div>;
}
const Late = ({ ride }: { ride: Ride }) => { const t = useT(); return ride.measured ? <p className={css.gps}><Icon name="pin" size={18} />{t("ms.late", { n: ride.measured })}</p> : null; };

/** What the app isn't sure about, as a friendly question. */
function Asked({ question, line }: { question: Question; line: string }) {
  const t = useT();
  if (!question) return null;
  if (question.is === "offRoute") return <Strip icon="alert" look={["warn"]}>{t("b.offRoute")}</Strip>;
  const doubt = question.is === "doubt";
  return (
    <>
      <Label>{doubt ? t(question.stop ? "ms.skipped" : "ms.early", { line, stop: question.stop }) : t("b.areYouOn", { line })}</Label>
      <Acts two slim>
        <Act send="aboard">{t("b.yesOn")}</Act>
        {doubt ? <Act send="aid" ghost onClick={() => { rideEngine.send("awake"); openAid("which"); }}>{t("al.notMine")}</Act> : <Act send="missed" ghost>{t("b.noMissed")}</Act>}
      </Acts>
    </>
  );
}
/** On the way there: what may still stand at your change. */
const ChanceStrip = ({ chance: c }: { chance: ChanceView | null }) => c && (
  <Strip icon="swap"><Fill k={c.live ? "ah.ride" : "ah.maybe"} v={{ stop: short(c.stop), line: <LineBadge line={c.line} mode={c.mode} />, time: hm(c.dep) }} /></Strip>
);
/** Buses only stop if someone wants to get off. */
const PressStop = ({ show }: { show: boolean }) => show && <Strip icon="bell" look={["stop"]}><T k="b.pressStop" /></Strip>;

export function Onboard({ b }: { b: BoardOf<"onboard"> }) {
  const t = useT(), { ride } = b;
  return (
    <>
      <Arriving ride={ride} />
      <Main>
        <Fact big={b.stops} unit={t("b.stops", { n: b.stops })}><Fill k="b.getOffAt" v={{ stop: <strong lang="de"><Breakable name={ride.to} /></strong> }} /></Fact>
        <Sign word="min" value={String(b.minutes)} />
      </Main>
      <Belt ride={ride} stops={b.stops} of={b.of} />
      <Late ride={ride} />
      {b.question ? <Asked question={b.question} line={ride.line} />
        : b.next ? <Strip icon="go">{t("b.next")} <strong>{b.next.name}</strong> {hm(b.next.time)}</Strip>
        : b.minutes > 5 ? <Strip icon="exit"><strong>{t("b.nextIn", { n: b.minutes })}</strong></Strip>
        : <Strip icon="exit" look={["warn"]}><strong>{t("b.nextIsYours")}</strong></Strip>}
      <SplitStrip split={b.split} />
      <ChanceStrip chance={b.chance} />
    </>
  );
}

const Cell = ({ big, unit, className, children }: { big: ReactNode; unit?: string; className?: string; children: ReactNode }) => <div className={className}><dd>{big}{unit && <small> {unit}</small>}</dd><dt>{children}</dt></div>;
/** The change after this ride, before you get there: platform, minutes, metres, floors, pace. */
function ChangeCard({ change }: { change: ChangeView | null }) {
  const t = useT();
  if (!change) return <Strip icon="flag">{t("b.lastRide")}</Strip>;
  const { ride, pace, minutes, meters, risk } = change, track = trackText(ride.track);
  return (
    <div className={css.card} data-strip="stop">
      <p className={css.then}><span>{t("b.then")}</span><LineBadge line={ride.line} mode={ride.mode} /><b>{hm(ride.dep)}</b><span className={css.way}>{short(towards(ride))}</span></p>
      <dl className={css.facts}>
        <Cell big={track || "?"} className={css.white}>{stopWord(ride)}{track && trackMoved(ride) && <> <em>{t("new")}</em></>}</Cell>
        <Cell big={minutes} unit="min">{t("al.time")}</Cell>
        <Cell big={`~${meters}`} unit="m">{t("al.way")}</Cell>
        {pace.floors > 0 && <Cell big={pace.floors}>{t(pace.floors === 1 ? "al.floor" : "al.floors")}</Cell>}
      </dl>
      <p className={cx(css.pace, pace.i > 1 && css.hurry)} data-tip><Icon name={risk ? "alert" : pace.icon} size={22} /><span>{risk ? t("ms.atRisk", { line: ride.line }) : <><b>{t(`pace.${pace.key}`)}</b>{!track && `. ${t("al.checkSign")}`}</>}</span></p>
    </div>
  );
}
/** Your stop is a few minutes away: a calm countdown and what comes after it. */
export function Ready({ b }: { b: BoardOf<"ready"> }) {
  const t = useT(), { ride } = b;
  return (
    <>
      <Arriving ride={ride} />
      <div className={css.hero}>
        <div className={css.ring}><i /><i style={{ "--wait": "2s" } as CSSProperties} /><b className={cx(b.minutes < 1 && css.word)}><Flaps text={b.minutes > 0 ? String(b.minutes) : t("b.now")} /></b>{b.minutes > 0 && <span>min</span>}</div>
        <div className={css.what}><p className={css.getready}>{t("al.ready")}</p><StopName name={short(ride.to)} /><Late ride={ride} /></div>
      </div>
      <Asked question={b.question} line={ride.line} />
      <PressStop show={b.pressStop} />
      <SplitStrip split={b.split} />
      <ChangeCard change={b.change} />
      <ChanceStrip chance={b.chance} />
    </>
  );
}

/** The next ride in one line, when you have to look for it now. */
function Then({ ride }: { ride: Ride }) {
  const t = useT(), track = trackText(ride.track);
  return (
    <Strip icon="swap">
      {t("b.then")} <LineBadge line={ride.line} mode={ride.mode} /> <strong>{hm(ride.dep)}</strong>
      {track ? <>, {stopWordInline(ride)} <strong>{track}</strong>{trackMoved(ride) && ` (${t("new")})`}</> : ` ${short(towards(ride))}`}
    </Strip>
  );
}
export function Alight({ b }: { b: BoardOf<"alight"> }) {
  const t = useT();
  return (
    <>
      <div className={css.top}><LineBadge line={b.ride.line} mode={b.ride.mode} /><span className={css.to}>{b.minutes > 0 ? t("b.inMin", { n: b.minutes }) : t("b.now")}</span></div>
      <Main><div className={css.fact}><Label big>{t("b.getOff")}</Label><StopName name={b.ride.to} /></div></Main>
      <Asked question={b.question} line={b.ride.line} />
      <PressStop show={b.pressStop} />
      {b.trouble ? <Strip icon="alert"><Words say={b.trouble} /></Strip> : b.then ? <Then ride={b.then} /> : <Strip icon="flag">{t("b.lastRide")}</Strip>}
      <ChanceStrip chance={b.chance} />
    </>
  );
}
