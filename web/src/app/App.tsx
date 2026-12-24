// The frame: screens, map, board, and what lies over them. Who is where: docs/rebuild/HANDBOOK.md.

import { lazy, Suspense, useEffect, useRef } from "react";
import { AidDialogs } from "../features/aid/index.ts";
import { StationBoard } from "../features/station/index.ts";
import { VehicleDialog } from "../features/vehicle/index.ts";
import { IconButton } from "../ui/Button.tsx";
import { cx } from "../ui/cx.ts";
import { ErrorBoundary } from "../ui/ErrorBoundary.tsx";
import { useT } from "../ui/T.tsx";
import { Toast } from "../ui/Toast.tsx";
import { useIsPhone } from "../ui/useMedia.ts";
import { useSaid } from "../ui/say.ts";
import { Screens } from "./Screens.tsx";
import { goBack, mapOpener, setBigMap, useView } from "./stores/view.ts";
import css from "./App.module.css";

const LiveBoard = lazy(() => import("../features/live/index.ts").then((m) => ({ default: m.LiveBoard })));
const LiveThumb = lazy(() => import("../features/live/index.ts").then((m) => ({ default: m.LiveThumb })));
const ShareTrip = lazy(() => import("../features/trip/index.ts").then((m) => ({ default: m.ShareTrip })));
const MapPanel = lazy(() => import("../features/map/index.ts").then((m) => ({ default: m.MapPanel })));

export function App() {
  const t = useT(), panel = useRef<HTMLElement>(null), phone = useIsPhone(), said = useSaid((s) => s.text), { view, bigMap } = useView();
  const big = bigMap && phone, withMap = view === "trip" || view === "live";
  const opened = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!big) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) setBigMap(false); };
    addEventListener("keydown", key);
    return () => { removeEventListener("keydown", key); (mapOpener() ?? opened.current)?.focus({ preventScroll: true }); };
  }, [big]);
  useEffect(() => { if (!phone) setBigMap(false); }, [phone]); // turned to landscape: there is no big map on computers
  return (
    <div className={cx(css.app, big && css.big)}>
      {view === "live" && (
        <section className={css.board} id="board" tabIndex={-1} aria-label={t("view.live")} inert={big}>
          <ErrorBoundary><Suspense fallback={null}><LiveBoard /></Suspense></ErrorBoundary>
        </section>
      )}
      {withMap && (
        <div className={css.mapcol}>
          <ErrorBoundary><Suspense fallback={null}><MapPanel /></Suspense></ErrorBoundary>
          {phone && !big && <button ref={opened} type="button" className={css.mapopen} aria-label={t("map.open")} onClick={() => setBigMap(true)} />}
          {phone && !big && view === "trip" && <div className={css.mapbar}><IconButton icon="back" label={t("back")} onClick={goBack} /><Suspense fallback={null}><ShareTrip /></Suspense></div>}
          {big && <IconButton icon="x" label={t("map.close")} className={css.mapclose} autoFocus onClick={() => setBigMap(false)} />}
        </div>
      )}
      <main className={css.panel} ref={panel} inert={big}>
        <ErrorBoundary key={view}><Screens panel={panel} /></ErrorBoundary>
      </main>
      {phone && !big && view === "live" && <Suspense fallback={null}><LiveThumb /></Suspense>}
      {!phone && !withMap && <aside className={css.stage}><StationBoard /></aside>}
      <ErrorBoundary><VehicleDialog /><AidDialogs /></ErrorBoundary>
      <Toast />
      <p className="sr" aria-live="assertive">{said}</p>
    </div>
  );
}
