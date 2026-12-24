// Once in the app shell: shows the dialog that was opened. What is inside comes as its own file when it is needed.

import { lazy, Suspense } from "react";
import { isLive, useRide } from "../../app/stores/ride.ts";
import { useAid } from "./open.ts";

const HelpDialog = lazy(() => import("./HelpDialog.tsx").then((m) => ({ default: m.HelpDialog })));
const ClaimDialog = lazy(() => import("./ClaimDialog.tsx").then((m) => ({ default: m.ClaimDialog })));
const VehicleChoice = lazy(() => import("./VehicleChoice.tsx").then((m) => ({ default: m.VehicleChoice })));
const Noticed = lazy(() => import("./Noticed.tsx").then((m) => ({ default: m.Noticed })));

export function AidDialogs() {
  const open = useAid((s) => s.open), live = useRide(isLive);
  return (
    <>
      <Suspense fallback={null}>{open === "help" ? <HelpDialog /> : open === "claim" ? <ClaimDialog /> : open ? <VehicleChoice /> : null}</Suspense>
      {live && <Suspense fallback={null}><Noticed /></Suspense>}
    </>
  );
}
