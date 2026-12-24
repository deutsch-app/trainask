import { test } from "vitest";
import assert from "node:assert/strict";
import net from "node:net";
import { config, proxyFrom } from "../../server/config.ts";
import { createServer } from "../../server/http.ts";
import { visitorIp } from "../../server/limits.ts";
import { ask } from "../../server/routes/ask.ts";
import { departures } from "../../server/routes/departures.ts";
import { refresh } from "../../server/routes/refresh.ts";
import { status } from "../../server/routes/status.ts";
import { switchTo } from "../../server/routes/switch.ts";
import { cancelledFor } from "../../server/timetable/cancelled.ts";
import { bestStops } from "../../server/timetable/nearby.ts";
import { plan } from "../../server/timetable/routing.ts";
import { walkFirst } from "../../server/timetable/search.ts";
import { lineName, toLeg, toTrip, cancelledLast } from "../../server/timetable/shape.ts";
import { sliceRide, verifyTrips } from "../../server/timetable/status.ts";
import { summarize } from "../../server/timetable/summary.ts";
import type { AddressInfo, Socket } from "node:net";
import type { AskTrips, Lang, Problem, Ride, StatusFound } from "../../shared/contracts.ts";
import { toldBy, UserError } from "../../server/messages.ts";
import type { RawLeg, RawStop, RawTrip } from "../../server/timetable/planner.ts";
import { fake } from "./help.ts";

/** What visitorIp looks at. */
const from = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: "10.0.0.1" } as Socket });
/** Answer planner requests with `reply(url)` while `run` is going. */
async function withPlanner<T>(reply: (url: URL) => unknown, run: (calls: string[]) => Promise<T>): Promise<T> {
  const real = globalThis.fetch, calls: string[] = [];
  globalThis.fetch = fake(async (url) => { calls.push(String(url)); return { ok: true, json: async () => reply(new URL(url)) }; });
  try { return await run(calls); } finally { globalThis.fetch = real; }
}
const soon = (min: number) => new Date(Date.now() + min * 60000).toISOString();
const place = (id: string, min: number, o: Partial<RawStop> = {}): RawStop => ({ name: id, stopId: `de-DELFI_de:06411:${id}:1:1`, lat: 50, lon: 8, departure: soon(min), arrival: soon(min), scheduledDeparture: soon(min), scheduledArrival: soon(min), ...o });
const ride = (tripId: string, o: Partial<RawLeg> = {}): RawLeg => ({ mode: "REGIONAL_RAIL", tripId, displayName: tripId, from: place("A", 5), to: place("D", 35), intermediateStops: [place("B", 15), place("C", 25)], ...o });
const itinerary = (...legs: RawLeg[]): RawTrip => ({ startTime: soon(5), endTime: soon(35), duration: 1800, legs });

