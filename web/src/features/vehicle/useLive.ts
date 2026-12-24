import { useEffect, useState } from "react";
import type { VehicleAnswer } from "../../../../shared/contracts.ts";
import { api, errorText } from "../../app/api.ts";
import { onTick } from "../../app/ticker.ts";

const EVERY = 15_000;
export interface Live { v: VehicleAnswer | null; /** when it was checked (real time, ms) */ at: number; /** only while there is nothing to show */ error: string }

/** The vehicle's live times, fresh every 15 s. Later failures keep the last ones; answers for a closed popup are dropped. */
export function useLive(tripId: string): Live {
  const [live, setLive] = useState<Live>({ v: null, at: 0, error: "" });
  useEffect(() => {
    const over = new AbortController();
    let asked = 0, busy = false;
    const load = async () => {
      busy = true;
      asked = Date.now();
      try {
        const v = await api.vehicle(tripId, over.signal);
        if (!over.signal.aborted) setLive({ v, at: Date.now(), error: "" });
      } catch (e) {
        if (!over.signal.aborted) setLive((s) => (s.v ? s : { ...s, error: errorText(e) }));
      } finally { busy = false; }
    };
    void load();
    const stop = onTick(() => { if (!busy && Date.now() - asked >= EVERY) void load(); });
    return () => { stop(); over.abort(); };
  }, [tripId]);
  return live;
}
