// The pieces every board is made of: top line, big number, platform sign, a line of text, big buttons.

import { Fragment, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Iso, Ride } from "../../../../../shared/contracts.ts";
import { short, towards } from "../../../core/format.ts";
import { hm, lateLook, mins } from "../../../core/time.ts";
import { stopWord, trackMoved, trackText } from "../../../core/transport.ts";
import { cx } from "../../../ui/cx.ts";
import { Icon, type IconName } from "../../../ui/Icon.tsx";
import { LineBadge } from "../../../ui/signs.tsx";
import { T, useT } from "../../../ui/T.tsx";
import { Flaps } from "../../../ui/Ticking.tsx";
import { rideEngine, type RideCommand, type Say, type Until } from "../../ride/index.ts";
import css from "./board.module.css";

type Vehicle = Pick<Ride, "line" | "mode" | "headsign" | "tripId"> & Partial<Pick<Ride, "last" | "to">>;

/** "Frankfurt(Main)Hbf" has no place to break: it gets one at each bracket, else the narrow line would cut it off. */
export const Breakable = ({ name }: { name: string }) => <>{name.split(/(?=\()|(?<=\))/).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>)}</>;

/** Line sign, direction, and on the right a time. */
export const Top = ({ ride, children }: { ride: Vehicle; children?: ReactNode }) => (
  <div className={css.top}><LineBadge line={ride.line} mode={ride.mode} /><span className={css.to} lang="de"><Breakable name={short(towards(ride))} /></span>{children && <span className={css.time}>{children}</span>}</div>
);

/** The real time; when late, the planned one small and crossed out above it. A new time of the same ride lights up once: red later, green earlier. */
export function RealTime({ at, planned, before }: { at: Iso; planned: Iso; before?: ReactNode }) {
  const late = planned ? mins(planned, at) : 0, el = useRef<HTMLSpanElement>(null), was = useRef(at);
  useLayoutEffect(() => {
    const from = was.current;
    was.current = at;
    if (!el.current || hm(from) === hm(at)) return;
    const look = Date.parse(at) > Date.parse(from) ? css.later : css.earlier;
    el.current.classList.remove(css.later!, css.earlier!);
    void el.current.offsetWidth; // the same light twice in a row has to start again
    el.current.classList.add(look!);
  }, [at]);
  return <>{late > 0 && <s className="was">{hm(planned)}</s>} {before}<span ref={el} className={cx(css.real, late > 0 && css[lateLook(late)])}><Flaps text={hm(at)} /></span></>;
}
/** The top line with its departure or its arrival. The key: another ride starts without a flip or a light. */
export const Departing = ({ ride }: { ride: Pick<Ride, "dep" | "depPlanned"> & Vehicle }) => <Top ride={ride}><RealTime key={ride.tripId} at={ride.dep} planned={ride.depPlanned} /></Top>;
export function Arriving({ ride }: { ride: Ride }) {
  const t = useT();
  return <Top ride={ride}><RealTime key={ride.tripId} at={ride.arr} planned={ride.arrPlanned} before={`${t("arr")} `} /></Top>;
}

export const Main = ({ children }: { children: ReactNode }) => <div className={css.main}>{children}</div>;
export const Fact = ({ big, unit, children }: { big: string | number; unit?: string; children: ReactNode }) => (
  <div className={css.fact}><p className={css.num}><b><Flaps text={String(big)} /></b>{unit && <span>{unit}</span>}</p><p className={css.label}>{children}</p></div>
);
/** Minutes left as a big number, or the clock time when it's more than an hour. leaving: until you have to go, not until it leaves. */
export function UntilFact({ until, leaving }: { until: Until; leaving?: boolean }) {
  const t = useT();
  if (until.is === "at") return <Fact big={hm(until.at)}>{t(leaving ? "b.leaveAt" : "b.leavesAt")}</Fact>;
  if (until.is === "now") return <Fact big={t("b.now")}>{t(leaving ? "b.leaveAt" : "b.leaving")}</Fact>;
  return <Fact big={until.n} unit="min">{t(leaving ? "b.leaveIn" : "b.untilLeaves")}</Fact>;
}

/** A white sign: "platform 7", or any other word and number. */
export const Sign = ({ word, value, note, className }: { word: string; value: string; note?: string | false; className?: string }) => (
  <div className={cx(css.sign, className)}><small>{word}</small><b><Flaps text={value} /></b>{note && <small className={css.new}>{note}</small>}</div>
);
/** Where it leaves from. Nothing if nobody knows it. */
export function PlatformOf({ ride }: { ride: Pick<Ride, "mode" | "track"> & { trackPlanned?: string } }) {
  const t = useT(), track = trackText(ride.track);
  return track ? <Sign word={stopWord(ride)} value={track} note={trackMoved(ride) && t("new")} /> : null;
}

export type StripLook = "warn" | "stop" | "split";
/** One line over the whole width: what to know or to do now. */
export const Strip = ({ icon, look = [], children }: { icon: IconName; look?: StripLook[]; children: ReactNode }) => <p className={cx(css.strip, ...look.map((x) => css[x]))} data-strip={look.join(" ")}><Icon name={icon} size={22} /><span>{children}</span></p>;
export const Label = ({ big, children }: { big?: boolean; children: ReactNode }) => <p className={cx(css.label, big && css.big)}>{children}</p>;
/** The stop in big letters. Long German words get smaller letters and a hyphen, never a cut in the middle. */
export const StopName = ({ name }: { name: string }) => <p className={cx(css.stopname, /[^\s-]{13}/.test(name) && css.long)} lang="de">{name}</p>;
export const Words = ({ say }: { say: Say | string }) => (typeof say === "string" ? <>{say}</> : <T {...say} />);

/** One, or two next to each other (the likely one is wider). slim: below other things. stick: has to be seen without scrolling. */
export const Acts = ({ two, slim, stick, children }: { two?: boolean; slim?: boolean; stick?: boolean; children: ReactNode }) => <div className={cx(css.acts, two && css.two, slim && css.slim, stick && css.stick)}>{children}</div>;
/** A big button that answers the engine, or does something of its own. */
export const Act = ({ send, ghost, onClick, children }: { send: RideCommand | "end" | "aid"; ghost?: boolean; onClick?: () => void; children: ReactNode }) => (
  <button type="button" className={cx(css.act, ghost ? css.ghost : css.yellow)} data-do={send} onClick={onClick ?? (() => { if (send !== "end" && send !== "aid") rideEngine.send(send); })}>{children}</button>
);
