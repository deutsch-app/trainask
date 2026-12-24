import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { VehicleAnswer } from "../../../../shared/contracts.ts";
import { useMe } from "../../app/stores/me.ts";
import { onTick } from "../../app/ticker.ts";
import { now } from "../../core/clock.ts";
import { iconOf } from "../../core/transport.ts";
import { smallMap, travelIcon } from "../map/index.ts";
import { liveMap } from "./draw.ts";
import css from "./vehicle.module.css";

/** Without the map library there is no map: strip and text say the same. */
export function VehicleMap({ v, mine }: { v: VehicleAnswer; mine: ReadonlySet<string> }) {
  const box = useRef<HTMLDivElement>(null), live = useRef<ReturnType<typeof liveMap>>(null), [none, setNone] = useState(false);
  const symbol = iconOf(v.mode);
  const show = useEffectEvent(() => live.current?.show(v, mine, useMe.getState().pos, now()));

  useEffect(() => {
    let over = false, remove = () => {};
    const el = document.createElement("div"); // its own each time: the old map needs a moment to go
    el.style.height = "100%";
    box.current!.append(el);
    smallMap(el).then((got) => {
      if (over) return got?.remove();
      if (!got) return setNone(true);
      live.current = liveMap(got.L, got.map, travelIcon(got.L, symbol), css.name ?? "");
      remove = () => { live.current = null; got.remove(); };
      show();
    }, () => { if (!over) setNone(true); });
    const stop = onTick(() => live.current?.move(now()));
    return () => { over = true; stop(); remove(); el.remove(); };
  }, [symbol]);
  useEffect(() => show(), [v, mine]);

  return none ? null : <div ref={box} className={css.map} />;
}
