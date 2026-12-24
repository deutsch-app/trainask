import { useState } from "react";
import type { AtStop } from "../../../../shared/contracts.ts";
import { Button, Chip } from "../../ui/Button.tsx";
import { useT } from "../../ui/T.tsx";
import { knownStops } from "./finder.ts";
import css from "./aid.module.css";

/** Without GPS: name the stop where you got on, or the next one. place: known already, null: only a name. */
export function StopForm({ error, busy, onName }: { error: string; busy: boolean; onName: (name: string, place: AtStop | null) => void }) {
  const t = useT(), [name, setName] = useState(""), [known] = useState(knownStops);
  return (
    <>
      <form className={css.ask} onSubmit={(e) => { e.preventDefault(); if (name.trim()) onName(name.trim(), null); }}>
        <label htmlFor="on-stop">{t("on.stopHint")}</label>
        <input id="on-stop" autoComplete="off" value={name} placeholder={t("on.stopPh")} required onChange={(e) => setName(e.target.value)} />
        <Button look="main" submit aria-busy={busy}>{t("on.stopGo")}{busy && " …"}</Button>
      </form>
      {error && <p className="late" role="alert">{error}</p>}
      <div className={css.chips}>{known.map((x) => <Chip key={x.name} onClick={() => { setName(x.name); onName(x.name, x.place); }}>{x.name}</Chip>)}</div>
    </>
  );
}
