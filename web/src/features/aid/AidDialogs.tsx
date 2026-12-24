// Once in the app shell: shows the dialog that was opened. What is inside comes as its own file when it is needed.

import { lazy, Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { isLive, useRide } from "../../app/stores/ride.ts";
import { ErrorBoundary } from "../../ui/ErrorBoundary.tsx";
import { useAid } from "./open.ts";

const HelpDialog = lazy(() => import("./HelpDialog.tsx").then((m) => ({ default: m.HelpDialog })));
const ClaimDialog = lazy(() => import("./ClaimDialog.tsx").then((m) => ({ default: m.ClaimDialog })));
const VehicleChoice = lazy(() => import("./VehicleChoice.tsx").then((m) => ({ default: m.VehicleChoice })));
const Noticed = lazy(() => import("./Noticed.tsx").then((m) => ({ default: m.Noticed })));

/** The second tap of a double tap on "Help" would land on "110 Police". */
const GUARD = 450;
function Guarded({ children }: { children: ReactNode }) {
  const since = useRef(0);
  useLayoutEffect(() => { since.current = performance.now(); }, []);
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- only stops clicks, does nothing itself
    <div style={{ display: "contents" }} onClickCapture={(e) => { if (e.isTrusted && performance.now() - since.current < GUARD) { e.preventDefault(); e.stopPropagation(); } }}>{children}</div>
  );
}

export function AidDialogs() {
  const open = useAid((s) => s.open), live = useRide(isLive), was = useRef(open);
  // closed, and the button that opened it is gone by now: on to the board
  useEffect(() => {
    if (was.current && !open && document.activeElement === document.body) document.getElementById("board")?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  return (
    <>
      {open && <ErrorBoundary key={open}><Suspense fallback={null}><Guarded>{open === "help" ? <HelpDialog /> : open === "claim" ? <ClaimDialog /> : <VehicleChoice />}</Guarded></Suspense></ErrorBoundary>}
      {live && <Suspense fallback={null}><Noticed /></Suspense>}
    </>
  );
}
