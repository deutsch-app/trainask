// It didn't work out: hardly possible, cancelled, missed, past your stop. What it costs comes first, then the way on.
// And the late one as a chance: catch up with it, and "is it still there?".

import type { ReactNode } from "react";
import type { Ride } from "../../../../../shared/contracts.ts";
import { liveTrip } from "../../../app/stores/ride.ts";
import { short, towards } from "../../../core/format.ts";
import { hm } from "../../../core/time.ts";
import { trackInline, stopWordInline, trackText } from "../../../core/transport.ts";
import { Fill } from "../../../ui/Fill.tsx";
import { LineBadge } from "../../../ui/signs.tsx";
import { useT } from "../../../ui/T.tsx";
import { boardVehicle } from "../../aid/index.ts";
import { rideEngine, type BoardOf, type Cost, type OtherView } from "../../ride/index.ts";
import { Act, Acts, Departing, Label, Main, PlatformOf, Words, Strip, Top } from "./parts.tsx";
import css from "./board.module.css";

/** What the way round costs you, first and big; what happened right below it. */
function Lead({ cost, children }: { cost: Cost; children: ReactNode }) {
  const t = useT();
  if (!cost) return <Label big>{children}</Label>;
  return <><p className={css.cost}>{cost.is === "arrives" ? t("b.arrives", { time: hm(cost.at) }) : t(cost.much ? "fin.costMore" : "fin.cost", { n: cost.n })}</p><Label>{children}</Label></>;
}
const Line = ({ ride, place, below }: { ride: Ride; place: string; below: string }) => {
  const track = trackInline(ride);
  return <div className={css.alt}><LineBadge line={ride.line} mode={ride.mode} /><span><b>{hm(ride.dep)}</b> {place}{track && `, ${track}`}<small>{below}</small></span></div>;
};
/** "Take the RE60 at 15:12". */
function Other({ other }: { other: OtherView }) {
  const t = useT();
  if (other.is === "loading") return <Strip icon="clock">{t("b.searching")}</Strip>;
  if (other.is === "none") return <>{other.why && <Strip icon="alert"><Words say={other.why} /></Strip>}<Acts><Act send="alt">{t("b.findOther")}</Act></Acts></>;
  return <><Line ride={other.ride} place={other.ride.from} below={t("b.arrives", { time: hm(other.end) })} /><Acts><Act send="take">{t("b.take", { line: other.ride.line, time: hm(other.ride.dep) })}</Act></Acts></>;
}

/** Running after it only hurts: say so, and show the way that works. */
export function Calm({ b }: { b: BoardOf<"calm"> }) {
  const t = useT();
  return (
    <>
      <Departing ride={b.ride} />
      <Lead cost={b.cost}>{t(b.needsRun ? "run.calmWalk" : "run.calm", { line: b.ride.line })}</Lead>
      <Other other={b.other} />
      {!b.needsRun && <p className={css.gps}>{t("b.mayBeLate")}</p>}
      {b.canTry && <Acts><Act send="run-try" ghost>{t("run.try")}</Act></Acts>}
    </>
  );
}
export function Broken({ b }: { b: BoardOf<"broken"> }) {
  const t = useT(), { stay, first } = b;
  return (
    <>
      <Top ride={b.ride}><s>{hm(b.ride.depPlanned || b.ride.dep)}</s></Top>
      <Lead cost={b.cost}><Words say={b.why} /></Lead>
      {stay ? <Strip icon="train">{t("b.stay", { stop: stay.to, time: hm(stay.arr) })}</Strip>
        : first && <Strip icon="walk"><Fill k="b.first" v={{ line: <LineBadge line={first.line} mode={first.mode} />, time: hm(first.dep) }} />{first.track && <>, {stopWordInline(first)} <strong>{trackText(first.track)}</strong></>}</Strip>}
      <Other other={b.other} />
    </>
  );
}
export function Missed({ b }: { b: BoardOf<"missed"> }) {
  const t = useT();
  return (
    <>
      <Departing ride={b.ride} />
      <Lead cost={b.cost}>{t(b.early ? "b.leftEarly" : "b.missed", { line: b.ride.line })}</Lead>
      <Other other={b.other} />
      <Acts><Act send="aboard" ghost>{t("b.imOnIt")}</Act></Acts>
    </>
  );
}
export function Past({ b }: { b: BoardOf<"past"> }) {
  const t = useT();
  return <><Top ride={b.ride} /><Lead cost={b.cost}>{t("b.past", { stop: b.ride.to })}</Lead><Other other={b.other} /></>;
}

/** "If not: 4 at 12:12, arrives 12:28" */
const Safe = ({ ride, end, track }: { ride: Ride; end: string; track?: boolean }) => (
  <Strip icon="clock"><Fill k="ah.safe" v={{ line: <LineBadge line={ride.line} mode={ride.mode} />, time: hm(ride.dep), end: hm(end) }} />{track && ride.track && `, ${trackInline(ride)}`}</Strip>
);
/** "Catch up with the 8?": the bus that overtakes it, what you get there, and what happens if it's gone. */
export function CatchUp({ b }: { b: BoardOf<"catchUp"> }) {
  const t = useT(), c = b.chance;
  return (
    <div className={css.tight}>
      <Departing ride={b.ride} />
      <Label big>{t("ah.title", { line: b.ride.line })}</Label>
      <Line ride={b.bus} place={short(towards(b.bus))} below={t(c.live ? "ah.then" : "ah.maybe", { stop: short(c.stop), line: c.line, time: hm(c.dep) })} />
      <Acts stick><Act send="ahead">{t("b.take", { line: b.bus.line, time: hm(b.bus.dep) })}</Act></Acts>
      <Safe ride={b.safe} end={b.end} />
      {b.wait && <Acts><Act send="take" ghost>{t("ah.wait", { line: b.wait.line, time: hm(b.wait.dep) })}</Act></Acts>}
      <Acts><Act send="aboard" ghost>{t("b.imOnIt")}</Act></Acts>
    </div>
  );
}
/** "Yes, I'm on": the rest is planned again from that vehicle. */
function caught() {
  const c = liveTrip()?.chance;
  rideEngine.send("awake");
  if (c) void boardVehicle({ ...c, planned: c.depPlanned }, undefined, { inside: true });
}
/** You've arrived at the change: is it there? The safe ride is one line below. */
export function Look({ b }: { b: BoardOf<"look"> }) {
  const t = useT(), { ride } = b, time = hm(ride.dep);
  return (
    <div className={css.tight}>
      <Departing ride={ride} />
      <Main>
        <p className={css.big}>{t(b.coming ? "ah.comes" : "ah.look", { line: ride.line, time })}
          {b.inside && <small className={css.due}><Fill k="ah.out" v={{ stop: <span lang="de">{short(b.inside.to)}</span> }} /></small>}
          {!ride.live && <small className={css.due}>{t("ah.due", { time })}</small>}
        </p>
        <PlatformOf ride={ride} />
      </Main>
      <Acts two stick><Act send="aid" onClick={caught}>{t("b.yesOn")}</Act><Act send="notthere" ghost>{t("ah.no")}</Act></Acts>
      {b.other ? <Other other={b.other} /> : <Safe ride={b.safe} end={b.end} track />}
    </div>
  );
}
