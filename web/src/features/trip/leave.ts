import type { Trip } from "../../../../shared/contracts.ts";
import { capital } from "../../core/format.ts";
import { t } from "../../core/i18n/index.ts";
import { countdown, leaveText, leaving } from "../../core/trip.ts";

/** Above "Start trip": when you have to go. "" once it has left. */
export function leaveLine(trip: Trip): string {
  const { is, n } = leaving(trip);
  if (is === "departed") return "";
  return capital(is === "in" ? t("tr.leaveIn", { n }) : is === "now" ? t("tr.leaveNow") : is === "tight" ? countdown(trip) : leaveText(trip));
}
export const isTight = (trip: Trip): boolean => leaving(trip).is === "tight";
