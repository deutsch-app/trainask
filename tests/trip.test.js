import { test } from "node:test";
import assert from "node:assert/strict";
import { splitFrom, trainsOf, handleSplit } from "../src/split.js";
import { plan, toLeg, plainText } from "../src/routing.js";

globalThis.document ??= { addEventListener() {}, documentElement: { lang: "en" }, getElementById: () => null, querySelector: () => null };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} }); globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} }; globalThis.ResizeObserver ??= globalThis.IntersectionObserver;
const { tidySteps, walkTitle } = await import("../public/js/journey.js");
const { leaveText, countdown, longWait } = await import("../public/js/results.js");
const { tightChanges, wayOn, missedText } = await import("../public/js/ifmissed.js");
const { setClock, resetClock } = await import("../public/js/clock.js");
const { t } = await import("../public/js/i18n.js");

const T = (hhmm) => `2026-12-28T${hhmm}:00Z`;

// ---- trains that are divided. Departures and times as Transitous sent them for 28 Dec 2026, only fewer stops ----
/** A departure: stops as "Name 09:15". */
const train = (tripId, displayName, mode, dep, headsign, stops, o = {}) => ({
  tripId, displayName, mode, headsign, cancelled: false, tripCancelled: false, ...o,
  place: { scheduledDeparture: T(dep), track: o.track },
  nextStops: stops.map((s) => { const [, name, time] = s.match(/^(.+) (\d\d:\d\d)$/); return { name, stopId: `x_${name}:1:2:3`, parentId: `x_${name}`, scheduledArrival: T(time) }; }),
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
const berlin = (o = {}) => trainsOf({ stopTimes: [
  train("ice950", "ICE 950", "HIGHSPEED_RAIL", "09:31", "Köln Hbf", [...hamm, "Hagen Hbf 14:24", "Köln Hbf 15:12"]),
  train("ice940", "ICE 940", "HIGHSPEED_RAIL", "09:31", "Düsseldorf Hbf", [...hamm, "Dortmund Hbf 14:11", "Düsseldorf Hbf 15:07"], o),
] });
const ask = (trains, tripId, dep, to) => splitFrom(trains, { tripId, depPlanned: T(dep), toStopId: `x_${to}:9:9`, toName: to });

test("a divided train is found, and only for stops after the split", () => {
  assert.deepEqual(ask(munich, "s1air", "08:42", "Flughafen München"), { at: "Neufahrn", to: "Flughafen München", others: ["Freising"] });
  assert.equal(ask(munich, "s1air", "08:42", "Neufahrn"), null);
  assert.equal(ask(munich, "s1air", "08:42", "Laim"), null);
  assert.deepEqual(ask(munich, "rb57", "08:02", "Tegernsee"), { at: "Holzkirchen", to: "Tegernsee", others: ["Bayrischzell", "Lenggries"] });
  assert.deepEqual(ask(munich, "rb57", "08:02", "Schaftlach").others, ["Bayrischzell"]); // the Lenggries part goes there too
  assert.equal(ask(munich, "rb65", "08:00", "Tutzing"), null);
  assert.equal(ask(munich, "rb65", "08:00", "Weilheim").at, "Tutzing");
  assert.equal(ask(berlin(), "ice950", "09:31", "Köln Hbf").at, "Hamm (Westf)");
});

test("no warning when it isn't sure", () => {
  assert.equal(ask(munich, "s1a", "08:55", "Leuchtenbergring"), null);             // the same way twice
  assert.equal(ask(munich, "ic63", "08:28", "Linz Hbf"), null);                    // one train in two timetables
  assert.equal(ask(munich, "unknown", "08:42", "Freising"), null);
  assert.equal(ask(munich, "s1air", "08:42", "Nowhere"), null);
  assert.equal(ask(berlin({ tripCancelled: true }), "ice950", "09:31", "Köln Hbf"), null);
  const two = (a, b, stops) => trainsOf({ stopTimes: [train("a", "RE1 (1)", "REGIONAL_RAIL", "08:00", "C", ["B 08:10", "C 08:20"], { track: a }), train("b", "RE2 (2)", "REGIONAL_RAIL", "08:00", "D", stops, { track: b })] });
  assert.equal(ask(two("1", "2", ["B 08:10", "D 08:20"]), "a", "08:00", "C"), null);  // two platforms
  assert.equal(ask(two(undefined, undefined, ["B 08:10", "D 08:20"]), "a", "08:00", "C"), null); // one stop in common, platforms unknown
  assert.equal(ask(two("1", "1", ["B 08:10", "D 08:20"]), "a", "08:00", "C").at, "B");
  assert.equal(ask(two("1", "1", ["B 08:10"]), "a", "08:00", "C"), null);             // the other one only ends earlier
});

test("/api/split asks once for the same departure, and never for a bus or broken input", async () => {
  const asked = [], load = async (path) => { asked.push(path); return { stopTimes: [] }; };
  const ride = { tripId: "s1air", fromStopId: "de:1", toStopId: "de:2", toName: "X", depPlanned: T("08:42"), mode: "SUBURBAN" };
  assert.deepEqual(await handleSplit({ ...ride, mode: "BUS" }, "", load), { split: null });
  assert.deepEqual(await handleSplit({ ...ride, depPlanned: "soon" }, "", load), { split: null });
  assert.deepEqual(await handleSplit({ ...ride, tripId: { a: 1 } }, "", load), { split: null });
  assert.equal(asked.length, 0);
  await handleSplit(ride, "", load);
  await handleSplit(ride, "", load);
  assert.equal(asked.length, 1);
  assert.match(decodeURIComponent(asked[0]), /stopId=de:1&time=2026-12-28T08:41:00.000Z&n=12&fetchStops=true&mode=SUBURBAN/);
});

// ---- trips ----
const ride = (tripId, line, dep, arr, o = {}) => ({ mode: "REGIONAL_RAIL", tripId, line, from: "A", to: "B", dep: T(dep), depPlanned: T(dep), arr: T(arr), arrPlanned: T(arr), stops: [], ...o });
const walk = (minutes, o = {}) => ({ mode: "WALK", minutes, meters: minutes * 70, steps: [], ...o });
const trip = (...legs) => ({ start: legs[0].dep, end: legs.at(-1).arr, legs });

test("missed a change: the tightest ones that still work", () => {
  const legs = [ride("1", "RE1", "08:00", "08:20"), walk(3), ride("2", "RE2", "08:30", "08:40"), ride("3", "RE3", "08:41", "09:00"), ride("4", "RE4", "09:20", "09:30"), ride("5", "RE5", "09:33", "09:40")];
  assert.deepEqual(tightChanges(legs), [3, 5]);                                     // 1 and 3 min; not the one with 7, nor the one with 20
  assert.deepEqual(tightChanges([legs[0], walk(12), legs[2]]), []);                 // broken already: live.js says so
  assert.deepEqual(tightChanges([legs[0], walk(3), { ...legs[2], cancelled: true }]), []);
});

test("missed a change: the next trip that runs, without the missed ride", () => {
  const missed = ride("m", "RB82", "22:45", "23:45");
  const trips = [
    trip(ride("m", "RB82", "22:46", "23:46")),                                      // the one you missed, late
    trip(ride("other", "RB82", "22:45", "23:45")),                                  // the same one under another id
    { ...trip(ride("c", "RB82", "23:10", "23:59")), cancelled: true },
    trip(ride("d", "RB82", "23:11", "23:59", { cancelled: true })),
    trip(walk(9, { dep: T("22:50"), arr: T("22:59") })),
    trip(walk(2), ride("n", "RB81", "23:20", "23:55")),
  ];
  assert.deepEqual(wayOn(trips, missed), { dep: T("23:20"), line: "RB81", end: T("23:55") });
  assert.equal(wayOn(trips.slice(0, 5), missed), null);
});

test("missed a change: what is said, and from an hour on in red", () => {
  const missed = ride("m", "RB82", "18:00", "19:00"), say = (dep, end) => missedText({ dep: T(dep), line: "RB81", end: T(end) }, missed, T("19:00"));
  const next = (time, n) => t("im.next", { time, line: "RB81", n });
  assert.deepEqual(say("18:20", "19:25"), [next("19:20", "25 min"), false]);        // clock times in Germany
  assert.deepEqual(say("18:59", "19:59"), [next("19:59", "59 min"), false]);
  assert.deepEqual(say("19:00", "20:12"), [next("20:00", "1 h 12 min"), true]);
  assert.deepEqual(say("18:05", "18:58"), [t("im.same", { time: "19:05", line: "RB81" }), false]);
  assert.equal(say("21:00", "22:00")[0], next("22:00", "3 h 0 min"));
  assert.deepEqual(say("21:01", "22:01"), [t("im.long", { time: "22:01", line: "RB81" }), true]);
});

test("when to go: a countdown under an hour, the clock time above", () => {
  const one = (dep) => trip(walk(5, { dep: T(dep) }), ride("1", "RE1", dep, "23:00")), on = (iso) => { const x = one("12:00"); return { ...x, start: iso }; };
  try {
    setClock({ at: Date.parse(T("11:00")), rate: 0 });
    assert.equal(leaveText(one("11:35")), t("cd.in", { n: 30 }));
    assert.equal(leaveText(on(T("11:55"))), t("cd.in", { n: 55 }));
    const far = one("12:30");
    assert.equal(countdown(far), "");
    assert.equal(leaveText({ ...far, start: T("12:25") }), t("cd.at", { time: "13:25" }));
    const next = trip(ride("1", "RE1", "23:30", "23:50")); // half past midnight in Germany: another day
    assert.equal(leaveText(next), t("cd.atDay", { day: t("tomorrow"), time: "00:30" }));
    assert.equal(leaveText(next, T("23:20")), t("cd.at", { time: "00:30" })); // the day is written above already
  } finally { resetClock(); }
});

test("a long wait between two rides, without the walk", () => {
  const legs = (dep) => trip(ride("1", "RB81", "08:00", "08:20", { to: "X" }), walk(5), ride("2", "RB82", dep, "12:00", { from: "Gießen" }));
  assert.deepEqual(longWait(legs("09:10")), { minutes: 45, at: "Gießen" });
  assert.equal(longWait(legs("09:09")), null);
});

// ---- walks ----
const step = (dir, meters, street = "", fromLevel = 0, toLevel = fromLevel) => ({ dir, meters, street, fromLevel, toLevel });
test("walking directions: many small pieces become a few", () => {
  const outside = tidySteps([step("CONTINUE", 22), step("CONTINUE", 3, "1"), step("CONTINUE", 30), step("STAIRS", 9, "", 0, 1), step("CONTINUE", 3), step("STAIRS", 9, "", 1, 2),
    step("CONTINUE", 7, "Marktplatz", 2), step("CONTINUE", 4), step("CONTINUE", 60, "Marktplatz"), step("CONTINUE", 40, "Hauptstraße"), step("LEFT", 10, "Hauptstraße")]);
  assert.deepEqual(outside.map((s) => [s.dir, s.street, s.meters]), [["", "", 55], ["STAIRS", "", 18], ["", "Marktplatz", 71], ["CONTINUE", "Hauptstraße", 40], ["LEFT", "Hauptstraße", 10]]);
  assert.deepEqual([outside[1].fromLevel, outside[1].toLevel], [0, 2]);
});
test("walking directions inside a station: only stairs, lifts and floors, or nothing at all", () => {
  const plain = Array.from({ length: 12 }, () => step("CONTINUE", 8));
  assert.deepEqual(tidySteps(plain), []);
  assert.deepEqual(tidySteps([...plain, step("STAIRS", 9, "", -1, -2), ...plain, step("STAIRS", 9, "", -2, -3)]), []); // one way down
  assert.deepEqual(tidySteps([...plain, step("STAIRS", 9, "", -1, 0), ...plain, step("ELEVATOR", 0, "", 0, 1), ...plain]).map((s) => s.dir), ["STAIRS", "ELEVATOR"]);
  assert.deepEqual(tidySteps([step("STAIRS", 9, "", 0, -1), step("CONTINUE", 5), step("STAIRS", 9, "", -1, 0)]).length, 2); // down and up again
  assert.deepEqual(tidySteps(undefined), []);
});
test("stairs and lifts in the small line of a walk, each once, and never a promise", () => {
  const legs = (steps) => [ride("1", "RE1", "08:00", "08:20"), walk(3, { meters: 209, steps }), ride("2", "RE2", "08:30", "08:40")];
  assert.equal(walkTitle(legs([step("STAIRS", 9), step("CONTINUE", 9), step("STAIRS", 9), step("ELEVATOR", 0)]), 1)[1], `3 min · 209 m · ${t("walk.stairs")} · ${t("walk.lift")}`);
  assert.equal(walkTitle(legs([step("CONTINUE", 9)]), 1)[1], "3 min · 209 m");
});

// ---- the planner's answer ----
test("notices: HTML becomes plain text", () => {
  assert.equal(plainText("<p>Bus &amp; Bahn:<br/>Gleis&nbsp;5 &lt; 6 &#8211; &quot;neu&quot;</p><ul><li>eins</li><li class='x'>zwei</li></ul>\n\n\n\nEnde"), 'Bus & Bahn:\nGleis 5 < 6 – "neu"\n• eins\n• zwei\n\nEnde');
  assert.equal(plainText("a<script>alert('x')</script>b <b onclick=x>c</b> 3 < 4 &unknown; &#0;"), "ab c 3 < 4 &unknown;");
  assert.equal(plainText("<script>never closed"), "");
  assert.equal(plainText(null), "");
  const [alert] = toLeg({ mode: "BUS", alerts: [{ headerText: "Umleitung<br>heute", descriptionText: `<div>${"<i></i>".repeat(200)}${"x".repeat(600)}</div>` }] }).alerts;
  assert.equal(alert.title, "Umleitung heute");
  assert.equal(alert.text.length, 500); // cut after the tags are gone, not before
});

test("Deutschlandticket: buses with their own fare are left out, and the way on foot is told", async () => {
  const bus = (displayName, agencyName) => ({ startTime: T("08:00"), endTime: T("08:40"), duration: 2400, transfers: 0, legs: [{ mode: "BUS", displayName, agencyName, tripId: displayName, from: {}, to: {} }] });
  const itineraries = [bus("Lufthansa Express Bus", "Autobus Oberbayern"), bus("LH", "Lufthansa Airport Bus"), bus("Airport Express X", "Stadtwerke"), bus("N27", "FlixBus")];
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ itineraries, direct: [{ duration: 1500, legs: [{ mode: "WALK" }] }] }) });
  try {
    const trips = await plan("50,8", "50.1,8", { dticket: true });
    assert.deepEqual(trips.map((x) => x.legs[0].line), ["Airport Express X"]);
    assert.equal(trips.direct, 25);
    assert.deepEqual(Object.keys(trips), ["0"]); // not in the answer to the page by itself
    assert.equal((await plan("50,8", "50.1,8", {})).length, 4);
  } finally { globalThis.fetch = real; }
});
