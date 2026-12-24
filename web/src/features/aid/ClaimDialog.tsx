import { useRef, useState } from "react";
import { useRide } from "../../app/stores/ride.ts";
import { useSettings } from "../../app/stores/settings.ts";
import { Button } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { useT } from "../../ui/T.tsx";
import { useRideInfo } from "../ride/index.ts";
import { claimData, claimText, FORM } from "./claim.ts";
import { closeAid } from "./open.ts";
import css from "./aid.module.css";

export function ClaimDialog() {
  const t = useT(), { promise, run } = useRide(), dticket = useSettings((s) => s.dticket), list = useRef<HTMLDListElement>(null);
  const [copied, setCopied] = useState<"copied" | "marked" | null>(null);
  const [end] = useState(() => { const board = useRideInfo.getState().view?.board; return board?.board === "arrived" ? board.end : null; });
  if (!promise?.rides.length || !end) return null;
  const data = claimData(promise, end);
  /** Copy it, or mark it so you can copy it yourself. */
  const copy = async () => {
    try { await navigator.clipboard.writeText(claimText(data)); return setCopied("copied"); } catch { /* not allowed here */ }
    if (list.current) getSelection()?.selectAllChildren(list.current);
    setCopied("marked");
  };
  return (
    <Dialog title={t("mb.title")} onClose={closeAid}>
      <p>{t("mb.text")}</p>
      <p className={css.sum}>{t((run?.query.dticket ?? dticket) ? "mb.dt" : "mb.single")}</p>
      <p className={css.sub}>{t("mb.only")}</p>
      <h3>{t("mb.data")}</h3>
      <dl className={css.data} ref={list}>{data.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className={css.sub}>{t("mb.check")}</p>
      <div className={css.stack}>
        {/* the message stands in the button: a toast would lie behind the panel */}
        <Button look="main" icon={copied === "copied" ? "check" : undefined} onClick={() => void copy()}><span aria-live="polite">{t(copied ? `mb.${copied}` : "mb.copy")}</span></Button>
        <a className={css.link} href={FORM} target="_blank" rel="noopener noreferrer">{t("mb.link")}</a>
      </div>
    </Dialog>
  );
}
