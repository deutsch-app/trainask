// "Share my arrival": plain text only (where to, when, how late). No link and no location.

import type { Trip } from "../../../../shared/contracts.ts";
import { t } from "../../core/i18n/index.ts";
import { hm, mins } from "../../core/time.ts";
import { goalName, lastRide } from "../../core/trip.ts";
import { toast } from "../../ui/toast.ts";
import { device } from "../device/index.ts";

/** asked: name of the destination in the query, for a trip whose end has none. */
export function arrivalText(trip: Trip, asked?: string): string {
  const ride = lastRide(trip), late = ride?.arrPlanned ? mins(ride.arrPlanned, ride.arr) : 0;
  return t("share.text", { to: goalName(trip.legs.at(-1)!, asked), time: hm(trip.end) }) + (late > 0 ? ` ${t("share.late", { n: late })}` : "");
}

/** Call it inside the tap: the share menu only opens then. */
export async function shareArrival(trip: Trip, asked?: string): Promise<void> {
  const text = arrivalText(trip, asked), how = await device.share(text).catch(() => "failed" as const);
  if (how === "copied") toast(t("share.copied"));
  if (how === "failed") toast(text); // at least you can read it out
}
