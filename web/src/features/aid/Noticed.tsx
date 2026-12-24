// The app noticed by itself that you sit in something else: it asks once, and never over a dialog or the dark screen.

import { useEffect, useRef } from "react";
import { liveTrip, useRide } from "../../app/stores/ride.ts";
import { useRideInfo } from "../ride/index.ts";
import { openAid } from "./open.ts";

export function Noticed() {
  const { other, pocket } = useRideInfo(), asked = useRef(0);
  useEffect(() => {
    if (!other?.list.length || pocket || other.n === asked.current) return; // in the pocket it waits, and only the latest one is asked
    asked.current = other.n;
    const mine = liveTrip()?.legs[useRide.getState().where?.li ?? -1]?.tripId;
    if (!document.querySelector("dialog[open]") && other.list[0]!.tripId !== mine) openAid("other", other.list);
  }, [other, pocket]);
  return null;
}
