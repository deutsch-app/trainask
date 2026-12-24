// Station suggestions under a box while you type in it. The stops around you answer every letter at once, stations
// further away come from the server a moment later.
//   const s = useSuggestions({ text, near, onPick });
//   <input value={text} onChange={(e) => { setText(e.target.value); s.typed(e.target.value); }} {...s.input} />
//   <SuggestList of={s} label={t("hs.label")} />

import { useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from "react";
import type { Here, StopHint } from "../../../../shared/contracts.ts";
import { api } from "../../app/api.ts";
import { isWhole, listFor, matching } from "./match.ts";
import { areaOf, stopsNear } from "./near.ts";

const SHOWN = 6, WAIT = 220;

export interface SuggestOptions {
  /** the typed part that names a station, or null for "no list now" */
  text: string | null;
  near: Here | null;
  onPick: (stop: StopHint) => void;
  /** is `near` your own position? Then the distances are shown */
  mine?: boolean;
  /** title over the stops near you while the box is empty; without it an empty box has no list */
  head?: string;
  /** how many to show */
  most?: number;
  /** say it when nothing fits */
  none?: boolean;
  /** show the stops near you at once, before anything is typed */
  start?: boolean;
}
export type Suggestions = ReturnType<typeof useSuggestions>;

export function useSuggestions({ text: raw, near, onPick, mine = true, head, most = SHOWN, none = false, start = false }: SuggestOptions) {
  const id = useId(), text = raw?.trim() ?? null;
  const [close, setClose] = useState<StopHint[]>([]), [far, setFar] = useState<StopHint[]>([]);
  const [active, setActive] = useState(-1), [off, setOff] = useState(!start), [waiting, setWaiting] = useState(false);
  const newest = useRef(0), loaded = useRef(""), timer = useRef<ReturnType<typeof setTimeout>>(undefined), here = useRef(false);

  const typed = off ? null : text;
  const shown = listFor(typed, close, far, most, !!head), at = Math.min(active, shown.length - 1);

  /** The stops around there, asked for once. */
  function load() {
    if (!near || loaded.current === areaOf(near)) return;
    const area = loaded.current = areaOf(near);
    void stopsNear(near).then((stops) => {
      if (!here.current || loaded.current !== area) return;
      if (!stops.length) loaded.current = "";
      setClose(stops);
    });
  }
  const loadNow = useEffectEvent(load), area = near && areaOf(near);
  useEffect(() => { if (start) loadNow(); }, [start, area]);
  useEffect(() => { here.current = true; return () => { here.current = false; loaded.current = ""; clearTimeout(timer.current); }; }, []);

  function shut() {
    newest.current++;
    clearTimeout(timer.current);
    setWaiting(false); setOff(true); setActive(-1);
  }
  /** Call it with every letter: the part that names a station now, or null. */
  function onTyped(next: string | null) {
    const part = next?.trim() ?? "", me = ++newest.current, ask = part.length > 1;
    clearTimeout(timer.current);
    setOff(false); setActive(-1); setWaiting(ask);
    load();
    setFar((all) => (part ? matching(all, part) : [])); // what still fits stays, so the list doesn't blink
    if (ask) timer.current = setTimeout(async () => {
      const stops = await api.suggest({ text: part, ...near });
      if (me !== newest.current || !here.current) return;
      setWaiting(false); setFar(stops);
    }, WAIT);
  }
  /** Arrows, Enter on a marked row, Escape. True: the key was for the list. */
  function onKey(e: KeyboardEvent): boolean {
    if (isComposing(e) || !shown.length) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") setActive((at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + shown.length) % shown.length);
    else if (e.key === "Enter" && at >= 0) onPick(shown[at]!);
    else if (e.key === "Escape") { e.stopPropagation(); shut(); } // first the list, then what's around it
    else return false;
    e.preventDefault();
    return true;
  }
  const aria = { "aria-controls": id, "aria-activedescendant": at >= 0 ? `${id}${at}` : undefined };
  return {
    id, shown, active: at, part: typed, mine, shut, onKey, aria, onPick, load, typed: onTyped,
    count: shown.length,
    title: typed === "" && shown.length ? head : undefined,
    nothing: none && (typed?.length ?? 0) > 2 && !shown.length && !waiting,
    /** for a one-line box */
    input: { role: "combobox", "aria-autocomplete": "list", "aria-expanded": shown.length > 0, ...aria, onFocus: load, onKeyDown: (e: KeyboardEvent) => { onKey(e); } } as const,
    /** "Show" without choosing: the first one that is exactly what was typed, else the top of a finished list (sure: not that). */
    best: (sure = false): StopHint | null => (typed && (shown.find((s) => isWhole(typed, s)) ?? (!sure && !waiting && typed.length > 1 ? shown[0] : null))) || null,
  };
}
/** Still putting a letter together (Japanese, some dead keys): Safari only says so with the number 229. */
export const isComposing = (e: KeyboardEvent): boolean => e.nativeEvent.isComposing || e.keyCode === 229;
