import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ride, trip } from "../../../../shared/fixtures/build.ts";
import { fakeServer } from "../../../../shared/fixtures/fetch.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { useView } from "../../app/stores/view.ts";

const lib = vi.hoisted(() => ({ broken: false, glBroken: false, gl: true, layers: [] as string[], removed: 0 }));
vi.mock("@maplibre/maplibre-gl-leaflet", async () => {
  const { default: L } = await import("leaflet");
  const Layer = L.Layer.extend({ onAdd() { if (lib.glBroken) throw new Error("no context"); lib.layers.push("vector"); }, onRemove() {}, getMaplibreMap: () => ({ on() {} }) });
  return { maplibreGL: () => new (Layer as unknown as new () => object)() };
});
let fresh: typeof import("./index.ts");

beforeEach(async () => {
  Object.assign(lib, { broken: false, glBroken: false, gl: true, layers: [] });
  Object.defineProperty(SVGSVGElement.prototype, "createSVGRect", { configurable: true, value: () => ({}) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => (lib.gl ? { getExtension: () => null } : null)) as never);
  const server = fakeServer({});
  vi.stubGlobal("fetch", (url: string, o?: RequestInit) => (String(url).includes("openfreemap") ? (lib.broken ? Promise.reject(new Error("offline")) : Promise.resolve(Response.json({ version: 8, sources: {}, layers: [] }))) : server.fetch(url, o)));
  vi.resetModules();
  fresh = await import("./index.ts");
  useSearch.setState({ trips: [trip([ride("a", "RE60", 5, 25, { fromPos: [49.8, 8.6], toPos: [50.1, 8.6] })])], sel: 0 });
  useView.setState({ view: "trip" });
});
afterEach(() => { search.clear(); useView.setState({ view: "home" }); vi.doUnmock("leaflet"); });

const tiles = () => document.querySelectorAll(".leaflet-tile-pane img, .leaflet-tile-pane .leaflet-layer").length;

test("the map appears, once, also in StrictMode; five times open and close leave one map", async () => {
  for (let i = 0; i < 5; i++) {
    const { unmount } = render(<StrictMode><fresh.MapPanel /></StrictMode>);
    await vi.waitFor(() => expect(document.querySelectorAll(".leaflet-container")).toHaveLength(1));
    unmount();
    expect(document.querySelector(".leaflet-container")).toBeNull();
  }
  await vi.waitFor(() => expect(lib.layers).toEqual(["vector"]));
});

test("a step tapped before the map was there is gone with its screen, or with the big map", async () => {
  const first = render(<fresh.MapPanel />);
  act(() => fresh.showLeg(3));
  first.unmount();
  expect(fresh.useMapFocus.getState().leg).toBeNull();
  render(<fresh.MapPanel />);
  const view = await import("../../app/stores/view.ts");
  act(() => { view.useView.setState({ bigMap: true }); fresh.showLeg(3); });
  act(() => view.useView.setState({ bigMap: false }));
  expect(fresh.useMapFocus.getState().leg).toBeNull();
  await vi.waitFor(() => expect(lib.layers).toEqual(["vector"])); // all loaded before the next test
});

test.each([["no WebGL", { gl: false }], ["the vector map breaks", { glBroken: true }], ["its style doesn't load", { broken: true }]])("%s: grey OpenStreetMap instead", async (_, wrong) => {
  Object.assign(lib, wrong);
  render(<fresh.MapPanel />);
  await vi.waitFor(() => expect(document.querySelector(".leaflet-container")?.className).toMatch(/grey/));
  expect(document.querySelector(".leaflet-control-attribution")!.textContent).toContain("OpenStreetMap");
  expect(lib.layers).toEqual([]);
  expect(tiles()).toBeGreaterThan(0);
});

test("Leaflet can't be loaded: a sentence instead of the map, and once more when the connection is back", async () => {
  vi.resetModules();
  vi.doMock("leaflet", () => { throw new Error("offline"); });
  fresh = await import("./index.ts");
  render(<fresh.MapPanel />);
  await screen.findByText(/Karte lädt gerade nicht/);
  expect(await fresh.smallMap(document.body)).toBeNull();
  vi.doUnmock("leaflet");
  await act(async () => { dispatchEvent(new Event("online")); });
  await vi.waitFor(() => expect(document.querySelector(".leaflet-container")).not.toBeNull());
  expect(screen.queryByText(/Karte lädt gerade nicht/)).toBeNull();
});

test("the small map: its own, dark, closed safely, also twice or before it was there", async () => {
  const el = document.body.appendChild(document.createElement("div")), small = await fresh.smallMap(el);
  small!.map.setView([50, 8], 12);
  await vi.waitFor(() => expect(lib.layers).toEqual(["vector"]));
  expect(el.querySelector(".leaflet-control-attribution")).toBeNull();
  small!.remove(); small!.remove();
  await vi.waitFor(() => expect(el.querySelector(".leaflet-map-pane")).toBeNull());
  el.remove();
  expect(await fresh.smallMap(el)).toBeNull();
});
