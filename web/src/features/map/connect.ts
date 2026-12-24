// Between the stores and the map: which trip is drawn, and what the map looks at. The map moves outside React.

import type { Pos, Trip } from "../../../../shared/contracts.ts";
import { liveTrip, useRide } from "../../app/stores/ride.ts";
import { useMe } from "../../app/stores/me.ts";
import { currentTrip, useSearch } from "../../app/stores/search.ts";
import { useView } from "../../app/stores/view.ts";
import { onLangChange } from "../../core/i18n/index.ts";
import { isRide } from "../../core/transport.ts";
import { sameTrip } from "../../core/trip.ts";
import type { Where } from "../../core/where.ts";
import { isPhone } from "../../ui/useMedia.ts";
import { forgetTap, showWholeRoute, useMapFocus, useMapYou } from "./focus.ts";
import type { TripMap } from "./tripMap.ts";

/** During a trip the map answers "where next?": the place to get on, then the next stop. null: nothing to follow. */
export function goalOf(trip: Trip | null, where: Where | null): { goal: Pos; riding: boolean } | null {
  const ride = trip?.legs[where?.li ?? -1];
  if (!where || !ride || !isRide(ride) || where.state === "done") return null;
  const riding = where.state === "onboard" || where.state === "alight";
  const goal = riding ? ride.stops.find((s) => s.name === where.next?.name)?.pos ?? ride.toPos : ride.fromPos;
  return goal && { goal, riding };
}

const isLiveView = () => useView.getState().view === "live";
const tripOnScreen = (): Trip | null => (isLiveView() ? liveTrip() : currentTrip()) ?? null;
/** A step you tapped and that is still shown. */
const tapped = () => { const { leg, how } = useMapFocus.getState(); return leg !== null && how === "tap"; };

/** Starts drawing. Returns a function that stops it. */
export function connectMap(map: TripMap): () => void {
  let drawn: Trip | null = null;

  /** True: the map takes care of the view itself. */
  function follow(): boolean {
    const { where } = useRide.getState(), next = isLiveView() ? goalOf(liveTrip(), where) : null;
    const did = next && map.follow(next.goal, `${next.goal}|${next.riding}`, next.riding ? 13 : 17);
    if (did === "moved" && tapped()) { forgetTap(); map.light(where?.li ?? null); } // it looks at the way again, not at the step you tapped
    return !!did;
  }
  /** Where you are in the running trip, otherwise the whole route. */
  function overview(): void {
    const { where } = useRide.getState();
    map.free();
    if (follow()) return map.light(where?.li ?? null);
    map.light(null);
    map.fitRoute();
  }
  function lookAt(leg: number, stop: boolean): void {
    map.light(leg);
    if (follow()) return;
    if (stop) map.fitStop(leg); else map.fitLeg(leg);
  }
  function focused(): void {
    const { leg, how } = useMapFocus.getState();
    if (leg === null) return overview();
    if (how !== "tap") { if (isLiveView()) lookAt(leg, how === "board"); return; }
    map.light(leg);
    map.hold();
    map.fitLeg(leg);
  }
  /** A screen appears. */
  function start(): void {
    const { where } = useRide.getState();
    if (!isLiveView() || !where || where.li < 0 || where.state === "done") return overview();
    map.free();
    lookAt(where.li, where.state === "atStop");
  }
  function draw(): void {
    const trip = tripOnScreen();
    if (!trip || trip === drawn) return;
    const same = sameTrip(drawn, trip), first = !drawn;
    map.draw(trip, same);
    drawn = trip;
    if (same || first) return;
    forgetTap();
    start();
  }
  function you(): void {
    const { pos } = useMe.getState(), { icon, guess } = useMapYou.getState();
    map.you(guess ? { pos: guess, icon, guess: true } : pos && { pos: [pos.lat, pos.lon], icon, guess: false });
    follow();
  }

  const key = (e: KeyboardEvent) => { // computers: back to the whole route after tapping a step
    if (e.key !== "Escape" || isPhone() || !tapped() || document.querySelector("dialog[open]")) return;
    if (!(e.target instanceof Element && e.target.closest("input,textarea,select"))) showWholeRoute();
  };
  addEventListener("keydown", key);
  const stops = [
    useSearch.subscribe(draw),
    useRide.subscribe((s, was) => { draw(); if (s.where !== was.where) follow(); }),
    useView.subscribe((s, was) => {
      if (s.view !== was.view) { forgetTap(); draw(); start(); } else if (was.bigMap && !s.bigMap) showWholeRoute();
    }),
    useMe.subscribe((s, was) => { if (s.pos !== was.pos) you(); }),
    useMapYou.subscribe(you),
    useMapFocus.subscribe((s, was) => { if (s.n !== was.n) focused(); }),
    onLangChange(map.reword),
  ];
  map.reword(); // the language may have changed on another screen
  you();
  draw();
  if (tapped()) focused(); else start(); // tapped while the map was still loading
  return () => {
    removeEventListener("keydown", key);
    stops.forEach((stop) => stop());
    forgetTap();
  };
}
