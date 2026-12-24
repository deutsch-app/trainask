// Deutschlandticket, fastest, fewest changes, more time: always in sight; and three questions to try.

import type { Prefer } from "../../../../shared/contracts.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { setSetting, useSettings } from "../../app/stores/settings.ts";
import { storage } from "../../core/storage.ts";
import { Chip } from "../../ui/Button.tsx";
import { useMyRoute } from "../../ui/myRoute.ts";
import { useT } from "../../ui/T.tsx";
import { askBox } from "./ask.ts";
import css from "./Wishes.module.css";

/** None of them starts a search. The first two exclude each other and are forgotten, the others are remembered. */
export function Wishes() {
  const t = useT(), prefer = useSearch((s) => s.prefer), { dticket, moreTime } = useSettings();
  const wish = (mine: Prefer) => ({ on: prefer === mine, onClick: () => search.setPrefer(prefer === mine ? null : mine) });
  return (
    <div className={css.wishes}>
      <Chip on={dticket} aria-label="Deutschlandticket" onClick={() => setSetting("dticket", !dticket)}>D-Ticket</Chip>
      <Chip {...wish("fastest")}>{t("tg.fastest")}</Chip>
      <Chip {...wish("fewest_changes")}>{t("tg.fewest")}</Chip>
      <Chip on={moreTime} aria-label={t("mt.aria")} onClick={() => setSetting("moreTime", !moreTime)}>{t("mt.chip")}</Chip>
    </div>
  );
}

/** Only until you know how it works. */
export function useNewHere(): boolean {
  const route = useMyRoute((s) => s.route);
  return !route && !storage.get("recent").length;
}
export function Examples() {
  const t = useT();
  return <div className={css.examples}>{(["ex.1", "ex.2", "ex.3"] as const).map((key) => <Chip key={key} onClick={() => askBox(t(key))}>{t(key)}</Chip>)}</div>;
}
