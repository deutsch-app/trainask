// The practice rides (?demo) through the whole engine, with the fast clock.
import { afterEach, assert, beforeEach, test, vi } from "vitest";
import { useRide } from "../../app/stores/ride.ts";
import { useSearch } from "../../app/stores/search.ts";
import { rereadSettings } from "../../app/stores/settings.ts";
import { now } from "../../core/clock.ts";
import { board, newPhone, onScreen, onward, settle, T, train, tripOf } from "../../test/rehearse.ts";
import { rideEngine } from "./engine.ts";
import { startSim, stopSim, type Scenario } from "./sim.ts";

let server: ReturnType<typeof newPhone>;
beforeEach(() => { localStorage.clear(); rereadSettings(); server = newPhone(); history.replaceState(null, "", "/?demo"); });
afterEach(async () => { if (useRide.getState().run) rideEngine.end(); stopSim(); history.replaceState(null, "", "/"); await settle(); vi.useRealTimers(); });

async function play(scenario: Scenario, until: number): Promise<string[]> {
  const seen: string[] = [];
  onScreen(tripOf(train({ track: "4", trackPlanned: "4" }), onward(26)));
  assert.ok(startSim(useSearch.getState().trips[0]!, { rate: 20, scenario }));
  rideEngine.start();
  while (now() < T + until * 60_000) { vi.advanceTimersByTime(250); await settle(); if (useRide.getState().run && seen.at(-1) !== board().board) seen.push(board().board); }
  return seen;
}
test("a normal ride and a tunnel end at the destination", async () => {
  for (const scenario of ["ride", "tunnel"] as const) {
    const seen = await play(scenario, 49);
    assert.strictEqual(seen.at(-1), "arrived", `${scenario}: ${seen.join()}`);
    assert.include(seen, "alight");
    assert.strictEqual(localStorage.getItem("liveTrip"), null);
    rideEngine.end();
    stopSim();
  }
});
test("missed, running for it, another platform", async () => {
  const missed = await play("miss", 9);
  assert.ok(["missed", "calm"].includes(missed.at(-1)!), missed.join());
  assert.strictEqual(server.asked("/api/ahead").length, 0, "the timetable doesn't know the practice clock");
  rideEngine.end(); stopSim();
  assert.include(await play("run", 2), "run");
  rideEngine.end(); stopSim();
  assert.include(await play("track", 2), "moved");
});
