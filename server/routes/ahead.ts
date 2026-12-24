// POST /api/ahead: you missed one. Can you still overtake it, or is another one standing here?

import type { AheadAnswer, AheadGoal } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { lookAhead } from "../timetable/ahead.ts";
import { regional } from "../timetable/routing.ts";

const minutes = (v: unknown, most: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(v, most) : null);

export async function ahead(body: check.Sent<"/api/ahead">): Promise<AheadAnswer> {
  const stopId = check.text(body.stopId), to = check.place(body.to), end = Date.parse(check.time(body.end) ?? ""), now = Date.now();
  const goals = check.list(body.goals, 5).map(check.fields).flatMap((g): AheadGoal[] => { const id = check.text(g.stopId); return id ? [{ stopId: id, rest: minutes(g.rest, 600) }] : []; });
  const nothing: AheadAnswer = { way: null, here: [] };
  if (!stopId || !to || !goals.length || !(end > now)) return nothing;
  const q = { prefer: check.prefer(body.prefer), dticket: !!body.dticket, moreTime: body.moreTime === true };
  const only = q.dticket || q.prefer === "no_highspeed";
  const question = { now, end, goals, missed: check.text(body.missed), slow: q.moreTime, skip: check.list(body.skip, 20).flatMap((x) => check.text(x) ?? []), walk: minutes(body.walk, 900) ?? 0 }; // walk: seconds
  return lookAhead(stopId, to.place, question, q, (s) => !only || regional(s)).catch(() => nothing); // it's an extra: the connections you already have stay
}
