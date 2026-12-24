// The panel that slides up for a question or a list.
//   {open && <Dialog title={t("…")} onClose={() => setOpen(false)}>…</Dialog>}
// Escape, the X, a tap beside it and the phone's back button all call onClose, exactly once. Back never changes the screen behind it.

import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { layer } from "../app/stores/view.ts";
import { IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";
import { useT } from "./T.tsx";
import css from "./Dialog.module.css";

export function Dialog({ title, onClose, className, children }: { title: string; onClose: () => void; className?: string; children: ReactNode }) {
  const t = useT(), id = useId(), box = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null), first = useRef(true);
  const close = useEffectEvent(onClose);

  useLayoutEffect(() => {
    const d = box.current!, before = document.activeElement;
    let done: (() => void) | null = null, over = false;
    const end = () => { if (!over) { over = true; close(); } };
    const closed = () => { if (!d.open) end(); }; // Escape. The event comes late: by now the panel may be open again (StrictMode)
    d.showModal();
    done = layer(() => { done = null; end(); });
    d.addEventListener("close", closed);
    return () => {
      over = true;
      d.removeEventListener("close", closed);
      done?.();
      if (d.open) d.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  // other content in the same panel: read the new title, or go on typing
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    (box.current?.querySelector<HTMLElement>("input,textarea") ?? heading.current)?.focus();
  }, [title]);

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- beside the panel; Escape does the same
    <dialog ref={box} className={cx(css.dialog, className)} aria-labelledby={id} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={css.head}><h2 id={id} ref={heading} tabIndex={-1}>{title}</h2><IconButton icon="x" label={t("close")} onClick={onClose} /></div>
      <div className={css.body}>{children}</div>
    </dialog>
  );
}
