// Fastest, fewest changes, Deutschlandticket, more time; and three questions to try.

import type { Prefer } from "../../../../shared/contracts.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { setSetting, useSettings } from "../../app/stores/settings.ts";
import { storage } from "../../core/storage.ts";
import { Chip } from "../../ui/Button.tsx";
import { useMyRoute } from "../../ui/myRoute.ts";
import { useT } from "../../ui/T.tsx";
import { askBox } from "./ask.ts";
import css from "./Wishes.module.css";

const TICKET = "D-Ticket"; // the same in both languages

/** None of them starts a search. The first two exclude each other and are forgotten, the others are remembered. */
export function Wishes() {
  const t = useT(), prefer = useSearch((s) => s.prefer), { dticket, moreTime } = useSettings();
  const wish = (mine: Prefer) => ({ on: prefer === mine, onClick: () => search.setPrefer(prefer === mine ? null : mine) });
  return (
    <div className={css.wishes}>
      <Chip {...wish("fastest")}>{t("tg.fastest")}</Chip>
      <Chip {...wish("fewest_changes")}>{t("tg.fewest")}</Chip>
      <Chip on={dticket} aria-label="Deutschlandticket" onClick={() => setSetting("dticket", !dticket)}>{TICKET}</Chip>
      <Chip on={moreTime} aria-label={t("mt.aria")} onClick={() => setSetting("moreTime", !moreTime)}>{t("mt.chip")}</Chip>
    </div>
  );
}

/** Phones: the wishes that are on, readable while they are folded away. */
export function WishesOn({ onOpen }: { onOpen: () => void }) {
  const t = useT(), prefer = useSearch((s) => s.prefer), { dticket, moreTime } = useSettings();
  const on = [prefer === "fastest" && t("tg.fastest"), prefer === "fewest_changes" && t("tg.fewest"), dticket && TICKET, moreTime && t("mt.chip")].filter(Boolean).join(" · ");
  return on ? <button type="button" className={css.on} onClick={onOpen}>{on}</button> : null;
}

/** Only until you know how it works. */
export function Examples() {
  const t = useT(), route = useMyRoute((s) => s.route);
  if (route || storage.get("recent").length) return null;
  return <div className={css.examples}>{(["ex.1", "ex.2", "ex.3"] as const).map((key) => <Chip key={key} onClick={() => askBox(t(key))}>{t(key)}</Chip>)}</div>;
}
