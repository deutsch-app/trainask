import { hm, mins, minutesFromNow } from "../../core/time.ts";
import { stopWord, trackText } from "../../core/transport.ts";
import { Breakable } from "../../ui/Breakable.tsx";
import { cx } from "../../ui/cx.ts";
import { LineBadge } from "../../ui/signs.tsx";
import { useT } from "../../ui/T.tsx";
import { useTick } from "../../ui/Ticking.tsx";
import type { Vehicle } from "./open.ts";
import css from "./aid.module.css";

/** Goes on counting while the list stays the same. */
function Left({ dep }: { dep: string }) {
  const t = useT(), m = useTick(() => minutesFromNow(dep));
  return <b>{m < 0 ? t("ago", { n: -m }) : m === 0 ? t("cd.now") : t("inMin", { n: m })}</b>;
}
function When({ vehicle: { dep, planned, cancelled } }: { vehicle: Vehicle }) {
  const t = useT();
  if (cancelled) return <strong className={css.off}>{t("cancelled")}</strong>;
  if (!dep) return null;
  const late = planned ? mins(planned, dep) > 0 : false;
  return <><Left dep={dep} /><small>{late ? <><s className="was">{hm(planned)}</s> <span className="late">{hm(dep)}</span></> : hm(dep)}</small></>;
}
/** One departure or vehicle to tap. */
export function VehicleRow({ vehicle: d, onPick }: { vehicle: Vehicle; onPick: () => void }) {
  const t = useT();
  return (
    <button type="button" className={cx(css.vehicle, d.cancelled && css.cancelled)} disabled={d.cancelled} onClick={onPick}>
      <LineBadge line={d.line} mode={d.mode} className={css.line} />
      <span className={css.to}>
        <Breakable name={d.headsign} />
        {d.track && !d.cancelled && <small>{stopWord(d)} {trackText(d.track)}</small>}
        {!d.dep && d.next && <small>{t("b.next")}: {d.next.name}</small>}
      </span>
      <span className={css.when}><When vehicle={d} /></span>
    </button>
  );
}
