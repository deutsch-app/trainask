// Pocket mode: a black screen that ignores every touch except a long press. The page stays open, so GPS and the alarm keep
// working, nothing is tapped by accident, and black pixels save battery on OLED screens.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { layer } from "../../app/stores/view.ts";
import { cx } from "../../ui/cx.ts";
import { useT } from "../../ui/T.tsx";
import { rideEngine, type PocketView } from "../ride/index.ts";
import css from "./Pocket.module.css";

export const HOLD = 1100; // ms
const leave = () => rideEngine.setPocket(false);

export function Pocket({ big, sub, mood }: PocketView) {
  const t = useT(), box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), [holding, hold] = useState(false);
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(leave, HOLD);
    return () => clearTimeout(timer);
  }, [holding]);
  // the page behind can't be reached; "back" only leaves the dark screen
  useEffect(() => {
    const before = document.activeElement, page = [...document.body.children].filter((x): x is HTMLElement => x instanceof HTMLElement && x !== box.current && !x.inert);
    for (const el of page) el.inert = true;
    document.body.classList.add(css.pocketed!);
    button.current?.focus({ preventScroll: true });
    document.documentElement.requestFullscreen?.().catch(() => {});
    const done = layer(leave), key = (e: KeyboardEvent) => { if (e.key === "Escape") leave(); };
    addEventListener("keydown", key);
    return () => {
      removeEventListener("keydown", key);
      done();
      for (const el of page) el.inert = false;
      document.body.classList.remove(css.pocketed!);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  // a finger that rests on the screen must not start a selection or a menu
  const stop = () => hold(false);
  return createPortal(
    <div ref={box} className={cx(css.pocket, holding && css.holding)} data-mood={mood} role="dialog" aria-modal="true" aria-label={t("pk.open")}
      onPointerDown={(e) => { e.preventDefault(); hold(true); }} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop} onContextMenu={(e) => e.preventDefault()}>
      <div aria-live="assertive"><p className={css.big}>{big}</p><p className={css.sub}>{sub}</p></div>
      {/* keyboard and screen readers: no pocket presses those, one press is enough */}
      <button ref={button} type="button" className={css.hold} onClick={(e) => { if (e.detail === 0) leave(); }}><i /><span>{t("pk.hold")}</span></button>
    </div>, document.body);
}
