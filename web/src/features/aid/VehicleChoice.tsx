// "Which one are you on?": the list, "where are you going?", and "planning on from here", in one dialog.

import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import type { Ride } from "../../../../shared/contracts.ts";
import { useMe } from "../../app/stores/me.ts";
import { useRide } from "../../app/stores/ride.ts";
import { Button } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { useT } from "../../ui/T.tsx";
import { toast } from "../../ui/toast.ts";
import { rideEngine, useRideInfo, type RideCommand } from "../ride/index.ts";
import { createFinder, myRide, type Found } from "./finder.ts";
import { boardVehicle, closeAid, useAid, type Vehicle } from "./open.ts";
import { StopForm } from "./StopForm.tsx";
import { VehicleRow } from "./VehicleRow.tsx";
import { WhereTo } from "./WhereTo.tsx";
import css from "./aid.module.css";

const HOLD = 400; // ms: the list moved under your finger, so that tap meant another row

const answer = (command: RideCommand) => { closeAid(); rideEngine.send(command); };
const headsUp = (d: Vehicle) => `${d.line} → ${d.headsign}`;

/** What is shown of everything that was found. */
function rowsOf(s: Found) {
  const only = s.sure && !s.all, likely = only ? s.likely.slice(0, 1) : s.likely;
  return { only, likely, near: only ? [] : s.near.filter((d) => !likely.some((x) => x.tripId === d.tripId)) };
}

export function VehicleChoice() {
  const t = useT(), { plan, error, found } = useAid(), hasGps = useMe((s) => s.pos !== null);
  const [finder] = useState(() => createFinder(found, (ride: Ride) => {
    if (useAid.getState().plan) return; // you've picked one meanwhile
    answer("aboard");
    toast(t("on.rightOne", { line: ride.line }));
  }));
  const s = useStore(finder.store), { only, likely, near } = rowsOf(s), signal = useRef<AbortSignal>(null);
  const picking = !plan, all = s.all;
  useEffect(() => {
    if (!picking) return;
    const stop = new AbortController();
    signal.current = stop.signal;
    void finder.look(stop.signal);
    return () => stop.abort();
  }, [finder, picking, all]);
  const order = [...likely, ...near].map((d) => d.tripId).join(), moved = useRef(0);
  useEffect(() => { moved.current = performance.now(); }, [order]);

  if (plan?.to) {
    return (
      <Dialog title={headsUp(plan.vehicle)} onClose={closeAid}>
        {error ? <><p role="alert">{error}</p><div className={css.stack}><Button look="main" onClick={() => void boardVehicle(plan.vehicle, plan.to, plan)}>{t("err.again")}</Button></div></>
          : <p className={css.wait} role="status">{t("on.planning")}</p>}
      </Dialog>
    );
  }
  if (plan) return <Dialog title={t("on.whereTo", { line: plan.vehicle.line })} onClose={closeAid}><WhereTo plan={plan} /></Dialog>;

  const steady = (fn: () => void) => () => { if (performance.now() - moved.current >= HOLD) fn(); };
  const pick = (d: Vehicle) => steady(() => (d.tripId === myRide()?.tripId ? answer("aboard") : void boardVehicle(d)));
  const list = (rows: Vehicle[]) => <div className={css.vehicles}>{rows.map((d) => <VehicleRow key={d.tripId} vehicle={d} onPick={pick(d)} />)}</div>;
  const any = likely.length + near.length > 0;
  return (
    <Dialog title={t(only ? "on.thisOne" : "on.which")} onClose={closeAid}>
      {!only && s.looking && any && <p className="hint">{t("on.improving")}</p>}
      {likely.length > 0 && <>{near.length > 0 && <h3>{t("on.likely")}</h3>}{list(likely)}</>}
      {near.length > 0 && <><h3>{t("on.fromStop", { stop: s.stop })}</h3>{list(near)}</>}
      {!hasGps && !s.waiting && !only ? <StopForm error={s.error} busy={s.naming} onName={(name, place) => { if (signal.current) void finder.nameStop(name, place, signal.current); }} />
        : !any && (s.waiting ? <p className={css.wait} role="status">{t("on.detecting")}</p> : <p>{s.error || t("on.noneNear")}</p>)}
      {only && <div className={css.stack}><Button icon="clock" onClick={finder.showAll}>{t("on.showList")}</Button></div>}
      <Answers />
    </Dialog>
  );
}

/** On a trip: "I'm on it after all" / "I'm not on board". */
function Answers() {
  const t = useT(), ride = useRide(myRide), riding = useRideInfo((s) => s.view?.riding ?? false);
  if (!ride) return null;
  return (
    <div className={css.stack}>
      {riding ? <><Button icon="exit" onClick={() => answer("off")}>{t("on.gotOff")}</Button><Button icon="still" onClick={() => answer("missed")}>{t("on.notAboard", { line: ride.line })}</Button></>
        : <Button icon="check" onClick={() => answer("aboard")}>{t("on.iAm", { line: ride.line })}</Button>}
    </div>
  );
}
