// Everything before you sit in it: at home, on the way, waiting, platform changed, boarding, "are you on it?".

import type { ReactNode } from "react";
import type { Ride, Split } from "../../../../../shared/contracts.ts";
import { short } from "../../../core/format.ts";
import { hm } from "../../../core/time.ts";
import { PACES } from "../../../core/pace.ts";
import { stopWord, stopWordInline, trackInline, trackText } from "../../../core/transport.ts";
import { Fill } from "../../../ui/Fill.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { T, useT } from "../../../ui/T.tsx";
import type { BoardOf, SpotLine, WayLine } from "../../ride/index.ts";
import { Act, Acts, Departing, Fact, Label, Main, PlatformOf, Sign, Strip, UntilFact } from "./parts.tsx";
import css from "./board.module.css";

/** "Platform 6", or the stop when nobody knows the platform. */
const Place = ({ ride }: { ride: Ride }) => <strong>{ride.track ? `${stopWord(ride)} ${trackText(ride.track)}` : ride.from}</strong>;

/** This train is divided on the way, and part of it goes somewhere else. */
export const SplitStrip = ({ split }: { split: Split | null }) => split && <Strip icon="split" look={["warn", "split"]}><T k="b.split" v={{ at: short(split.at), to: short(split.to) }} /></Strip>;

export const Leave = ({ b }: { b: BoardOf<"leave"> }) => (
  <>
    <Departing ride={b.ride} />
    <Main><UntilFact until={b.until} leaving /><PlatformOf ride={b.ride} /></Main>
    <Strip icon="walk"><T k="b.walkTo" v={{ stop: b.walk.stop, n: b.walk.minutes }} /></Strip>
  </>
);

function Way({ way, ride }: { way: WayLine; ride: Ride }) {
  const t = useT();
  if (way.is === "stop") return <Strip icon="walk">{way.stop}</Strip>;
  if (way.is === "noGps") return <Strip icon="walk"><Fill k="b.noGps" v={{ place: <strong>{trackInline(ride) || ride.from}</strong> }} /></Strip>;
  if (way.is === "place") return <Strip icon="walk"><Place ride={ride} /></Strip>;
  const toGo = t("b.toGo", { m: way.meters, stop: way.stop });
  if (way.is === "toGo") return <Strip icon="walk">{toGo}</Strip>;
  const pace = PACES[way.i]!;
  return <Strip icon={pace.icon} look={way.i >= 2 ? ["warn"] : []}><strong>{t(`pace.${pace.key}`)}</strong> {toGo}</Strip>;
}
export const Heading = ({ b }: { b: BoardOf<"heading"> }) => (
  <>
    <Departing ride={b.ride} />
    <Main><UntilFact until={b.until} /><PlatformOf ride={b.ride} /></Main>
    <Way way={b.way} ride={b.ride} />
  </>
);

/** GPS can't tell two platforms apart: at a station never "right place", only what to check. */
function Spot({ spot, ride }: { spot: SpotLine; ride: Ride }) {
  const t = useT(), track = trackText(ride.track);
  if (spot.is === "ahead") return <Strip icon="walk">{spot.meters == null ? <Place ride={ride} /> : <Fill k="b.ahead" v={{ place: <Place ride={ride} />, m: spot.meters }} />}</Strip>;
  if (spot.is === "getOn") return <Strip icon="go" look={["warn"]}><strong>{t("b.getOn")}</strong></Strip>;
  if (spot.is === "road") return <Strip icon="check">{t("b.rightStop", { to: spot.to })}</Strip>;
  return <Strip icon="pin">{t("al.sayStation")} {track ? <Fill k="al.checkTrack" v={{ track: <strong>{track}</strong> }} /> : t("al.checkSign")}</Strip>;
}
export const Waiting = ({ b }: { b: BoardOf<"waiting"> }) => (
  <>
    <Departing ride={b.ride} />
    <Main><UntilFact until={b.until} /><PlatformOf ride={b.ride} /></Main>
    <Spot spot={b.spot} ride={b.ride} />
    <SplitStrip split={b.split} />
  </>
);

/** Your train leaves from somewhere else now. Stays until you say you're there, or you're on the train. */
export function Moved({ b }: { b: BoardOf<"moved"> }) {
  const t = useT(), word = stopWord(b.ride);
  return (
    <>
      <Departing ride={b.ride} />
      <Label big>{t("al.moved", { word: stopWordInline(b.ride), to: b.to, from: b.from })}</Label>
      <div className={css.signs}>
        <Sign word={word} value={b.from} className={css.old} />
        <Icon name="go" size={34} className={css.arrow} />
        <Sign word={word} value={b.to} className={css.fresh} />
        <UntilFact until={b.until} />
      </div>
      <Acts><Act send="there">{t("al.there")}</Act>{b.leaving && <Act send="aboard" ghost>{t("b.imOn")}</Act>}</Acts>
    </>
  );
}

export function Boarding({ b }: { b: BoardOf<"boarding"> }) {
  const t = useT();
  return (
    <>
      <Departing ride={b.ride} />
      <Main><Fact big={t("b.now")}>{t("b.boardNow")}</Fact><PlatformOf ride={b.ride} /></Main>
      <Acts><Act send="aboard">{t("b.imOn")}</Act></Acts>
    </>
  );
}

const Track = ({ ride }: { ride: Ride }) => <>{stopWord(ride)} <strong>{trackText(ride.track)}</strong></>;
export function Ask({ b }: { b: BoardOf<"ask"> }) {
  const t = useT(), late: ReactNode = b.late ? t("b.lateNow", { n: b.late, time: hm(b.ride.dep) }) : t("b.mayBeLate");
  return (
    <>
      <Departing ride={b.ride} />
      <Label big>{t("b.areYouOn", { line: b.ride.line })}</Label>
      <Acts two><Act send="aboard">{t("b.yesOn")}</Act><Act send="missed" ghost>{t("b.noMissed")}</Act></Acts>
      <Strip icon="clock">{b.ride.track && <><Track ride={b.ride} /> · </>}{late}</Strip>
    </>
  );
}
/** "No" to "Are you on it?" at the stop, and nobody knows where it is. */
export function Waits({ b }: { b: BoardOf<"waits"> }) {
  const t = useT();
  return (
    <>
      <Departing ride={b.ride} />
      <Label big>{t("b.waits", { line: b.ride.line })}</Label>
      <Acts two><Act send="aboard">{t("b.imOn")}</Act><Act send="gone" ghost>{t("b.gone")}</Act></Acts>
      {b.ride.track && <Strip icon="pin"><Track ride={b.ride} /></Strip>}
    </>
  );
}
