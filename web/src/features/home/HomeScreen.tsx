// The first screen from top to bottom. Search box, station and dialogs belong to others; here is what stands around them.

import { LANGS, setLang } from "../../core/i18n/index.ts";
import { isLive, useRide } from "../../app/stores/ride.ts";
import { show } from "../../app/stores/view.ts";
import { Panels } from "../../ui/Panels.tsx";
import { useLang, useT } from "../../ui/T.tsx";
import { useIsPhone } from "../../ui/useMedia.ts";
import { SearchBox } from "../search/index.ts";
import { StationBoard } from "../station/index.ts";
import { About } from "./About.tsx";
import { InstallButton } from "./InstallButton.tsx";
import { RouteCard } from "./RouteCard.tsx";
import { Shortcuts } from "./Shortcuts.tsx";
import css from "./HomeScreen.module.css";

export function HomeScreen() {
  const t = useT(), phone = useIsPhone(), live = useRide(isLive);
  return (
    <div className={css.home}>
      <header className={css.bar}>
        <b className={css.brand}>TrainAsk</b>
        <InstallButton className={css.install} />
        <LangSwitch />
      </header>
      {live && <button type="button" className={css.resume} onClick={() => show("live")}><span>{t("home.resume")}</span><b>{t("home.resumeGo")}</b></button>}
      <div className={css.start}>{/* on phones the wishes of the search box open over the shortcuts, so both share this box */}
        <SearchBox />
        <Shortcuts />
      </div>
      <RouteCard />
      {phone && <StationBoard />}
      <About />
      <p className={css.foot}>{t("footer")}</p>
      <Panels />
    </div>
  );
}

function LangSwitch() {
  const t = useT(), current = useLang();
  return (
    <div className={css.langs} role="group" aria-label={t("lang.aria")}>
      {LANGS.map((lang) => <button key={lang} type="button" lang={lang} aria-pressed={lang === current} onClick={() => setLang(lang)}>{lang.toUpperCase()}</button>)}
    </div>
  );
}
