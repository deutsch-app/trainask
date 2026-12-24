// Is this train divided on the way?  POST /api/split { tripId, fromStopId, toStopId, toName, depPlanned, mode } -> { split: null | { at, to, others } }
// Nobody says so in the open data, but it can be seen: two trains leave the same platform at the same minute, call at the
// same stops at the same times, and then go different ways. Whoever sits in the wrong part ends up somewhere else.
// Anything unsure is null: a wrong warning is worse than none.

import * as check from "./check.js";
import { memory } from "./memory.js";
import { routerGet, lineName } from "./routing.js";
import { parentStop } from "./status.js";

const LONG_DISTANCE = ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL"];
const DIVIDED = [...LONG_DISTANCE, "REGIONAL_FAST_RAIL", "REGIONAL_RAIL", "SUBURBAN"]; // buses, trams and U-Bahn trains aren't
const board = memory(30 * 60_000, 200);

const sameStop = (a, b) => a.name === b.name || (!!a.id && a.id === b.id);
const sameCall = (a, b) => sameStop(a, b) && a.time === b.time;
const bare = (name) => !name || /^(Hauptbahnhof|Hbf\.?|Bahnhof)$/i.test(name);
const goesTo = (train) => (bare(train.headsign) ? train.next.at(-1).name : train.headsign);
/** Two entries for one and the same train: the timetables of two countries both know "IC 63". An S-Bahn's "S1" is no train number. */
function sameNumber(a, b) {
  const number = (x) => lineName(x.name).number || (LONG_DISTANCE.includes(x.mode) ? x.name.match(/\d+/)?.[0] : "");
  return !!number(a) && number(a) === number(b);
}

/** A departure from the planner, only what is needed here. */
const toTrain = (s) => ({
  tripId: s.tripId, name: s.displayName || s.routeShortName || "", mode: s.mode, headsign: String(s.headsign || "").trim(),
  dep: Date.parse(s.place?.scheduledDeparture), track: s.place?.track || s.place?.scheduledTrack || "",
  cancelled: !!(s.cancelled || s.tripCancelled || s.place?.cancelled),
  next: (s.nextStops || []).map((n) => ({ name: n.name, id: n.parentId || parentStop(n.stopId), time: Date.parse(n.scheduledArrival || n.scheduledDeparture) })),
});

/**
 * Where your train is divided before your stop, and where the other part goes.
 * @param {object[]} trains  departures of your stop (toTrain)
 * @param {object} ride      { tripId, depPlanned, toStopId, toName }
 */
export function splitFrom(trains, { tripId, depPlanned, toStopId, toName }) {
  const dep = Date.parse(depPlanned), own = trains.find((x) => x.tripId === tripId && x.dep === dep) || trains.find((x) => x.tripId === tripId);
  if (!own || own.cancelled) return null;
  const goal = { name: toName, id: parentStop(toStopId) }, mine = own.next.findIndex((s) => sameStop(s, goal));
  if (mine < 0) return null;
  const parts = [];
  for (const x of trains) {
    if (x.tripId === tripId || x.cancelled || x.dep !== own.dep || sameNumber(x, own) || (x.track && own.track && x.track !== own.track)) continue;
    let k = 0;
    while (k < own.next.length && k < x.next.length && sameCall(own.next[k], x.next[k])) k++;
    if (k < 2 && !(k === 1 && own.track && x.track)) continue;             // one stop in common can be chance, unless they share a platform
    if (k === own.next.length || k === x.next.length) continue;            // one of them only ends earlier
    if (mine < k || x.next.some((s) => sameStop(s, goal))) continue;       // either part takes you there
    parts.push({ k, to: goesTo(x) });
  }
  const to = goesTo(own), others = [...new Set(parts.sort((a, b) => a.k - b.k).map((p) => p.to))].filter((name) => name !== to).slice(0, 2);
  return others.length ? { at: own.next[parts[0].k - 1].name, to, others } : null;
}

export async function handleSplit(body, visitor, load = routerGet) {
  const ride = { tripId: check.text(body.tripId), fromStopId: check.text(body.fromStopId), toStopId: check.text(body.toStopId), toName: check.text(body.toName), depPlanned: check.time(body.depPlanned) };
  const mode = DIVIDED.includes(body.mode) ? body.mode : null;
  if (!mode || !ride.tripId || !ride.fromStopId || !ride.toStopId || !ride.depPlanned) return { split: null };
  const minute = new Date(Math.floor(Date.parse(ride.depPlanned) / 60_000) * 60_000 - 60_000).toISOString(); // from a minute before, so nothing is missed
  const trains = await board(`${ride.fromStopId}|${minute}|${mode}`, async () => {
    const q = new URLSearchParams({ stopId: ride.fromStopId, time: minute, n: "12", fetchStops: "true", mode });
    return ((await load(`/api/v5/stoptimes?${q}`)).stopTimes || []).map(toTrain);
  });
  return { split: splitFrom(trains, ride) };
}
export const trainsOf = (answer) => (answer.stopTimes || []).map(toTrain); // for the tests
