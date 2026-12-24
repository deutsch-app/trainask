// The two times of the row you tapped travel to the head of the trip, and back again.

import { useEffect, useLayoutEffect, useRef } from "react";
import { useView, type View } from "../app/stores/view.ts";

type Times = () => (Element | null | undefined)[];
let flight: { from: View; to: View; at: number; boxes: (DOMRect | null)[] } | null = null;
const LONGEST = 600; // the trip screen may have to be loaded first; later than this nobody connects the two
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** times: the elements with nothing but the time in them, on this screen. fade: what else appears softly. */
export function useCarry(me: View, other: View, times: Times, fade: Times = () => []): void {
  const now = useRef({ times, fade });
  useLayoutEffect(() => { now.current = { times, fade }; });
  // before React changes anything: where they are
  useEffect(() => useView.subscribe((s, was) => {
    if (was.view !== me || s.view === me) return;
    flight = s.view === other && !calm() ? { from: me, to: other, at: performance.now(), boxes: now.current.times().map((el) => el?.getBoundingClientRect() ?? null) } : null;
  }), [me, other]);
  useLayoutEffect(() => {
    const mine = flight;
    if (mine?.to !== me) return;
    flight = null;
    if (performance.now() - mine.at > LONGEST) return;
    queueMicrotask(() => { // the list is scrolled back to its place first
      const els = now.current.times(), view = els.find((el) => el)?.closest("section");
      view?.getAnimations?.().forEach((a) => a.cancel()); // it doesn't slide in as well
      els.forEach((el, i) => {
        const a = mine.boxes[i], b = el?.getBoundingClientRect();
        if (!el || !a?.width || !b?.width) return;
        el.animate([{ transformOrigin: "0 0", transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.height / b.height})` }, { transformOrigin: "0 0", transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.7,.2,1)" });
      });
      now.current.fade().forEach((el) => el?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" }));
    });
  }, [me]);
}
