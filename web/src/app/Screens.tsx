// Draws the screen of stores/view.ts. Remembers where you were in the list, and gives a new screen the focus.

import { Suspense, useLayoutEffect, useRef, type ComponentType, type RefObject } from "react";
import type { TextKey } from "../core/i18n/index.ts";
import { HomeScreen } from "../features/home/index.ts";
import { ErrorBoundary } from "../ui/ErrorBoundary.tsx";
import { Loading } from "../ui/Loading.tsx";
import { useT } from "../ui/T.tsx";
import { later } from "./later.tsx";
import { useView, type View } from "./stores/view.ts";
import css from "./App.module.css";

// Not in the start: results, trip, running trip and map come as their own files, each asked for one screen earlier.
const results = later(() => import("../features/results/index.ts").then((m) => m.ResultsScreen));
const trip = later(() => import("../features/trip/index.ts").then((m) => m.TripScreen)), live = later(() => import("../features/live/index.ts").then((m) => m.LiveScreen));

const SCREENS: Record<View, { Screen: ComponentType; name: TextKey; next?: () => Promise<unknown> }> = {
  home: { Screen: HomeScreen, name: "view.home", next: results.preload },
  results: { Screen: results.Screen, name: "results.title", next: trip.preload },
  trip: { Screen: trip.Screen, name: "view.trip", next: live.preload }, // looking at a trip: the live screen has to be there before the tunnel
  live: { Screen: live.Screen, name: "view.live" },
};
/** The second tap of a double tap would hit whatever the new screen has in that place. */
const GUARD = 350;

export function Screens({ panel }: { panel: RefObject<HTMLElement | null> }) {
  const t = useT(), { view, before, dir } = useView(), scrolled = useRef(0), section = useRef<HTMLElement>(null), shown = useRef<View>(view);
  const { Screen, name } = SCREENS[view];

  useLayoutEffect(() => {
    document.body.dataset.view = view;
    document.body.dataset.dir = dir;
    SCREENS[view].next?.().catch(() => {}); // no connection: it's asked for again when it is needed
    if (shown.current === view) return;
    shown.current = view;
    if (panel.current) panel.current.scrollTop = dir === "back" && view === "results" ? scrolled.current : 0; // back to the row you came from
    if (navigator.userActivation?.hasBeenActive !== false) (view === "live" ? document.getElementById("board") ?? section.current : section.current)?.focus({ preventScroll: true });
    const since = performance.now(), stop = (e: Event) => { if (e.isTrusted && performance.now() - since < GUARD) { e.preventDefault(); e.stopPropagation(); } };
    document.addEventListener("click", stop, true);
    const timer = setTimeout(() => document.removeEventListener("click", stop, true), GUARD);
    return () => { clearTimeout(timer); document.removeEventListener("click", stop, true); };
  }, [view, before, dir, panel]);
  // where the list was, while it is still there
  useLayoutEffect(() => {
    const el = panel.current;
    if (view !== "results" || !el) return;
    const keep = () => { scrolled.current = el.scrollTop; };
    el.addEventListener("scroll", keep, { passive: true });
    return () => el.removeEventListener("scroll", keep);
  }, [view, panel]);

  return (
    <section key={view} ref={section} className={css.view} tabIndex={-1} aria-label={t(name)}>
      <ErrorBoundary><Suspense fallback={<Loading />}><Screen /></Suspense></ErrorBoundary>
    </section>
  );
}
