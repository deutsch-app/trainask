// "Where to?": the question box, the line about your location, and below it suggestions, wishes and examples.
// On phones the lower part lies over the screen while you search: the parent has to be position:relative (home does it).

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMe } from "../../app/stores/me.ts";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useT } from "../../ui/T.tsx";
import { useRows } from "./useRows.ts";
import { short } from "../../core/format.ts";
import { askBox } from "./ask.ts";
import { boxText, takeRead, takeStop, useBox } from "./box.ts";
import { Examples, Wishes, WishesOn } from "./Wishes.tsx";
import { LocationLine } from "./LocationLine.tsx";
import { typedStop } from "./phrase.ts";
import { QuestionBox } from "./QuestionBox.tsx";
import { keepFocus, SuggestList } from "./SuggestList.tsx";
import { useSuggestions } from "./useSuggestions.ts";
import css from "./SearchBox.module.css";


export function SearchBox() {
  const t = useT(), finder = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), below = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false), row = useBox((s) => s.row), pos = useMe((s) => s.pos), rows = useRows();
  const part = useBox((s) => typedStop(boxText(s), s.tapped));
  const stops = useSuggestions({ text: part, near: pos, most: rows, onPick: (stop) => typeOn(() => takeStop(stop)) });

  const [ask, end] = t("hs.read", { name: "\n" }).split("\n");

  /** The text changes inside the tap and the box keeps the focus: only then an iPhone leaves its keyboard open. */
  function typeOn(change: () => void) {
    flushSync(() => { change(); stops.shut(); });
    const q = box.current;
    q?.focus();
    q?.setSelectionRange(q.value.length, q.value.length);
  }
  useEffect(() => { // a tap beside it closes the wishes
    if (!open) return;
    const beside = (e: PointerEvent) => { if (!finder.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", beside);
    return () => document.removeEventListener("pointerdown", beside);
  }, [open]);

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- only listens to what comes up from the box and the buttons
    <div
      ref={finder} className={cx(css.finder, open && css.open, stops.count > 0 && css.typing)}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        if (below.current?.contains(e.target as Node)) box.current?.focus(); // it would vanish under the cursor
        setOpen(false);
      }}
    >
      <QuestionBox box={box} stops={stops} onOpen={() => setOpen(true)} />
      <div className={css.line}>
        <LocationLine />
        <WishesOn onOpen={() => { flushSync(() => setOpen(true)); below.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus(); }} />
      </div>
      <div className={css.below} ref={below}>
        {row && (
          <button type="button" className={css.read} {...keepFocus} onClick={() => (row.is === "read" ? typeOn(() => takeRead(row.name)) : (box.current?.blur(), stops.shut(), askBox()))}>
            <Icon name={row.is === "read" ? "pin" : "go"} size={22} />
            {row.is === "read" ? <span>{ask}<b>{short(row.name)}</b>{end}</span> : <span><b>{t("hs.now")}</b><small>{t("hs.more")}</small></span>}
          </button>
        )}
        <SuggestList of={stops} label={t("hs.label")} className={css.stops} />
        <Wishes />
        {!stops.count && <Examples />}
      </div>
    </div>
  );
}
