import { memo, useMemo } from "react";
import { locale } from "../../core/i18n/index.ts";
import { lateLook } from "../../core/time.ts";
import type { Kind } from "../../core/transport.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useT } from "../../ui/T.tsx";
import { Flaps } from "../../ui/Ticking.tsx";
import { setKind } from "./engine.ts";
import { bars, figures, prices, repeats, type Price } from "./figures.ts";
import { useStation } from "./store.ts";
import "./tokens.css";
import css from "./station.module.css";

const useTrains = () => useStation((s) => s.data?.trains);
const PRICE: Record<Kind, string | undefined> = { train: undefined, "S-Bahn": css.pS, "U-Bahn": css.pU, tram: css.pTram, bus: css.pBus, ferry: undefined, walk: undefined };

/** On time, average delay, cancelled. */
export function Quotes() {
  const t = useT(), trains = useTrains(), f = useMemo(() => figures(trains ?? []), [trains]);
  const average = f.average == null ? "–" : `+${f.average.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
  return (
    <dl className={css.quotes}>
      <div><dd><Flaps text={f.onTime == null ? "–" : `${f.onTime}%`} /></dd><dt>{t("st.ontime")}</dt></div>
      <div className={css.average}><dd><Flaps text={average} /></dd><dt>{t("st.avg")}</dt></div>
      <div className={f.off ? css.bad : css.zero}><dd><Flaps text={String(f.off)} /></dd><dt>{t("st.cancelled", { n: f.off })}</dt></div>
    </dl>
  );
}

export function KindSwitch() {
  const t = useT(), kind = useStation((s) => s.kind);
  return (
    <div className={css.seg} role="group" aria-label={t("st.kind")}>
      {(["rail", "road"] as const).map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}><Icon name={k === "rail" ? "train" : "bus"} size={20} />{t(`st.${k}`)}</button>)}
    </div>
  );
}

/** The next half hour as a market chart. */
export const Chart = memo(function Chart() {
  const t = useT(), trains = useTrains(), c = useMemo(() => bars(trains ?? []), [trains]);
  if (!c) return null;
  return (
    <div className={css.chart} aria-hidden="true">
      <div><svg width={c.width} height="36" strokeWidth={c.bar}>
        {c.ok && <path className={css.barOk} d={c.ok} />}{c.late && <path className={css.barLate} d={c.late} />}{c.off && <path className={css.barOff} d={c.off} />}
      </svg></div>
      <span>{t("st.chart")}</span>
    </div>
  );
});

function PriceTag({ line, kind, late, off }: Price) {
  const t = useT(), down = off || lateLook(late) === "late";
  return <span><b className={PRICE[kind]}>{line}</b><em className={down ? css.down : css.up}>{off ? `✕ ${t("st.tickOff")}` : `${down ? "▲" : "●"} ${late ? `+${late}` : t("st.tickOk")}`}</em></span>;
}
/** Runs on when prices change: only the texts are new. */
export const Ticker = memo(function Ticker() {
  const trains = useTrains(), list = useMemo(() => prices(trains ?? []), [trains]);
  if (!list.length) return null;
  const times = repeats(list.length), half = Array.from({ length: times }, (_, r) => list.map((p) => <PriceTag key={`${r}|${p.line}`} {...p} />));
  return (
    <div className={css.ticker} aria-hidden="true">
      <div className={css.tape} style={{ animationDuration: `${list.length * times * 3.2}s` }}><div>{half}</div><div>{half}</div></div>
    </div>
  );
});
