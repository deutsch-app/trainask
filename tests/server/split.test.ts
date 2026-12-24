import { test } from "vitest";
import assert from "node:assert/strict";
import { split } from "../../server/routes/split.ts";
import { plan } from "../../server/timetable/routing.ts";
import { toLeg, plainText } from "../../server/timetable/shape.ts";
import { splitFrom, trainsOf } from "../../server/timetable/split.ts";
import type { RawDeparture, RawLeg, RawStop } from "../../server/timetable/planner.ts";
import { fake } from "./help.ts";

const T = (hhmm: string) => `2026-12-28T${hhmm}:00Z`;

// ---- trains that are divided. Departures and times as Transitous sent them for 28 Dec 2026, only fewer stops ----
/** A departure: stops as "Name 09:15". */
const train = (tripId: string, displayName: string, mode: string, dep: string, headsign: string, stops: string[], { track, ...o }: Partial<RawDeparture> & { track?: string } = {}): RawDeparture => ({
  tripId, displayName, mode, headsign, cancelled: false, tripCancelled: false, ...o,
  place: { scheduledDeparture: T(dep), track } as RawStop,
  nextStops: stops.map((s: string) => { const [, name, time] = s.match(/^(.+) (\d\d:\d\d)$/)!; return { name, stopId: `x_${name}:1:2:3`, parentId: `x_${name}`, scheduledArrival: T(time) } as RawStop; }),
});
const S1 = ["Hackerbrücke 08:43", "Laim 08:49", "Neufahrn 09:15"];
const munich = trainsOf({ stopTimes: [
  train("s1air", "S1", "SUBURBAN", "08:42", "Flughafen München", [...S1, "Besucherpark 09:24", "Flughafen München 09:28"]),
  train("s1fre", "S1", "SUBURBAN", "08:42", "Freising", [...S1, "Pulling 09:22", "Freising 09:26"]),
  train("s1a", "S1", "SUBURBAN", "08:55", "Leuchtenbergring", ["Marienplatz 08:59", "Ostbahnhof 09:04", "Leuchtenbergring 09:06"]),
  train("s1b", "S1", "SUBURBAN", "08:55", "Leuchtenbergring", ["Marienplatz 08:59", "Ostbahnhof 09:04", "Leuchtenbergring 09:06"]),
  train("rb55", "RB55 (77309)", "REGIONAL_RAIL", "08:02", "Bayrischzell", ["Harras 08:08", "Holzkirchen 08:29", "Miesbach 08:44"], { track: "33" }),
  train("rb56", "RB56 (86809)", "REGIONAL_RAIL", "08:02", "Lenggries", ["Harras 08:08", "Holzkirchen 08:29", "Schaftlach 08:45", "Bad Tölz 08:55"], { track: "33" }),
  train("rb57", "RB57 (86909)", "REGIONAL_RAIL", "08:02", "Tegernsee", ["Harras 08:08", "Holzkirchen 08:29", "Schaftlach 08:45", "Tegernsee 09:05"], { track: "33" }),
  train("rb65", "RB65 (59511)", "REGIONAL_RAIL", "08:00", "Weilheim", ["Pasing 08:07", "Starnberg 08:18", "Tutzing 08:26", "Weilheim 08:39"], { track: "29" }),
  train("rb66", "RB66 (59611)", "REGIONAL_RAIL", "08:00", "Kochel", ["Pasing 08:07", "Starnberg 08:18", "Tutzing 08:26", "Seeshaupt 08:38"], { track: "29" }),
  train("ic63", "IC 63", "LONG_DISTANCE", "08:28", "Salzburg Hbf", ["Rosenheim 09:01", "Salzburg Hbf 09:58", "Linz Hbf 11:14"]),
  train("x63", "xpress 63", "LONG_DISTANCE", "08:28", "Budapest-Keleti", ["Rosenheim 09:01", "Salzburg Hbf 09:58", "Wien Hbf 12:30"]),
] });
const hamm = ["Magdeburg Hbf 10:58", "Hannover Hbf 12:28", "Hamm (Westf) 13:49"];
const berlin = (o: Partial<RawDeparture> = {}) => trainsOf({ stopTimes: [
  train("ice950", "ICE 950", "HIGHSPEED_RAIL", "09:31", "Köln Hbf", [...hamm, "Hagen Hbf 14:24", "Köln Hbf 15:12"]),
  train("ice940", "ICE 940", "HIGHSPEED_RAIL", "09:31", "Düsseldorf Hbf", [...hamm, "Dortmund Hbf 14:11", "Düsseldorf Hbf 15:07"], o),
] });
const ask = (trains: ReturnType<typeof trainsOf>, tripId: string, dep: string, to: string) => splitFrom(trains, { tripId, depPlanned: T(dep), toStopId: `x_${to}:9:9`, toName: to });

test("a divided train is found, and only for stops after the split", () => {
  assert.deepEqual(ask(munich, "s1air", "08:42", "Flughafen München"), { at: "Neufahrn", to: "Flughafen München", others: ["Freising"] });
  assert.equal(ask(munich, "s1air", "08:42", "Neufahrn"), null);
  assert.equal(ask(munich, "s1air", "08:42", "Laim"), null);
  assert.deepEqual(ask(munich, "rb57", "08:02", "Tegernsee"), { at: "Holzkirchen", to: "Tegernsee", others: ["Bayrischzell", "Lenggries"] });
  assert.deepEqual(ask(munich, "rb57", "08:02", "Schaftlach")!.others, ["Bayrischzell"]); // the Lenggries part goes there too
  assert.equal(ask(munich, "rb65", "08:00", "Tutzing"), null);
  assert.equal(ask(munich, "rb65", "08:00", "Weilheim")!.at, "Tutzing");
  assert.equal(ask(berlin(), "ice950", "09:31", "Köln Hbf")!.at, "Hamm (Westf)");
});

