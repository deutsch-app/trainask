import { useLayoutEffect, useRef, type FocusEvent } from "react";

/** The button you just used is gone: the focus goes to what the board says now, not to the top of the page. For the element around the buttons. */
export function useFocusKept<E extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<E>(null), last = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const had = last.current;
    if (!had || had.isConnected) return;
    last.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const again = had.dataset.do ? ref.current?.querySelector<HTMLElement>(`[data-do="${had.dataset.do}"]`) : null;
    (again ?? document.getElementById("board"))?.focus({ preventScroll: true });
  });
  return {
    ref,
    onFocus: (e: FocusEvent<HTMLElement>) => { last.current = e.target; },
    onBlur: (e: FocusEvent<HTMLElement>) => { if (e.target.isConnected && document.hasFocus()) last.current = null; },
  };
}
