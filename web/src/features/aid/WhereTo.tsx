import { useEffect, useRef, useState } from "react";
import type { AskAnswer, End, Problem } from "../../../../shared/contracts.ts";
import { api, errorText } from "../../app/api.ts";
import { useMe } from "../../app/stores/me.ts";
import { useSearch } from "../../app/stores/search.ts";
import { useSettings } from "../../app/stores/settings.ts";
import { Button } from "../../ui/Button.tsx";
import { useT } from "../../ui/T.tsx";
import { boardVehicle, type Plan } from "./open.ts";
import css from "./aid.module.css";

/** The search finds the place; the route itself is planned from the vehicle. */
function placeIn(data: AskAnswer | Problem): End | null {
  if ("query" in data) return data.query.to;
  const to = "understood" in data ? data.understood?.to : null;
  return to?.place ? { name: to.name, place: to.place } : null;
}

/** You're in something, and nobody knows where you're going. What you typed stays, also without internet. */
export function WhereTo({ plan }: { plan: Plan }) {
  const t = useT(), input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [name, setName] = useState(() => useSearch.getState().query?.to.name ?? ""), stop = useRef<AbortController>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); return () => stop.current?.abort(); }, []); // the last place you asked for, typed over at once

  const ask = async (to: string) => {
    const { signal } = stop.current = new AbortController(), { pos } = useMe.getState();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.ask({ text: pos ? t("q.to", { to }) : t("q.fromTo", { from: plan.vehicle.stop, to }), dticket: useSettings.getState().dticket, ...pos }, signal);
      if (signal.aborted) return;
      const place = placeIn(data);
      if (place) return void boardVehicle(plan.vehicle, place, plan);
      setError(("error" in data && data.error) || t("err.generic"));
    } catch (e) { if (signal.aborted) return; setError(errorText(e)); }
    setBusy(false);
  };
  return (
    <>
      <form className={css.ask} onSubmit={(e) => { e.preventDefault(); if (name.trim() && !busy) void ask(name.trim()); }}>
        <input ref={input} autoComplete="off" value={name} placeholder={t("q.ph")} aria-label={t("q.ph")} required onChange={(e) => setName(e.target.value)} />
        <Button look="main" submit disabled={busy}>{t("on.plan")}</Button>
      </form>
      <p className="late" role="alert">{error}</p>
    </>
  );
}
