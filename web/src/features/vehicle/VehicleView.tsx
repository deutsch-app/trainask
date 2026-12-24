// What the popup shows once the live times are there: strip, map, and where it is in words.

import { useMemo } from "react";
import type { VehicleAnswer } from "../../../../shared/contracts.ts";
import { locate } from "../../../../shared/vehpos.ts";
import { now } from "../../core/clock.ts";
import { hm, lateLook } from "../../core/time.ts";
import { T, useT } from "../../ui/T.tsx";
import { Ticking, useTick } from "../../ui/Ticking.tsx";
import type { VehicleOf } from "./open.ts";
import { StopStrip } from "./rails/Rail.tsx";
import { VehicleMap } from "./VehicleMap.tsx";

/** Every second: worked out from the live times, no server needed. */
function Where({ v }: { v: VehicleAnswer }) {
  const t = useT();
  useTick(() => Math.floor(now() / 1000));
  const w = locate(v.stops, v.path, now()), next = v.stops[w.next ?? -1], prev = v.stops[w.prev ?? -1];
  if (w.status === "done") return <T k="veh.done" v={{ stop: prev!.name, time: hm(prev!.arr) }} />;
  return (
    <>
      {w.status === "before" ? <T k="veh.before" v={{ stop: next!.name, time: hm(next!.dep) }} />
        : w.status === "at" ? <T k="veh.at" v={{ stop: prev!.name, time: hm(prev!.dep) }} />
        : <T k="veh.between" v={{ a: prev!.name, b: next!.name, time: hm(next!.arr) }} />}
      {(v.delay ?? 0) > 0 && <> · <b className={lateLook(v.delay!) === "late" ? "late" : undefined}>{t("veh.late", { n: v.delay! })}</b></>}
      {v.delay === 0 && v.realTime && <> · <b className="ontime">{t("veh.onTime")}</b></>}
    </>
  );
}

export function VehicleView({ v, checked, ride }: { v: VehicleAnswer; checked: number; ride: VehicleOf }) {
  const t = useT(), { from, to } = ride;
  const mine = useMemo(() => new Set([from, to].filter((name): name is string => !!name)), [from, to]);
  const stops = useMemo(() => v.stops.map((s) => ({ name: s.name, arr: s.arr, dep: s.dep, yours: mine.has(s.name) })), [v, mine]);
  return (
    <>
      <StopStrip ride={v} stops={stops} />
      {v.stops.some((s) => s.pos) && <VehicleMap v={v} mine={mine} />}
      <p><Where v={v} /><br /><small>{v.realTime ? <Ticking text={() => t("veh.updated", { s: Math.max(0, Math.round((Date.now() - checked) / 1000)) })} /> : t("veh.planned")}</small></p>
      {v.realTime && <small>{t("veh.note")}</small>}
    </>
  );
}
