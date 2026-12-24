import type { StationKind } from "../../../../shared/contracts.ts";
import { hm } from "../../core/time.ts";
import { trackText } from "../../core/transport.ts";
import { Button } from "../../ui/Button.tsx";
import { cx } from "../../ui/cx.ts";
import { useT } from "../../ui/T.tsx";
import { openVehicle } from "../vehicle/index.ts";
import { toggleAll } from "./engine.ts";
import { Lane } from "./Lane.tsx";
import type { FreeView, LaneView, Picture } from "./picture.ts";
import { useStation } from "./store.ts";
import css from "./station.module.css";

/** Free platforms: one strip instead of a row each. */
function Free({ list, kind, stop }: { list: FreeView[]; kind: StationKind; stop: string }) {
  const t = useT(), word = t(kind === "rail" ? "st.track" : "st.stop");
  return (
    <div className={css.free}>
      <b aria-hidden="true">{t("st.freeTitle")}</b>
      <ul>{list.map(({ platform, next, wish }) => {
        const name = trackText(platform), time = next ? hm(next.dep) : "";
        const inside = <><span className="sr">{[`${word} ${name}`, t("st.free"), time && t("st.next", { time })].filter(Boolean).join(", ")}</span><b aria-hidden="true">{name}</b>{time && <small aria-hidden="true">{time}</small>}</>;
        return <li key={platform}>{next ? <button type="button" className={cx(wish && css.wishFree)} onClick={() => openVehicle({ ...next, from: stop, to: "" })}>{inside}</button> : <span>{inside}</span>}</li>;
      })}</ul>
    </div>
  );
}

export function Lanes({ picture, kind, stop, still }: { picture: Picture; kind: StationKind; stop: string; still: boolean }) {
  const t = useT(), round = useStation((s) => s.round), { known, open, openAll, more, free, untracked } = picture;
  const wishing = [...known, ...open].some((l) => l.wish);
  const lanes = (list: LaneView[]) => <ol className={cx(css.lanes, wishing && css.wishing)}>{list.map((view, i) => <Lane key={`${round}|${view.key}`} view={view} order={i} kind={kind} stop={stop} still={still} />)}</ol>;
  const strip = free.length > 0 && <Free key="free" list={free} kind={kind} stop={stop} />;
  const unknown = openAll > 0 && (
    <div key="open">
      <h2 className={cx(css.sub, untracked && css.subFirst)}><span>{t(kind === "rail" ? "st.unknown" : "st.unknownRoad")}</span><small>{t("st.unknownSub")}</small></h2>
      {lanes(open)}
      {more && <Button wide className={css.all} onClick={toggleAll}>{open.length < openAll ? t("st.all", { n: openAll }) : t("st.less")}</Button>}
    </div>
  );
  return <>{lanes(known)}{untracked ? [unknown, strip] : [strip, unknown]}</>;
}
