// The board on top, like the display above a platform. The engine says which one (view.board); here it only gets its look.

import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { goBack } from "../../app/stores/view.ts";
import { now } from "../../core/clock.ts";
import type { Ride } from "../../../../shared/contracts.ts";
import { IconButton } from "../../ui/Button.tsx";
import { cx } from "../../ui/cx.ts";
import { useT } from "../../ui/T.tsx";
import { useTick } from "../../ui/Ticking.tsx";
import { useRideInfo, type BoardView } from "../ride/index.ts";
import { Rail, railSpan } from "../station/index.ts";
import { Arrived, LastWalk } from "./boards/Arrived.tsx";
import { Ask, Boarding, Heading, Leave, Moved, Waiting, Waits } from "./boards/Before.tsx";
import { Act, Acts } from "./boards/parts.tsx";
import { Alight, Onboard, Ready } from "./boards/Riding.tsx";
import { Run } from "./boards/Run.tsx";
import { Broken, Calm, CatchUp, Look, Missed, Past } from "./boards/Trouble.tsx";
import "./tokens.css";
import css from "./LiveBoard.module.css";

function draw(b: BoardView): ReactNode {
  switch (b.board) {
    case "leave": return <Leave b={b} />;
    case "heading": return <Heading b={b} />;
    case "run": return <Run b={b} />;
    case "calm": return <Calm b={b} />;
    case "waiting": return <Waiting b={b} />;
    case "moved": return <Moved b={b} />;
    case "boarding": return <Boarding b={b} />;
    case "ask": return <Ask b={b} />;
    case "waits": return <Waits b={b} />;
    case "onboard": return <Onboard b={b} />;
    case "ready": return <Ready b={b} />;
    case "alight": return <Alight b={b} />;
    case "broken": return <Broken b={b} />;
    case "missed": return <Missed b={b} />;
    case "catchUp": return <CatchUp b={b} />;
    case "look": return <Look b={b} />;
    case "past": return <Past b={b} />;
    case "lastWalk": return <LastWalk b={b} />;
    case "arrived": return <Arrived b={b} />;
  }
}
/** Its colour says it before anybody has read a word. Everything else is blue. */
const LOOK: Partial<Record<BoardView["board"], string | undefined>> = { alight: css.yellow, broken: css.red, moved: css.red, ready: css.ready, run: css.dash, arrived: css.done };

/** Your platform as a track with your train on its way. Phones show 15 minutes, computers 20. */
function Track({ ride }: { ride: Ride }) {
  const trains = useMemo(() => [ride], [ride]), near = useTick(() => Date.parse(ride.dep) - now() <= railSpan() * 60_000);
  return near ? <div className={css.rail} aria-hidden="true"><div><Rail trains={trains} /></div></div> : null;
}

/** The button you just used is gone: the focus goes to what the board says now, not to the top of the page. */
function useFocusKept() {
  const el = useRef<HTMLDivElement>(null), last = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const had = last.current;
    if (!had || had.isConnected) return;
    last.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const again = el.current?.querySelector<HTMLElement>(`[data-do="${had.dataset.do ?? ""}"]`);
    (again ?? el.current?.closest<HTMLElement>("#board"))?.focus({ preventScroll: true });
  });
  return { ref: el, onFocus: (e: React.FocusEvent<HTMLElement>) => { last.current = e.target; }, onBlur: (e: React.FocusEvent<HTMLElement>) => { if (e.target.isConnected && document.hasFocus()) last.current = null; } };
}

export function LiveBoard() {
  const t = useT(), view = useRideInfo((s) => s.view), kept = useFocusKept();
  const board = view?.board, scroll = useRef(board?.board);
  useLayoutEffect(() => { // another board starts at its top
    if (scroll.current !== board?.board && kept.ref.current) kept.ref.current.scrollTop = 0;
    scroll.current = board?.board;
  });
  if (!view || !board) return null;
  return (
    <div {...kept} className={cx(css.board, LOOK[board.board], board.board === "run" && board.run.verdict === "ok" && css.made)} data-board={board.board} data-ringing={board.ringing || undefined}>
      <div className={css.bar}><IconButton icon="back" label={t("back")} onClick={goBack} /></div>
      <div className={css.in}>{draw(board)}</div>
      {view.rail && <Track key={view.rail.tripId} ride={view.rail} />}
      {board.ringing && <div className={css.awake}><Acts><Act send="awake">{t("al.awake")}</Act></Acts></div>}
    </div>
  );
}
