// What the results screen shows until there is a list: searching, what went wrong with the way on, or a question back.

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useSettings } from "../../app/stores/settings.ts";
import { short } from "../../core/format.ts";
import { Button } from "../../ui/Button.tsx";
import { cx } from "../../ui/cx.ts";
import { openKey } from "../../ui/panels.ts";
import { useT } from "../../ui/T.tsx";
import type { AskChoose } from "../../../../shared/contracts.ts";
import { editQuestion, goOnWith, repeat, useAsking } from "./ask.ts";
import { MissingEnd } from "./MissingEnd.tsx";
import { Searching } from "./Searching.tsx";
import css from "./Questions.module.css";

export function SearchState() {
  const { nr, busy, problem, choose } = useAsking(), end = problem?.needTo ? "to" : problem?.needStart ? "from" : null;
  if (busy) return <Searching key={nr} />;
  if (!problem && !choose) return null;
  return <KeepPlace key={nr}>{choose ? <WhichTrip {...choose} /> : end ? <MissingEnd end={end} /> : <Trouble />}</KeepPlace>;
}

/** When this goes away while something in it has the focus, the screen gets it: otherwise the keyboard starts at the top of the page. */
function KeepPlace({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    return () => { if (el.contains(document.activeElement)) el.closest<HTMLElement>("section[tabindex='-1']")?.focus({ preventScroll: true }); };
  }, []);
  return <div ref={box}>{children}</div>;
}

/** The question has several trips. two: it has just two places, and nothing says which one is the start. */
function WhichTrip({ choose, two }: AskChoose) {
  const t = useT();
  return (
    <section className={css.question} aria-labelledby="which-trip">
      <h2 id="which-trip">{t(two ? "choose.two" : "choose.lead")}</h2>
      <div className={css.stack}>{choose.map((x, i) => <Button key={i} wide onClick={() => void goOnWith({ trip: i })}><span>{x.from ? short(x.from) : t("loc.yours")} → {short(x.to)}</span></Button>)}</div>
    </section>
  );
}

function Trouble() {
  const t = useT(), { problem, why, retry, tooMany } = useAsking(), ownKey = useSettings((s) => !!s.aiKey);
  if (!problem) return null;
  const text = why ? t(`err.${why}`) : problem.error, noAI = problem.noAI || problem.keyRefused;
  if (problem.justWalk) return <p role="alert" className={cx(css.error, css.good)}>{text}</p>; // good news, not an error
  return (
    <>
      <p role="alert" className={css.error}>{text}</p>
      {noAI ? (
        <div className={css.hint}>
          <p>{t(problem.keyRefused ? "ai.refused" : ownKey ? "ai.bothDown" : "ai.down")}</p>
          <Button look="main" wide onClick={() => openKey(() => void repeat())}>{t(ownKey ? "key.change" : "key.use")}</Button>
        </div>
      ) : !tooMany && <Button look="main" wide className={css.way} onClick={() => { if (retry) void repeat(); else editQuestion(); }}>{t(retry ? "err.again" : "err.edit")}</Button>}
    </>
  );
}
