// What was understood: "Darmstadt -> Frankfurt, leaving now". And what may be wrong with it.

import type { FoundPlace, Place, Understood } from "../../../../shared/contracts.ts";
import { useSearch } from "../../app/stores/search.ts";
import { short } from "../../core/format.ts";
import { locale } from "../../core/i18n/index.ts";
import { TZ } from "../../core/time.ts";
import { Chip } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { useT } from "../../ui/T.tsx";
import { editQuestion, repeat } from "../search/index.ts";
import css from "./results.module.css";

type Texts = ReturnType<typeof useT>;
const nameOf = (p: FoundPlace | null, t: Texts) => (!p ? "?" : p.kind === "gps" ? t("loc.yours") : short(p.name));
function wishesOf(u: Understood, t: Texts): string {
  const when = u.time
    ? `${t(u.arriveBy ? "und.arriveBy" : "und.leaveAt")} ${new Date(u.time).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ })}`
    : t("und.now");
  return [when, u.prefer === "fastest" && t("tg.fastest"), u.prefer === "fewest_changes" && t("tg.fewest"), u.prefer === "no_highspeed" && t("und.regional"), u.dticket && "Deutschlandticket"].filter(Boolean).join(" · ");
}

/** The question as a button: tap it to change it. */
export function Asked() {
  const t = useT(), u = useSearch((s) => s.understood), text = useSearch((s) => s.text);
  const from = u && nameOf(u.from, t), to = u && nameOf(u.to, t), wishes = u && wishesOf(u, t);
  return (
    <button type="button" className={css.asked} aria-label={`${u ? `${from} – ${to}, ${wishes}` : text}. ${t("edit")}`} onClick={editQuestion}>
      <span>{u ? <><span className={css.fromto}><b>{from}</b><Icon name="go" size={18} /><b>{to}</b></span><small>{wishes}</small></> : <b>{text}</b>}</span>
      <Icon name="edit" size={20} />
    </button>
  );
}

/** What couldn't be planned, and "Wrong place?". */
export function Doubts() {
  const t = useT(), u = useSearch((s) => s.understood), picks = useSearch((s) => s.picks);
  if (!u) return null;
  const ends: { key: "fromPick" | "toPick"; place: FoundPlace; options: Place[] }[] = [];
  for (const [key, place] of [["fromPick", u.from], ["toPick", u.to]] as const) if (place?.options?.length && !picks[key]) ends.push({ key, place, options: place.options });
  return (
    <>
      {u.ignored?.map((x) => <p key={x} className={css.ignored}>{t(`ig.${x}`)}</p>)}
      {u.leftOut && <p className={css.ignored}>{t("und.leftOut", { word: u.leftOut })}</p>}
      {ends.length > 0 && (
        <details className={css.mean} open={ends.some((x) => x.place.unknown)}>
          <summary>{t("und.wrong")}</summary>
          {ends.map(({ key, place, options }) => (
            <div key={key}>
              <p>{t("und.insteadOf", { name: place.name })}</p>
              <div className={css.chips}>{options.map((o, i) => <Chip key={i} onClick={(e) => {
                e.currentTarget.closest("section")?.focus({ preventScroll: true }); // this button is about to go
                void repeat({ ...picks, [key]: o });
              }}>{o.name}</Chip>)}</div>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
