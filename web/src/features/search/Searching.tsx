import { useEffect, useState } from "react";
import { useT } from "../../ui/T.tsx";
import css from "./Searching.module.css";

const SLOW = 4000;

/** A small train instead of a blinking box, and two empty cards. */
export function Searching() {
  const t = useT(), [slow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), SLOW); return () => clearTimeout(timer); }, []);
  return (
    <div>
      <div className={css.busy}><p role="status">{t(slow ? "ld.slow" : "ld.busy")}</p><span className={css.rail} aria-hidden="true"><span className={css.train}><b /><i /><i /></span></span></div>
      <div className={css.pane} /><div className={css.pane} />
    </div>
  );
}
