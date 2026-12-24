import { expect, test, vi } from "vitest";
import { normalTrip, query } from "../../../shared/fixtures/answers.ts";
import { storage, type StorageKey } from "./storage.ts";

test("what the old page saved is read as it is", () => {
  const put = (key: string, value: unknown) => localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  put("lang", "en"); put("dticket", "1"); put("moretime", "0"); put("al.wake", "1"); put("stationKind", "road"); put("station", "null"); put("stationLast", { stopId: "de:1" });
  put("places", { home: "Musterstraße 1, Darmstadt" });
  put("recent", [{ to: { name: "Mainz Hbf", place: "50,8", kind: "station" }, from: null }]);
  put("route", { a: { name: "A", place: "50,8" }, b: { name: "B", place: "50.1,8" }, dir: "ba", at: 5 });
  put("stations", [{ name: "Mainz Hbf", ask: { stopId: "de:2" } }, { name: "Köln Hbf", ask: { lat: 50.9, lon: 6.9 } }]);
  put("liveTrip", { trip: normalTrip, query, tracker: { m: 1 }, norun: true });
  expect([storage.get("lang"), storage.get("dticket"), storage.get("moretime"), storage.get("al.sound"), storage.get("al.wake"), storage.get("al.voice")]).toEqual(["en", true, false, true, true, false]);
  expect([storage.get("stationKind"), storage.get("station"), storage.get("stationLast")]).toEqual(["road", null, { stopId: "de:1" }]);
  expect(storage.get("places")).toEqual({ home: "Musterstraße 1, Darmstadt" });
  expect(storage.get("recent")[0]?.to.name).toBe("Mainz Hbf");
  expect(storage.get("route")).toMatchObject({ dir: "ba", at: 5 });
  expect(storage.get("stations")).toHaveLength(2);
  expect(storage.get("liveTrip")).toMatchObject({ norun: true, tracker: { m: 1 } });
});

test("broken data: the empty value, never an error", () => {
  const keys: StorageKey[] = ["places", "recent", "route", "station", "stationLast", "stations", "liveTrip"];
  for (const bad of ["", "null", "{", "5", '"x"', "[]", "{}", "[null,3,{}]", '{"a":{},"b":null}', '{"trip":{}}', '{"trip":{"legs":[]}}']) {
    for (const key of keys) {
      localStorage.setItem(key, bad);
      const got: unknown = storage.get(key);
      expect(got === null || (Array.isArray(got) ? got.length === 0 : Object.keys(got as object).length === 0), `${key} = ${bad}`).toBe(true);
    }
  }
  localStorage.setItem("lang", "fr");
  expect(storage.get("lang")).toBe("de");
});

test("a browser that saves nothing", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("no"); });
  expect(storage.set("dticket", true)).toBe(false);
  expect(storage.get("al.sound")).toBe(true);
});

test("written in the old shape", () => {
  storage.set("dticket", true); storage.set("station", null); storage.set("places", { work: "Mainz" }); storage.set("aikey", "test"); expect(storage.get("aikey")).toBeNull(); // doesn't look like a key
  expect(["dticket", "station", "places", "aikey"].map((k) => localStorage.getItem(k))).toEqual(["1", "null", '{"work":"Mainz"}', "test"]);
});
