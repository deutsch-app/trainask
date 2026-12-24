// POST /api/switch: you're in another vehicle: the best way on from it.

import type { Lang, SwitchAnswer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { msg, pickLang, UserError } from "../messages.ts";
import { posOf } from "../timetable/geo.ts";
import { fetchTrip, findStop, stopsOf } from "../timetable/status.ts";
import { summarize } from "../timetable/summary.ts";
import { onwardFrom } from "../timetable/switch.ts";

export async function switchTo(body: check.Sent<"/api/switch">): Promise<SwitchAnswer> {
  const lang = pickLang(body.lang);
  const fail = () => new UserError(msg(lang, "switchFailed"));
  const tripId = check.text(body.tripId), to = check.place(body.to), pos = posOf(to?.place);
  if (!tripId || !to || !pos) throw fail();

  const raw = await fetchTrip(tripId);
  if (!raw) throw fail();
  const seq = stopsOf(raw), b = findStop(seq, check.text(body.stopId), 0, check.time(body.dep));
  if (b < 0 || b >= seq.length - 1) throw fail();

  const q = { prefer: check.prefer(body.prefer), dticket: !!body.dticket, moreTime: body.moreTime === true };
  const way = await onwardFrom(raw, seq, b, { place: to.place, pos }, q);
  if (!way) throw fail();
  const said = (l: Lang) => msg(l, "switchedTo", { line: way.ride.line, to: raw.headsign || raw.to.name || "" }) + summarize(way.trips, { dticket: q.dticket, lang: l });
  const answers = { de: said("de"), en: said("en") };
  return {
    trips: way.trips, answer: answers[lang], answers,
    // for live updates: plan again from where you get off, and keep the ride you're on in front
    query: { from: way.from, to: { name: to.name, place: to.place }, time: way.time, arriveBy: false, prefer: q.prefer, dticket: q.dticket, head: [way.ride] },
  };
}