test("a broken address gets an error and the server keeps running", async () => {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const status = (path: string) => new Promise((done, fail) => { // raw socket: fetch() would clean the address up
    const s = net.connect(port, "127.0.0.1", () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let raw = "";
    s.on("data", (d) => { raw += d; }).on("end", () => done(Number(raw.split(" ")[1]))).on("error", fail);
  });
  try {
    for (const bad of ["/%", "/%E0%A4%A", "//"]) assert.equal(await status(bad), 400, bad);
    assert.equal(await status("/..%2f.env"), 404); // nothing outside public/
    assert.equal(await status("/config"), 200);
  } finally { server.close(); }
});

test("visitor address: headers only count when we know who sets them", () => {
  const req = from({ "x-forwarded-for": "1.1.1.1, 9.9.9.9", "cf-connecting-ip": "5.5.5.5" });
  assert.equal(visitorIp(req, null), "10.0.0.1");
  assert.equal(visitorIp(req, "own"), "9.9.9.9");      // the proxy adds its entry at the end
  assert.equal(visitorIp(req, "render"), "5.5.5.5");   // the last x-forwarded-for entry may be Render's own proxy
  for (const proxy of ["own", "render"] as const) assert.equal(visitorIp(from({}), proxy), "10.0.0.1");
});

test("cancelled: the whole train, or only your stop", () => {
  assert.equal(toLeg(ride("x")).cancelled, false);
  assert.equal(toLeg(ride("x", { cancelled: true })).cancelReason, "trip");
  assert.equal(toLeg(ride("x", { from: place("A", 5, { cancelled: true }) })).cancelReason, "from");
  const to = toLeg(ride("x", { to: place("D", 35, { cancelled: true }) }));
  assert.deepEqual([to.cancelled, to.cancelReason], [true, "to"]);
  assert.equal(toLeg(ride("x", { intermediateStops: [place("B", 15, { cancelled: true })] })).stops[0].cancelled, true);
  assert.deepEqual(toLeg(ride("x", { alerts: [{ headerText: "Bauarbeiten", descriptionText: "Ersatzbus" }] })).alerts, [{ title: "Bauarbeiten", text: "Ersatzbus" }]);
});

test("cancelled trips go last and are never recommended", () => {
  const bad = toTrip(itinerary(ride("RE1", { cancelled: true }))), good = toTrip(itinerary(ride("RE2")));
  assert.equal(bad.cancelled, true);
  assert.deepEqual(cancelledLast([bad, good]), [good, bad]);
  assert.match(summarize([bad, good], { lang: "en" })!, /^Take the RE2/);
  assert.match(summarize([bad], { lang: "en" })!, /cancelled/);
  assert.match(summarize([bad])!, /fallen aus/);
  assert.equal(summarize([]), null);
});

test("fewest changes: falls back when one change isn't enough", async () => {
  const reply = (url: URL) => ({ itineraries: url.searchParams.has("maxTransfers") ? [] : [{ ...itinerary(ride("a")), transfers: 3 }, { ...itinerary(ride("b")), transfers: 2 }] });
  await withPlanner(reply, async (calls: string[]) => {
    const { trips } = await plan("50,8", "51,9", { prefer: "fewest_changes" });
    assert.deepEqual(trips.map((t) => t.transfers), [2, 3]);
    assert.equal(calls.length, 2);
  });
});

test("status: only the part of the run between your stops", () => {
  const raw = ride("x", { from: place("Z", 0), to: place("E", 45), intermediateStops: [place("A", 5), place("B", 15, { cancelled: true }), place("C", 25), place("D", 35, { track: "7" })] });
  const s = sliceRide(raw, { tripId: "x", fromStopId: "de-DELFI_de:06411:A", toStopId: "de-DELFI_de:06411:D:9:9" }) as StatusFound; // other platform, same station
  assert.deepEqual(s.stops.map((x) => [x.name, x.cancelled]), [["B", true], ["C", false]]);
  assert.deepEqual([s.found, s.cancelled, s.toTrack], [true, false, "7"]);
  assert.equal(sliceRide(raw, { tripId: "x", fromStopId: "D", toStopId: "A" }).found, false); // wrong direction
  assert.equal(sliceRide(null, { tripId: "x", fromStopId: "", toStopId: "" }).found, false);
});

test("status request: asks once per trip, survives a failed look-up", async () => {
  await withPlanner((url: URL) => { if (url.searchParams.get("tripId") === "s-bad") throw new Error("down"); return { legs: [ride("s-ok", { cancelled: true })] }; }, async (calls: string[]) => {
    const stops = { fromStopId: place("A", 0).stopId!, toStopId: place("D", 0).stopId! };
    const { rides } = await status({ rides: [{ tripId: "s-ok", ...stops }, { tripId: "s-ok", ...stops }, { tripId: "s-bad", ...stops }] });
    assert.deepEqual(rides.map((r) => [r.found, (r as Partial<StatusFound>).cancelReason]), [[true, "trip"], [true, "trip"], [false, undefined]]);
    assert.equal(calls.length, 2);
  });
});

test("search results are double-checked for cancellations", async () => {
  await withPlanner((url: URL) => ({ legs: [ride("v", { cancelled: url.searchParams.get("tripId") === "v1" })] }), async (calls: string[]) => {
    const trips = await verifyTrips([toTrip(itinerary(ride("v1"))), toTrip(itinerary(ride("v2")))]);
    assert.deepEqual(trips.map((t) => t.cancelled), [true, false]);
    assert.equal(calls.length, 2);
  });
  await withPlanner(() => { throw new Error("down"); }, async () => { // planner's own data stays
    assert.equal((await verifyTrips([toTrip(itinerary(ride("v3", { cancelled: true })))]))[0].cancelled, true);
  });
});

test("departures show cancelled ones as cancelled", async () => {
  const stopTimes = [{ tripId: "d1", displayName: "S3", mode: "SUBURBAN", tripCancelled: true, place: { stopId: "A", name: "A", scheduledDeparture: soon(4) } },
    { tripId: "d2", displayName: "S4", mode: "SUBURBAN", realTime: true, place: { stopId: "A", name: "A", departure: soon(6), scheduledDeparture: soon(3) } }];
  await withPlanner(() => ({ stopTimes }), async () => {
    const { departures: departures_ } = await departures({ stopId: "A" });
    assert.deepEqual(departures_.map((d) => [d.line, d.cancelled, d.realTime]), [["S3", true, false], ["S4", false, true]]);
    assert.notEqual(departures_[1].planned, departures_[1].dep);
  });
});

test("nearest stop: the real station, not a foreign timetable's entry", () => {
  assert.deepEqual(bestStops([{ id: "fr-horaires-sncf_FR::x", score: 60, modes: ["COACH"] },
    { id: "at-Railway_de:06412:10:16:16", score: 95, modes: ["BUS", "TRAM", "SUBURBAN"] }, { id: "de-DELFI_de:06412:9:4:4", score: 90, modes: ["TRAM"] }]), ["de-DELFI_de:06412:10", "at-Railway_de:06412:10:16:16"]);
  assert.deepEqual(bestStops([]), []);
});

test("train number is split from the line name", () => {
  assert.deepEqual(lineName("RB75 (24521)"), { line: "RB75", number: "24521" });
  assert.deepEqual(lineName("Bus 30"), { line: "Bus 30", number: "" });
});

// ---- cancelled departures next to the results ----
const S3 = (tripId: string, min: number, o = {}) => ({ tripId, displayName: "S3 (31)", mode: "SUBURBAN", headsign: "Bad Soden Bahnhof", routeId: "r3", directionId: "1", tripCancelled: true,
  place: { name: "A", stopId: "x", scheduledDeparture: soon(min), track: "2" }, ...o });
const s3Trip = (stop: string, min = 30) => toTrip(itinerary(ride(`run-${stop}`, { mode: "SUBURBAN", displayName: "S3", headsign: "Bad Soden Bf", routeId: "r3", directionId: "1", from: place(stop, min) })));

test("cancelled departures: same line and direction only, sorted, once each", async () => {
  const stopTimes = [S3("late", 25), S3("early", 10), S3("early-copy", 10), S3("runs", 12, { tripCancelled: false }), S3("back", 11, { headsign: "Darmstadt", directionId: "0" }),
    S3("short", 20, { headsign: "Höchst" })]; // same route, turns back earlier
  await withPlanner(() => ({ stopTimes }), async (calls: string[]) => {
    const list = await cancelledFor([s3Trip("K1"), s3Trip("K1", 45)]);
    assert.deepEqual(list.map((d) => d.tripId), ["early", "short", "late"]);
    assert.deepEqual([list[0].line, list[0].number, list[0].track, list[0].cancelled], ["S3", "31", "2", true]);
    assert.equal(calls.length, 1); // one board for both trips
    const s = summarize([s3Trip("K1")], { lang: "en", cancelledDepartures: list })!;
    assert.match(s, /^Take the S3 .* Note: the \d\d:\d\d S3 is cancelled\.$/);
    assert.match(summarize([s3Trip("K1")], { cancelledDepartures: list })!, /S3 um \d\d:\d\d fällt aus/);
    assert.doesNotMatch(summarize([s3Trip("K1", 5)], { lang: "en", cancelledDepartures: list })!, /cancelled/); // yours leaves first
  });
  await withPlanner(() => assert.fail("no look-up"), async () => assert.deepEqual(await cancelledFor([s3Trip("K2", 300)]), [])); // hours ahead
});

test("a failing or very slow departure board never breaks or holds up the search", async () => {
  const plans = (stop: string) => ({ itineraries: [itinerary(ride("z", { from: place(stop, 5) }))] });
  const body = { from: { place: "50,8" }, to: { place: "51,9" } };
  await withPlanner((url: URL) => { if (!url.pathname.endsWith("/plan")) throw new Error("down"); return plans("F1"); }, async () => {
    const r = await refresh(body);
    assert.deepEqual([r.trips.length, r.cancelledDepartures, r.trips[0].checked], [1, [], false]);
  });
  await withPlanner((url: URL) => (url.pathname.endsWith("/plan") ? plans("F2") : new Promise(() => {})), async () => {
    const t = Date.now();
    const r = await refresh(body);
    assert.equal(r.trips.length, 1);
    assert.ok(Date.now() - t < 2500, `${Date.now() - t} ms`);
  });
});

// ---- double-check ----
test("one slow look-up doesn't throw away the others", async () => {
  const reply = (url: URL) => (url.searchParams.get("tripId") === "w-slow" ? new Promise(() => {}) : { legs: [ride("w-fast", { cancelled: true })] });
  await withPlanner(reply, async () => {
    const trips = await verifyTrips([toTrip(itinerary(ride("w-slow"))), toTrip(itinerary(ride("w-fast")))], { wait: 100 });
    assert.deepEqual(trips.map((t) => [t.cancelled, t.checked]), [[false, false], [true, true]]);
  });
});

test("the first ride of every trip is checked before later rides", async () => {
  await withPlanner(() => ({ legs: [ride("q")] }), async (calls: string[]) => {
    const trips = Array.from({ length: 7 }, (_, i) => toTrip(itinerary(ride(`q${i}-0`), ride(`q${i}-1`), ride(`q${i}-2`))));
    await verifyTrips(trips);
    const asked = calls.map((c: string) => new URL(c).searchParams.get("tripId"));
    assert.deepEqual(asked.slice(0, 7), trips.map((_, i) => `q${i}-0`));
    assert.equal(asked.length, 8);
    assert.ok(trips.every((t) => t.checked === false)); // not all their rides could be looked up
  });
});

// ---- loop lines ----
const loop = (tripId: string) => ride(tripId, { from: place("X", 0), to: place("Y", 40), intermediateStops: [place("A", 5), place("B", 10), place("C", 15), place("A", 20), place("D", 25)] });
test("a line that passes a stop twice: the time tells which pass", async () => {
  const ids = { tripId: "loop", fromStopId: place("A", 0).stopId!, toStopId: place("D", 0).stopId! };
  assert.deepEqual((sliceRide(loop("loop"), { ...ids, depPlanned: soon(20) }) as StatusFound).stops.map((s) => s.name), []);
  assert.deepEqual((sliceRide(loop("loop"), { ...ids, depPlanned: soon(5) }) as StatusFound).stops.map((s) => s.name), ["B", "C", "A"]);
  assert.equal((sliceRide(loop("loop"), ids) as StatusFound).stops.length, 3); // no time given: the first pass
  const reply = (url: URL) => (url.pathname.endsWith("/trip") ? { legs: [loop("loop2")] } : { itineraries: [itinerary(ride("on", { from: place("D", 60) }))].map((x) => ({ ...x, startTime: soon(60), endTime: soon(90) })) });
  await withPlanner(reply, async () => {
    const { trips } = await switchTo({ tripId: "loop2", stopId: ids.fromStopId, dep: soon(20), to: { name: "Z", place: "50,8" } });
    assert.ok(Math.abs(Date.parse(trips[0].legs[0].dep) - Date.parse(soon(20))) < 5000);
  });
});

// ---- limits and odd input ----
test("status look-ups per visitor are capped; reused data is free", async () => {
  const before = config.statusLookups;
  config.statusLookups = 3;
  try {
    await withPlanner(() => ({ legs: [ride("c")] }), async (calls: string[]) => {
      const ask = (ids: string[], who: string) => status({ rides: ids.map((tripId: string) => ({ tripId, fromStopId: place("A", 0).stopId!, toStopId: place("D", 0).stopId! })) }, who).then((r) => r.rides.map((x) => x.found));
      assert.deepEqual(await ask(["c1", "c2", "c3", "c4"], "me"), [true, true, true, false]);
      assert.deepEqual(await ask(["c1"], "me"), [true]);
      assert.deepEqual(await ask(["c5"], "someone else"), [true]);
      assert.equal(calls.length, 4);
    });
  } finally { config.statusLookups = before; }
});

test("odd input gets a plain answer, program errors stay on the server", async () => {
  const server = createServer(), real = globalThis.fetch, log = console.error;
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = async (path: string, body: unknown) => { const r = await real(url + path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }); return [r.status, (await r.json() as Problem).error || ""] as const; };
  console.error = () => {};
  globalThis.fetch = fake(async () => { throw new TypeError("fetch failed"); });
  try {
    for (const [path, body] of [["/api/ask", { text: 5 }], ["/api/ask", { text: {} }], ["/api/ask", null], ["/api/ask", "{"], ["/api/ask", "x".repeat(60_000)], ["/api/refresh", { from: { place: 5 }, to: { place: {} } }],
      ["/api/switch", { tripId: "x", to: { place: 5 } }], ["/api/switch", { tripId: {}, to: { place: "1,1" } }], ["/api/departures", { stopId: { a: 1 } }], ["/api/departures", { lat: "x", lon: null }], ["/api/vehicle", { tripId: 7 }]] as [string, unknown][]) {
      const [status, error] = await post(path, body);
      assert.equal(status, 400, `${path} ${JSON.stringify(body).slice(0, 60)}`);
      assert.ok(error && !/not a function|undefined|TypeError|Invalid/.test(error), error);
    }
    assert.equal((await post("/api/detect", { fixes: [null, { lat: null, lon: null, t: Date.now() }, { lat: "50", lon: 8, t: 1 }] }))[0], 200); // nothing usable: no candidates
    assert.equal((await post("/api/status", { rides: [null, 5, { tripId: {} }] }))[0], 200);
    const [status, error] = await post("/api/refresh", { from: { place: "50,8" }, to: { place: "51,9" }, time: "never" });
    assert.equal(status, 502);
    assert.match(error, /Versuch es gleich noch einmal/);
  } finally { globalThis.fetch = real; console.error = log; server.close(); server.closeAllConnections(); }
});

