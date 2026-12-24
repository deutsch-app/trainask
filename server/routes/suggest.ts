// POST /api/suggest. { lat, lon }: the stops around there, the page filters them itself, letter by letter.
// { text }: stations anywhere that fit the text.

import type { SuggestAnswer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { km } from "../timetable/geo.ts";
import { stationsLike, stopsAround } from "../understand/suggest.ts";

export async function suggest(body: check.Sent<"/api/suggest">): Promise<SuggestAnswer> {
  const here = check.position(body), text = check.text(body.text, 60);
  if (text) return { stops: await stationsLike(text) };
  if (!here) return { stops: [] };
  const stops = (await stopsAround(here)).map((s) => ({ ...s, km: Math.round(km([here.lat, here.lon], [s.lat, s.lon]) * 10) / 10 }));
  return { stops: stops.sort((a, b) => a.km - b.km).slice(0, 400) };
}
