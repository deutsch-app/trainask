// Home and Work, "I'm already on board", the places you went to lately. On phones one row of pills you can push sideways.

import { useSearch } from "../../app/stores/search.ts";
import { storage, type Recent } from "../../core/storage.ts";
import { IconButton } from "../../ui/Button.tsx";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useMyPlaces } from "../../ui/myPlaces.ts";
import { openPlace, type PlaceName } from "../../ui/panels.ts";
import { useT } from "../../ui/T.tsx";
import { openAid } from "../aid/index.ts";
import { ask } from "../search/index.ts";
import tile from "./tile.module.css";
import css from "./Shortcuts.module.css";

export function Shortcuts() {
  const t = useT();
  useSearch((s) => s.trips); // an answer that comes while you are back here adds a place
  const recent = storage.get("recent");
  const again = ({ from, to }: Recent) => ask(from ? t("q.fromTo", { from: from.name, to: to.name }) : t("q.to", { to: to.name }), { picks: { toPick: to, ...(from && { fromPick: from }) } });
  return (
    <div className={css.shortcuts}>
      <div className={css.places}><MyPlace name="home" /><MyPlace name="work" /></div>
      <button type="button" className={cx(tile.tile, css.aboard)} onClick={() => openAid("which")}>
        <Icon name="train" size={26} /><span><b className={css.long}>{t("home.aboard")}</b><b className={css.brief}>{t("st.aboard")}</b><small>{t("home.aboardSub")}</small></span>
      </button>
      {recent.length > 0 && (
        <section className={css.recentbox}>
          <h2>{t("home.recent")}</h2>
          <ul className={css.recent}>
            {recent.map((r) => (
              <li key={`${r.from?.place}|${r.to.place}`}>
                <button type="button" className={css.rec} onClick={() => void again(r)}>
                  <Icon name="clock" size={22} /><span><b>{r.to.name}</b>{r.from && <small>{t("und.from")} {r.from.name}</small>}</span><Icon name="right" size={20} className={css.arrow} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function MyPlace({ name }: { name: PlaceName }) {
  const t = useT(), address = useMyPlaces((s) => s.places[name]), title = t(`place.${name}`);
  return (
    <span className={cx(css.place, !address && css.empty)}>
      <button type="button" className={css.go} onClick={() => (address ? void ask(t("q.to", { to: address })) : openPlace(name))}>
        <Icon name={name} size={26} /><span><b>{title}</b><small>{address ?? t("place.add")}</small></span>
      </button>
      {address && <IconButton icon="edit" size={18} label={t("place.change", { place: title })} onClick={() => openPlace(name)} />}
    </span>
  );
}