test("no warning when it isn't sure", () => {
  assert.equal(ask(munich, "s1a", "08:55", "Leuchtenbergring"), null);             // the same way twice
  assert.equal(ask(munich, "ic63", "08:28", "Linz Hbf"), null);                    // one train in two timetables
  assert.equal(ask(munich, "unknown", "08:42", "Freising"), null);
  assert.equal(ask(munich, "s1air", "08:42", "Nowhere"), null);
  assert.equal(ask(berlin({ tripCancelled: true }), "ice950", "09:31", "Köln Hbf"), null);
  const two = (a: string | undefined, b: string | undefined, stops: string[]) => trainsOf({ stopTimes: [train("a", "RE1 (1)", "REGIONAL_RAIL", "08:00", "C", ["B 08:10", "C 08:20"], { track: a }), train("b", "RE2 (2)", "REGIONAL_RAIL", "08:00", "D", stops, { track: b })] });
  assert.equal(ask(two("1", "2", ["B 08:10", "D 08:20"]), "a", "08:00", "C"), null);  // two platforms
  assert.equal(ask(two(undefined, undefined, ["B 08:10", "D 08:20"]), "a", "08:00", "C"), null); // one stop in common, platforms unknown
  assert.equal(ask(two("1", "1", ["B 08:10", "D 08:20"]), "a", "08:00", "C")!.at, "B");
  assert.equal(ask(two("1", "1", ["B 08:10"]), "a", "08:00", "C"), null);             // the other one only ends earlier
});

test("/api/split asks once for the same departure, and never for a bus or broken input", async () => {
  const asked: string[] = [], real = globalThis.fetch;
  globalThis.fetch = fake((url) => { asked.push(url); return { ok: true, json: async () => ({ stopTimes: [] }) }; });
  const ride = { tripId: "s1air", fromStopId: "de:1", toStopId: "de:2", toName: "X", depPlanned: T("08:42"), mode: "SUBURBAN" };
  assert.deepEqual(await split({ ...ride, mode: "BUS" }), { split: null });
  assert.deepEqual(await split({ ...ride, depPlanned: "soon" }), { split: null });
  assert.deepEqual(await split({ ...ride, tripId: { a: 1 } }), { split: null });
  assert.equal(asked.length, 0);
  await split(ride);
  await split(ride);
  assert.equal(asked.length, 1);
  assert.match(decodeURIComponent(asked[0]), /stopId=de:1&time=2026-12-28T08:41:00.000Z&n=12&fetchStops=true&mode=SUBURBAN/);
  globalThis.fetch = real;
});

// ---- the planner's answer ----
test("notices: HTML becomes plain text", () => {
  assert.equal(plainText("<p>Bus &amp; Bahn:<br/>Gleis&nbsp;5 &lt; 6 &#8211; &quot;neu&quot;</p><ul><li>eins</li><li class='x'>zwei</li></ul>\n\n\n\nEnde"), 'Bus & Bahn:\nGleis 5 < 6 – "neu"\n• eins\n• zwei\n\nEnde');
  assert.equal(plainText("a<script>alert('x')</script>b <b onclick=x>c</b> 3 < 4 &unknown; &#0;"), "ab c 3 < 4 &unknown;");
  assert.equal(plainText("<script>never closed"), "");
  assert.equal(plainText(null), "");
  const [alert] = toLeg({ mode: "BUS", alerts: [{ headerText: "Umleitung<br>heute", descriptionText: `<div>${"<i></i>".repeat(200)}${"x".repeat(600)}</div>` }] } as RawLeg).alerts;
  assert.equal(alert.title, "Umleitung heute");
  assert.equal(alert.text.length, 500); // cut after the tags are gone, not before
});

test("Deutschlandticket: buses with their own fare are left out, and the way on foot is told", async () => {
  const bus = (displayName: string, agencyName: string) => ({ startTime: T("08:00"), endTime: T("08:40"), duration: 2400, transfers: 0, legs: [{ mode: "BUS", displayName, agencyName, tripId: displayName, from: {}, to: {} }] });
  const itineraries = [bus("Lufthansa Express Bus", "Autobus Oberbayern"), bus("LH", "Lufthansa Airport Bus"), bus("Airport Express X", "Stadtwerke"), bus("N27", "FlixBus")];
  const real = globalThis.fetch;
  globalThis.fetch = fake(async () => ({ ok: true, json: async () => ({ itineraries, direct: [{ duration: 1500, legs: [{ mode: "WALK" }] }] }) }));
  try {
    const { trips, direct } = await plan("50,8", "50.1,8", { dticket: true });
    assert.deepEqual(trips.map((x) => x.legs[0].line), ["Airport Express X"]);
    assert.equal(direct, 25);
    assert.equal((await plan("50,8", "50.1,8", {})).trips.length, 4);
  } finally { globalThis.fetch = real; }
});
