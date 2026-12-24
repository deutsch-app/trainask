import { useMe } from "../../app/stores/me.ts";
import { cx } from "../../ui/cx.ts";
import { useT } from "../../ui/T.tsx";
import { device } from "../device/index.ts";
import css from "./LocationLine.module.css";

/** Where the trip starts if the question names no start. A tap asks for the location again. */
export function LocationLine() {
  const t = useT(), known = useMe((s) => !!s.pos), location = useMe((s) => s.location), can = "geolocation" in navigator;
  const key = !can ? "loc.off" : known ? "loc.on" : location === "searching" ? "sense.searching" : location === "denied" ? "loc.blocked" : "loc.ask";
  return (
    <button type="button" aria-disabled={known || !can} className={cx(css.loc, known && css.ok, key === "loc.ask" && css.ask)} onClick={() => { if (can && !known) void device.locate(); }}>
      <i /><span>{t(key)}</span>
    </button>
  );
}
