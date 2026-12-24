import { useEffect, useRef, useState } from "react";
import { useView } from "../../app/stores/view.ts";
import { cx } from "../../ui/cx.ts";
import { useT } from "../../ui/T.tsx";
import { connectMap } from "./connect.ts";
import { forgetTap } from "./focus.ts";
import { tripMap } from "./load.ts";
import "./tokens.css";
import css from "./map.module.css";

/** The big map with the trip on screen. Only drawn while it can be seen. */
export function MapPanel() {
  const t = useT(), host = useRef<HTMLDivElement>(null), full = useView((s) => s.bigMap), [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false, stop: (() => void) | null = null;
    const open = () => tripMap().then((map) => {
      if (gone || stop) return;
      setFailed(false);
      host.current?.append(map.el);
      const end = connectMap(map);
      stop = () => { end(); map.el.remove(); };
    }, () => { if (!gone) setFailed(true); });
    addEventListener("online", open); // no connection so far: once more when it's back
    void open();
    return () => { gone = true; removeEventListener("online", open); stop?.(); forgetTap(); };
  }, []);
  useEffect(() => (full ? forgetTap : undefined), [full]); // closed, maybe before the map was there: no step any more
  return (
    <div className={cx(css.host, full && css.full)} role="region" aria-label={t("map.aria")} ref={host}>
      {failed && <p className={css.none}>{t("map.none")}</p>}
    </div>
  );
}
