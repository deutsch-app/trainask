// The small signs that appear everywhere: a line, a platform, a note, a clock time.

import type { ReactNode } from "react";
import type { Mode } from "../../../shared/contracts.ts";
import { hm, lateLook, mins } from "../core/time.ts";
import { kindOf, stopWord, trackMoved, trackText, type Kind } from "../core/transport.ts";
import { cx } from "./cx.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { useT } from "./T.tsx";
import css from "./signs.module.css";

const LOOK: Record<Kind, string | undefined> = { train: css.train, "S-Bahn": css.s, "U-Bahn": css.u, tram: css.tram, bus: css.bus, ferry: css.ferry, walk: css.train };
/** "S3" as its sign. */
export const LineBadge = ({ line, mode, className }: { line: string; mode: Mode; className?: string }) => <span className={cx(css.ln, LOOK[kindOf(mode)], className)}>{line}</span>;

/** "Platform 7", red with "new" when it isn't the planned one. Nothing if nobody knows it. For the arrival: track={leg.toTrack} planned={null}. */
export function PlatformSign({ ride, track = ride.track, planned = ride.trackPlanned }: { ride: { mode: Mode; track: string; trackPlanned?: string }; track?: string; planned?: string | null }) {
  const t = useT();
  if (!track) return null;
  const moved = trackMoved(ride, track, planned);
  return <span className={cx(css.plat, moved && css.moved)}><small>{stopWord(ride)}</small><b>{trackText(track)}</b>{moved && <small className={css.new}>{t("new")}</small>}</span>;
}

/** A clock time: a minute or two late is a small "+1"; from 3 minutes on the time is red, the planned one struck through. */
export function Clock({ at, planned }: { at: string; planned?: string | null }) {
  const late = planned ? mins(planned, at) : 0, look = lateLook(late);
  if (look === "late") return <><span className="late">{hm(at)}</span> <s className="was">{hm(planned)}</s></>;
  return look === "few" ? <>{hm(at)} <small className="few">+{late}</small></> : <>{hm(at)}</>;
}

export const Note = ({ look, icon, children }: { look?: "warn" | "bad"; icon: IconName; children: ReactNode }) => <p className={cx(css.note, look && css[look])}><Icon name={icon} size={20} /><span>{children}</span></p>;
export const Tag = ({ look, children }: { look?: "ok" | "lt"; children: ReactNode }) => <span className={cx(css.tag, look && css[look])}>{children}</span>;
