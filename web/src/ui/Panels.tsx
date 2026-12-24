// Draws what ui/panels.ts opens. Mounted once by every screen from which it can be opened.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { api } from "../app/api.ts";
import { setSetting, useSettings } from "../app/stores/settings.ts";
import type { TextKey } from "../core/i18n/index.ts";
import { AI_KEY } from "../core/storage.ts";
import { Button } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";
import { Icon } from "./Icon.tsx";
import { setMyPlace, useMyPlaces } from "./myPlaces.ts";
import { closePanel, usePanel, type PlaceName } from "./panels.ts";
import { useT } from "./T.tsx";
import { toast } from "./toast.ts";
import css from "./Panels.module.css";

type Then = (() => void) | null;
/** The panel is gone (and has given the focus back) before what comes next moves the focus. */
const closeNow = () => flushSync(closePanel);

export function Panels() {
  const t = useT(), { panel } = usePanel();
  if (!panel) return null;
  return panel.is === "place"
    ? <Dialog title={t("place.title", { place: t(`place.${panel.place}`) })} onClose={closePanel}><PlaceForm place={panel.place} then={panel.then} /></Dialog>
    : <Dialog title={t("key.title")} onClose={closePanel}><KeyGuide then={panel.then} /></Dialog>;
}

function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return <form className={css.form} noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>;
}

function PlaceForm({ place, then }: { place: PlaceName; then: Then }) {
  const t = useT(), box = useRef<HTMLInputElement>(null), saved = useMyPlaces((s) => s.places[place]);
  useEffect(() => box.current?.focus(), []);
  const save = () => {
    const address = box.current?.value.trim() ?? "";
    setMyPlace(place, address);
    closeNow();
    if (address) then?.();
  };
  return (
    <>
      {then && <p className={css.lead}>{t("place.missing", { place: t(`place.${place}`) })}</p>}
      <Form onSubmit={save}>
        <input ref={box} name="address" autoComplete="street-address" defaultValue={saved ?? ""} placeholder={t("place.ph")} aria-label={t("place.ph")} />
        <Button look="main" submit>{t("save")}</Button>
      </Form>
    </>
  );
}

/** When the app's shared AI has used up its free questions, a visitor can go on with a free Groq key of their own. It is kept in this browser only. */
function KeyGuide({ then }: { then: Then }) {
  const t = useT(), id = useId(), has = useSettings((s) => s.aiKey), box = useRef<HTMLInputElement>(null), open = useRef(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState<TextKey | null>(null), problem = useRef<HTMLParagraphElement>(null);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  useEffect(() => { if (error) problem.current?.scrollIntoView?.({ block: "nearest" }); }, [error]);

  const wrong = (text: TextKey) => { setError(text); box.current?.focus(); };
  async function save() {
    if (busy) return;
    const key = (box.current?.value ?? "").replace(/\s/g, ""); // copied with a space or a line break
    if (!AI_KEY.test(key)) return wrong(key ? "key.form" : "key.empty");
    setError(null);
    setBusy(true);
    const answer = await api.key(key);
    if (!open.current) return; // closed meanwhile: not wanted any more
    setBusy(false);
    if (answer === "refused") return wrong("key.refused");
    if (answer === "offline") return wrong("err.offline");
    const kept = setSetting("aiKey", key), good = kept && answer === "ok"; // some private windows save nothing
    closeNow();
    toast(t(!kept ? "key.thisVisit" : good ? "key.saved" : "key.unchecked"), good ? "good" : "warn");
    then?.();
  }
  const remove = () => { setSetting("aiKey", null); closeNow(); toast(t("key.removed")); };

  return (
    <>
      <p>{t("key.why")}</p>
      {has && <p className={css.on}><Icon name="check" size={20} /><span>{t("key.on", { end: has.slice(-4) })}</span></p>}
      <ol className={css.steps}>
        <li><a href="https://console.groq.com/keys" target="_blank" rel="noopener">console.groq.com/keys</a> {t("key.step1")}</li>
        <li>{t("key.step2")}</li><li>{t("key.step3")}</li><li>{t("key.step4")}</li>
      </ol>
      <Form onSubmit={() => void save()}>
        <input ref={box} type="text" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="gsk_…" aria-label={t("key.title")} aria-describedby={id} />
        <p id={id} ref={problem} role="alert" className={css.error}>{error && t(error)}</p>
        <Button look="main" submit disabled={busy}>{t(busy ? "key.checking" : "key.save")}</Button>
        {has && <Button look="quiet" onClick={remove}>{t("key.remove")}</Button>}
      </Form>
      <p className={css.fine}>{t("key.privacy")}</p>
    </>
  );
}