test("too many requests: one message, in the page's language", async () => {
  const server = createServer(), before = config.limits["/api/status"];
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  config.limits["/api/status"] = 0;
  const post = async (lang?: Lang) => { const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/status`, { method: "POST", body: JSON.stringify({ lang }) }); return [r.status, (await r.json() as Problem).error]; };
  try {
    assert.deepEqual(await post("en"), [429, "Too many requests. Please wait a few minutes."]);
    assert.deepEqual(await post(), [429, "Zu viele Anfragen. Bitte warte ein paar Minuten."]);
  } finally { config.limits["/api/status"] = before; server.close(); server.closeAllConnections(); }
});

test("cf-connecting-ip is only believed on Render", () => {
  const faked = from({ "cf-connecting-ip": "6.6.6.6" });
  assert.equal(visitorIp(faked, proxyFrom({})), "10.0.0.1");
  assert.equal(visitorIp(faked, proxyFrom({ TRUST_PROXY: "1" })), "10.0.0.1");
  assert.equal(visitorIp(faked, proxyFrom({ RENDER: "true" })), "6.6.6.6");
});

// ---- a cancelled line that isn't in the results at all ----
const Z = (id: string, min: number) => place(id, min, { lat: 51 + min / 100 }); // every stop somewhere else
const RB10 = (tripId: string, min: number, o = {}) => ({ tripId, displayName: "RB10 (25024)", mode: "REGIONAL_RAIL", headsign: "Koblenz Hbf", tripCancelled: true, place: { name: "Hbf", stopId: Z("H1", 0).stopId, scheduledDeparture: soon(min) }, ...o });
const toKoblenz = () => toTrip(itinerary(ride("RE2", { from: Z("H1", 30), to: Z("KO", 90), intermediateStops: [] })));

test("usual line cancelled and not in the results: shown when it goes to the destination, unrelated lines stay hidden", async () => {
  const stopTimes = [RB10("rb10-a", 10), RB10("rb10-b", 40), RB10("rb99", 5, { displayName: "RB99", headsign: "Elsewhere" })];
  const run = { "rb10-a": [Z("G", 0), Z("H1", 10), Z("KO", 95)], rb99: [Z("KO", 0), Z("H1", 5), Z("Q", 20)] }; // RB99 comes from there, it doesn't go there
  const reply = (url: URL) => {
    if (url.pathname.endsWith("/stoptimes")) return { stopTimes };
    const [from, mid, to] = run[url.searchParams.get("tripId") as keyof typeof run];
    return { legs: [ride("x", { cancelled: true, from, to, intermediateStops: [mid] })] };
  };
  await withPlanner(reply, async (calls: string[]) => {
    const list = await cancelledFor([toKoblenz()], { now: Date.now() });
    assert.deepEqual(list.map((d) => [d.tripId, d.line]), [["rb10-a", "RB10"], ["rb10-b", "RB10"]]);
    assert.equal(calls.length, 3); // the board, and one look-up per line
  });
});

test("other lines: at most 4 look-ups, soonest first, and a slow one hides only itself", async () => {
  const other = (i: number) => RB10(`o${i}`, 40 - i, { displayName: `RB2${i}`, place: { name: "Hbf", stopId: Z("H2", 0).stopId, scheduledDeparture: soon(40 - i) } });
  const reply = (url: URL) => {
    if (url.pathname.endsWith("/stoptimes")) return { stopTimes: [0, 1, 2, 3, 4, 5].map(other) };
    if (url.searchParams.get("tripId") === "o5") return new Promise(() => {});
    return { legs: [ride("x", { from: Z("H2", 35), to: Z("KO", 95), intermediateStops: [] })] };
  };
  await withPlanner(reply, async (calls: string[]) => {
    const trip = toTrip(itinerary(ride("RE3", { from: Z("H2", 45), to: Z("KO", 90), intermediateStops: [] })));
    const list = await cancelledFor([trip], { wait: 200 });
    assert.deepEqual(list.map((d) => d.tripId), ["o4", "o3", "o2"]);
    assert.equal(calls.length, 5);
  });
});

test("more time: 10 extra minutes per change reach the planner from plan, refresh and switch", async () => {
  const extra = (calls: string[]) => calls.filter((u) => u.includes("/plan")).map((u) => new URL(u).searchParams.get("additionalTransferTime"));
  const reply = (url: URL) => (url.pathname.includes("/trip") ? { legs: [ride("T1")] } : { itineraries: [itinerary(ride("R1"))] });
  const to = { name: "Z", place: "50.1,8.1" }, from = { name: "A", place: "50,8" };
  await withPlanner(reply, async (calls: string[]) => { await plan(from.place, to.place, { moreTime: true }); await plan(from.place, to.place, {}); assert.deepEqual(extra(calls), ["10", null]); });
  await withPlanner(reply, async (calls: string[]) => { await refresh({ from, to, time: soon(3), moreTime: true }); assert.deepEqual(new Set(extra(calls)), new Set(["10"])); });
  await withPlanner(reply, async (calls: string[]) => { await switchTo({ tripId: "more-time", stopId: place("A", 0).stopId, to, moreTime: true }).catch(() => {}); assert.ok(extra(calls).length); assert.deepEqual(new Set(extra(calls)), new Set(["10"])); });
});

test("no start and no location: asked for it at once, nobody else is asked, and the destination is kept", async () => {
  await withPlanner(() => [], async (calls: string[]) => {
    const body = { text: "nach Mainz in 20 min ohne ICE", lang: "de" };
    await assert.rejects(ask(body), (e) => { const { needStart, noAI, understood: u } = toldBy(e); return needStart === true && u?.to?.name === "Mainz" && u.to.place === null && !!u.time && u.prefer === "no_highspeed" && !noAI; });
    await assert.rejects(ask({ ...body, toPick: { name: "Mainz Hbf", place: "50,8.2", kind: "station" } }), (e) => toldBy(e).understood?.to?.name === "Mainz Hbf");
    await assert.rejects(ask({ text: "von zu Hause nach Mainz" }), (e) => toldBy(e).needStart === true);
    await assert.rejects(ask({ text: "nach Hause", lat: 50, lon: 8 }), (e) => e instanceof UserError && !toldBy(e).needStart);
    assert.equal(calls.length, 0);
  });
});

test("no destination: the page is told to ask for it, with what was understood; a place typed or tapped then is used", async () => {
  const map = (url: URL) => (url.pathname.includes("geocode") ? [{ type: "STOP", name: url.searchParams.get("text"), lat: 50, lon: 8.3, country: "DE", areas: [] }] : url.pathname.includes("plan") ? { itineraries: [itinerary(ride("RE1"))], direct: [] } : null);
  await withPlanner(map, async () => {
    const body = { text: "my location tomorrowe 9 am?", lang: "en", lat: 50, lon: 8 };
    await assert.rejects(ask(body), (e) => { const { needTo, understood: u } = toldBy(e); return needTo === true && u?.from?.kind === "gps" && u.to === null && !!u.time; });
    const a = await ask({ ...body, toText: "Worms" }) as AskTrips, b = await ask({ ...body, toPick: { name: "Worms Hbf", place: "50,8.3", kind: "station" } }) as AskTrips;
    assert.deepEqual([a.understood.to?.name, b.understood.to?.name, !!a.understood.time], ["Worms", "Worms Hbf", true]);
  });
});

test("a start typed after the question: the same question with it", async () => {
  const map = (url: URL) => (url.pathname.includes("geocode") ? [{ type: "STOP", name: url.searchParams.get("text"), lat: 50, lon: 8, country: "DE", areas: [] }] : url.pathname.includes("plan") ? { itineraries: [itinerary(ride("RE1"))], direct: [] } : null);
  await withPlanner(map, async () => {
    const a = await ask({ text: "nach Mainz", fromText: "Worms" }) as AskTrips;
    assert.deepEqual([a.understood.from?.name, a.understood.to?.name, a.trips.length], ["Worms", "Mainz", 1]);
  });
});

test("refresh, lighter: fewer trips and no search for cancelled ones, only when asked", async () => {
  const reply = (url: URL) => (url.pathname.includes("plan") ? { itineraries: ["a", "b", "c", "d"].map((x) => itinerary(ride(`${x}${url.searchParams.get("time")}`))) } : url.pathname.includes("stoptimes") ? { stopTimes: [] } : null);
  const run = (more: object) => withPlanner(reply, async (calls: string[]) => {
    const time = soon(5 + Math.random());
    const r = await refresh({ from: { place: `50.${Math.random()}`, name: "A" }, to: { place: "51,8", name: "D" }, time, ...more });
    return { trips: r.trips.length, gone: r.cancelledDepartures, vehicles: calls.filter((c: string) => c.includes("/trip?")).length, boards: calls.filter((c: string) => c.includes("stoptimes")).length };
  });
  assert.deepEqual(await run({ show: 2, gone: false }), { trips: 2, gone: [], vehicles: 2, boards: 0 });
  assert.equal((await run({ show: 1 })).trips, 1);
  for (const wrong of [{}, { show: 0 }, { show: "2" }, { show: 9 }, { show: null, gone: "no" }]) assert.equal((await run(wrong)).trips, 4, JSON.stringify(wrong));
});

test("walking is only suggested when you are there before the first train", () => {
  const now = Date.parse("2026-12-24T10:00:00Z"), trip = (end: string, cancelled = false) => ({ end, cancelled, legs: [{ mode: "BUS", cancelled } as Ride] });
  const at = (min: number) => new Date(now + min * 60000).toISOString();
  assert.equal(walkFirst(12, [trip(at(30))], {}, now), 12);
  assert.equal(walkFirst(12, [trip(at(10))], {}, now), null);
  assert.equal(walkFirst(12, [trip(at(10), true), trip(at(30))], {}, now), 12);
  assert.equal(walkFirst(12, [trip(at(70))], { time: at(60) }, now), null);
  assert.equal(walkFirst(12, [trip(at(30))], { arriveBy: true }, now), null);
  assert.equal(walkFirst(46, [trip(at(90))], {}, now), null);
  assert.equal(walkFirst(null, [trip(at(30))], {}, now), null);
});
