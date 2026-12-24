import type { Leg, Step } from "../../../../shared/contracts.ts";
import { isRide, levelText, stepTextOr } from "../../core/transport.ts";
import { tidySteps, walkTitle } from "../../core/walk.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useT } from "../../ui/T.tsx";
import { Gauge, IfMissed } from "./Change.tsx";
import { showStep } from "./showStep.ts";
import css from "./Timeline.module.css";

function Direction({ step: s }: { step: Step }) {
  useT();
  const floor = s.toLevel != null && s.fromLevel != null && s.toLevel !== s.fromLevel && Number.isInteger(s.toLevel);
  return <li>{stepTextOr(s.dir)}{s.street && `, ${s.street}`}{s.meters > 0 && <> <small>{Math.round(s.meters)} m</small></>}{floor && ` → ${levelText(s.toLevel)}`}</li>;
}

/** A walk: tap it to see it on the map. Directions fold out. */
export function WalkRow({ legs, li }: { legs: Leg[]; li: number }) {
  const t = useT(), [title, sub] = walkTitle(legs, li), steps = tidySteps(legs[li]!.steps), next = legs[li + 1];
  return (
    <>
      <button type="button" className={css.tap} onClick={() => showStep(li)}><Icon name="walk" size={22} /><span><b>{title}</b><small>{sub}</small></span></button>
      {next && isRide(next) && <><Gauge legs={legs} li={li + 1} /><IfMissed legs={legs} li={li + 1} /></>}
      {steps.length > 0 && <details><summary>{t("walk.steps", { n: steps.length })}</summary><ol className={css.steps}>{steps.map((s, i) => <Direction key={i} step={s} />)}</ol></details>}
    </>
  );
}
