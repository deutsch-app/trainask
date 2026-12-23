// "Share my arrival": plain text only – where to, when, how late. No link and no location.

import { hm, mins } from "./util.js";
import { t } from "./i18n.js";
import { isWalk } from "./transport.js";
import { goalName } from "./journey.js";
import { toast } from "./dialog.js";

export function arrivalText(trip) {
  const last = trip.legs[trip.legs.length - 1], ride = [...trip.legs].reverse().find((l) => !isWalk(l));
  const late = ride?.arrPlanned ? mins(ride.arrPlanned, ride.arr) : 0;
  return t("share.text", { to: goalName(last), time: hm(trip.end) }) + (late > 0 ? " " + t("share.late", { n: late }) : "");
}

export async function shareArrival(trip) {
  const text = arrivalText(trip);
  if (navigator.share) {
    try { return await navigator.share({ text }); } catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(text); toast(t("share.copied")); } catch { toast(text); }
}
