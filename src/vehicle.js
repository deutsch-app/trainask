// "Where is my bus/tram/train now?"  POST /api/vehicle { tripId }
// Germany has no open GPS feed for vehicles, so the position is worked out from the live timetable:
// the vehicle is placed between the stop it last left and the next one, by the live (delay-adjusted) times.

import { routerGet, toLeg } from "./routing.js";
import { msg, pickLang, UserError } from "./i18n.js";
import { text } from "./check.js";
import { locate } from "../public/js/vehpos.js";

export { locate };
const ms = (iso) => Date.parse(iso);

export async function handleVehicle(body) {
  const lang = pickLang(body.lang);
  if (!text(body.tripId)) throw new UserError(msg(lang, "noVehicle"));
  const raw = (await routerGet(`/api/v5/trip?tripId=${encodeURIComponent(body.tripId)}`).catch(() => null))?.legs?.[0];
  if (!raw) throw new UserError(msg(lang, "noVehicle"));
  const leg = toLeg(raw);
  const stopOf = (p) => ({
    name: p.name, pos: p.lat != null ? [p.lat, p.lon] : null,
    arr: p.arrival || p.departure, dep: p.departure || p.arrival,
    planned: p.scheduledDeparture || p.scheduledArrival || null, track: p.track || "",
  });
  const stops = [stopOf(raw.from), ...(raw.intermediateStops || []).map(stopOf), stopOf(raw.to)].filter((s) => s.dep || s.arr);
  if (stops.length < 2) throw new UserError(msg(lang, "noVehicle"));

  const now = Date.now();
  const where = locate(stops, leg.path, now);
  const ref = stops[where.next ?? where.prev];
  const delay = ref?.planned ? Math.round((ms(ref.dep) - ms(ref.planned)) / 60000) : null;
  return {
    line: leg.line, mode: leg.mode, headsign: leg.headsign || leg.to, realTime: leg.realTime,
    ...where, delay, now: new Date(now).toISOString(),
    stops: stops.map(({ name, pos, arr, dep, track }) => ({ name, pos, arr, dep, track })),
    path: leg.path,
  };
}
