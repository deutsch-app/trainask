import { useEffect, useRef, type SyntheticEvent } from "react";
import { short } from "../../core/format.ts";
import { locale } from "../../core/i18n/index.ts";
import { Icon } from "../../ui/Icon.tsx";
import { cx } from "../../ui/cx.ts";
import { useT } from "../../ui/T.tsx";
import { typedPart } from "./match.ts";
import type { Suggestions } from "./useSuggestions.ts";
import css from "./SuggestList.module.css";

/** The box keeps the focus: the keyboard stays and nothing jumps. */
export const keepFocus = { onPointerDown: (e: SyntheticEvent) => e.preventDefault(), onMouseDown: (e: SyntheticEvent) => e.preventDefault() };
const distance = (km: number) => (km < 1 ? `${Math.max(50, Math.round(km * 10) * 100)} m` : `${km.toLocaleString(locale(), { maximumFractionDigits: 1 })} km`);

/** The rows of useSuggestions. yellow: the typed letters in yellow (the station picker). */
export function SuggestList({ of: s, label, yellow, className }: { of: Suggestions; label: string; yellow?: boolean; className?: string }) {
  const t = useT(), list = useRef<HTMLUListElement>(null);
  useEffect(() => { if (s.active >= 0) list.current?.querySelector("[aria-selected=true]")?.scrollIntoView?.({ block: "nearest" }); }, [s.active]);
  return (
    <>
      <ul ref={list} id={s.id} role="listbox" aria-label={label} hidden={!s.count && !s.nothing} className={cx(css.list, yellow && css.yellow, className)} {...keepFocus}>
        {s.title && <li className={css.word} role="presentation">{s.title}</li>}
        {s.nothing && <li className={css.word} role="presentation">{t("sg.none")}</li>}
        {s.shown.map((stop, i) => {
          const [before, bold, after] = typedPart(short(stop.name), s.part ?? "");
          return (
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- the box has the focus: its arrow keys and Enter choose
            <li key={`${stop.name}|${stop.lat},${stop.lon}`} role="option" id={`${s.id}${i}`} aria-selected={i === s.active} className={css.row} onClick={() => s.onPick(stop)}>
              <Icon name={stop.rail ? "train" : "bus"} size={22} />
              <span>{before}{bold && <b>{bold}</b>}{after}</span>
              {s.mine && stop.km != null && <small>{distance(stop.km)}</small>}
            </li>
          );
        })}
      </ul>
      <p className="sr" role="status">{s.part && s.count ? t("hs.count", { n: s.count }) : ""}</p>
    </>
  );
}
