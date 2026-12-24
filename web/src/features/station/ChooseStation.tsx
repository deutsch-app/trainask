// "Which station?": type a name, or tap one you looked at, travelled from, or the one near you.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Here, StationAsk, StationKind, StopHint } from "../../../../shared/contracts.ts";
import { errorText } from "../../app/api.ts";
import { useMe } from "../../app/stores/me.ts";
import { short } from "../../core/format.ts";
import { pointOf } from "../../core/geo.ts";
import { Button, Chip } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { useT } from "../../ui/T.tsx";
import { SuggestList, useSuggestions } from "../search/index.ts";
import { cancelPick, pick, pickNear } from "./engine.ts";
import { recentStations } from "./recent.ts";
import { useStation } from "./store.ts";
import css from "./station.module.css";

export function ChooseStation({ onClose }: { onClose: () => void }) {
  const t = useT(), pos = useMe((s) => s.pos), { data, name, kind } = useStation();
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), input = useRef<HTMLInputElement>(null);
  const [recent] = useState(() => recentStations(name));
  const around = useMemo((): Here | null => { const p = pointOf(data?.place || "-"); return pos ?? (p && { lat: p[0], lon: p[1] }); }, [pos, data?.place]);
  useLayoutEffect(() => { input.current?.focus(); return cancelPick; }, []); // closed while it loads: you changed your mind

  async function show(ask: StationAsk, want: StationKind = kind) {
    setBusy(true);
    setError("");
    try { if (await pick(ask, want)) onClose(); } catch (e) { setError(navigator.onLine === false ? t("err.offline") : errorText(e)); } finally { setBusy(false); }
  }
  /** Exactly this stop; one without trains is shown with its buses and trams. */
  const take = (hit: StopHint) => void show(hit.lat != null && hit.lon != null ? { lat: hit.lat, lon: hit.lon } : { name: hit.name }, hit.rail ? kind : "road");
  const s = useSuggestions({
    text, near: around, onPick: take, none: true, start: true,
    mine: !!pos, head: pos ? t("sg.near") : t("sg.around", { name: short(name) }), // the distances are yours only if we know where you are
  });

  return (
    <Dialog title={t("st.pick")} onClose={onClose}>
      <form className={css.form} onSubmit={(e) => {
        e.preventDefault();
        const hit = s.best(), typed = text.trim();
        if (busy) return;
        if (hit) take(hit); else if (typed) void show({ name: typed });
      }}>
        <input ref={input} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} required maxLength={100} placeholder={t("st.pickPh")} aria-label={t("st.pickPh")}
          value={text} onChange={(e) => { setText(e.target.value); s.typed(e.target.value); }} {...s.input} />
        <SuggestList of={s} label={t("st.pick")} yellow />
        <p className="late" role="alert" hidden={!error}>{error}</p>
        <Button look="main" submit disabled={busy}>{t("st.show")}</Button>
      </form>
      {!text.trim() && recent.length > 0 && <div className={css.chips}>{recent.map((r) => <Chip key={r.name} disabled={busy} onClick={() => void show(r.ask)}>{short(r.name)}</Chip>)}</div>}
      {!text.trim() && pos && <div className={css.around}><Button icon="pin" onClick={() => { pickNear(); onClose(); }}>{t("st.near")}</Button></div>}
    </Dialog>
  );
}
