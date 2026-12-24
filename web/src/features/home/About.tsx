import { useSettings } from "../../app/stores/settings.ts";
import { Icon } from "../../ui/Icon.tsx";
import { openKey } from "../../ui/panels.ts";
import { useT } from "../../ui/T.tsx";
import button from "../../ui/Button.module.css";
import { cx } from "../../ui/cx.ts";
import tile from "./tile.module.css";
import css from "./About.module.css";

const GITHUB = "https://github.com/deutsch-app/trainask";

export function About() {
  const t = useT(), key = useSettings((s) => s.aiKey);
  return (
    <section className={css.about} aria-labelledby="about">
      <h2 id="about">{t("about.title")}</h2>
      <p>{t("about.text")}</p>
      <div className={css.links}>
        <a className={button.btn} href={GITHUB} target="_blank" rel="noopener"><Icon name="github" size={22} /><span>{t("about.github")}</span></a>
        <a className={button.btn} href={`${GITHUB}/issues/new`} target="_blank" rel="noopener"><Icon name="bug" size={20} /><span>{t("about.report")}</span></a>
      </div>
      <button type="button" className={cx(tile.tile, css.key)} onClick={() => openKey()}>
        <Icon name="key" size={26} /><span><b>{t("key.title")}</b><small>{key ? t("key.on", { end: key.slice(-4) }) : t("key.off")}</small></span>
      </button>
    </section>
  );
}
