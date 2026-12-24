import { lazy, Suspense } from "react";
import { bare } from "../../core/format.ts";
import { Dialog } from "../../ui/Dialog.tsx";
import { ErrorBoundary } from "../../ui/ErrorBoundary.tsx";
import { useT } from "../../ui/T.tsx";
import { closeVehicle, headingOf, useVehicle, type VehicleOf } from "./open.ts";
import { useLive } from "./useLive.ts";
import css from "./vehicle.module.css";

const VehicleView = lazy(() => import("./VehicleView.tsx").then((m) => ({ default: m.VehicleView })));

function Popup({ ride }: { ride: VehicleOf }) {
  const t = useT(), { v, at, error } = useLive(ride.tripId);
  const last = [v?.stops.at(-1)?.name, ride.last].find((name) => !bare(name));
  const wait = <><div className={css.strip} /><div className={css.map} /><p>{t("veh.loading")}</p></>;
  return (
    <Dialog title={headingOf({ line: v?.line ?? ride.line, headsign: v?.headsign ?? ride.headsign, last, to: ride.to })} onClose={closeVehicle}>
      <div className={css.box}>
        {v?.stops.length ? <ErrorBoundary><Suspense fallback={wait}><VehicleView v={v} checked={at} ride={ride} /></Suspense></ErrorBoundary>
          : error || v ? <p role="alert">{error || t("err.generic")}</p> : wait}
      </div>
    </Dialog>
  );
}

/** Once in the app shell: shows itself when openVehicle() was called. */
export function VehicleDialog() {
  const ride = useVehicle((s) => s.ride);
  return ride && <Popup key={ride.tripId} ride={ride} />;
}
