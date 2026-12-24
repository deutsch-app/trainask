import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import { ride, stop, trip, walk } from "../../../../shared/fixtures/build.ts";
import { setLang } from "../../core/i18n/index.ts";
import { atNight } from "./style.ts";
import { createTripMap } from "./tripMap.ts";

let L: typeof import("leaflet"), size = { x: 800, y: 600 }, calm = true, phone = false, strip = false, resized = () => {};
const DA: [number, number] = [49.87, 8.63], LA: [number, number] = [49.99, 8.66], FF: [number, number] = [50.1, 8.66];
const re = (o = {}) => ride("re60", "RE60", 5, 25, { track: "3", fromPos: DA, toPos: FF, path: [DA, LA, FF], stops: [stop("Langen <b>", 15, LA)], ...o });
const toStop = walk(5, 0, { fromPos: [49.86, 8.64], toPos: DA });

beforeAll(async () => {
  Object.defineProperty(SVGSVGElement.prototype, "createSVGRect", { configurable: true, value: () => ({}) }); // Leaflet asks for this before it draws lines
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => size.x });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => size.y });
  L = (await import("leaflet")).default;
});
beforeEach(() => {
  size = { x: 800, y: 600 }; calm = true; phone = strip = false;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("860") ? phone : calm, addEventListener() {}, removeEventListener() {} })); // less motion: the map jumps
  vi.stubGlobal("ResizeObserver", class { constructor(fn: () => void) { resized = fn; } observe() {} disconnect() {} });
});
const make = (onLeg = vi.fn()) => { const m = createTripMap(L, { onLeg, strip: () => strip }); document.body.append(m.el); return m; };
const lines = (m: { el: HTMLElement }) => [...m.el.querySelectorAll(".leaflet-overlay-pane path")].map((p) => ({ dash: p.getAttribute("stroke-dasharray"), width: p.getAttribute("stroke-width"), opacity: Number(p.getAttribute("stroke-opacity")), color: p.getAttribute("stroke") }));

test("starts with Germany; zoom buttons only on computers, in your language", () => {
  const m = make();
  expect([m.map.getCenter().lat, m.map.getCenter().lng, m.map.getZoom()]).toEqual([51.1, 10.4, 6]);
  expect(m.el.querySelector(".leaflet-control-zoom-in")!.getAttribute("title")).toBe("Näher heran");
  setLang("en");
  m.reword();
  expect(m.el.querySelector(".leaflet-control-zoom-in")!.getAttribute("title")).toBe("Zoom in");
  phone = true;
  expect(make().el.querySelector(".leaflet-control-zoom")).toBeNull();
});

test("walks dotted, rides with a dark outline, stops, boarding point, A and B", () => {
  const m = make();
  m.draw(trip([toStop, re()]), false);
  expect(lines(m)).toMatchObject([{ dash: "2 9", width: "5" }, { width: "11", opacity: 0.9 }, { dash: null, width: "6" }, { width: "2" }]);
  expect([...m.el.querySelectorAll(".leaflet-marker-icon")].map((x) => x.textContent)).toEqual(["", "A", "B"]);
});

test("names of stops are text, never HTML", () => {
  const m = make();
  m.draw(trip([re()]), false);
  m.map.eachLayer((layer) => { if (layer instanceof L.CircleMarker && !(layer instanceof L.Circle)) layer.openTooltip(); });
  expect(m.el.querySelector(".leaflet-tooltip")!.textContent).toBe("Langen <b> · 12:15");
  expect(m.el.querySelector(".leaflet-tooltip b")).toBeNull();
});

test("a cancelled ride is dashed and stays dimmed, also after something was highlighted (old bug)", () => {
  const m = make();
  m.draw(trip([toStop, re({ cancelled: true })]), false);
  const dimmed = [{ opacity: 1 }, { dash: "4 12", opacity: 0.45 }, { dash: "4 12", opacity: 0.5 }, { opacity: 0.5 }];
  expect(lines(m)).toMatchObject(dimmed);
  m.light(0);
  expect(lines(m).map((l) => l.opacity)).toEqual([1, 0.18, 0.18, 0.18]);
  m.light(null);
  expect(lines(m)).toMatchObject(dimmed);
});

test("new times: redrawn without moving, and the highlighted step stays bright", () => {
  const m = make();
  m.draw(trip([toStop, re()]), false);
  m.fitRoute();
  m.light(1);
  const before = [m.map.getCenter(), m.map.getZoom()];
  m.draw(trip([toStop, re({ late: 4 })]), true);
  expect([m.map.getCenter(), m.map.getZoom()]).toEqual(before);
  expect(lines(m)[0]!.opacity).toBe(0.18);
  expect(m.el.querySelectorAll(".leaflet-overlay-pane path")).toHaveLength(4); // the old route is gone
});

test("no path: a straight line; nothing known at all: nothing breaks", () => {
  const m = make();
  m.draw(trip([re({ path: [], stops: [] })]), false);
  expect(lines(m)).toHaveLength(2);
  m.draw(trip([walk(5, 0)]), false);
  m.fitRoute(); m.fitLeg(0); m.fitStop(0); m.fitStop(7);
  expect(lines(m)).toHaveLength(0);
});

test("on the trip strip of a phone the route keeps clear of the two buttons", () => {
  phone = true; strip = true; size = { x: 375, y: 150 };
  const m = make();
  m.draw(trip([re()]), false);
  m.fitRoute();
  const inside = [DA, FF].map((p) => m.map.latLngToContainerPoint(p));
  const clear = inside.every((p) => p.y >= 69) || inside.every((p) => p.x >= 77 && p.x <= 375 - 77);
  expect(clear).toBe(true);
  expect(inside.every((p) => p.y <= 150 - 23)).toBe(true);
});

test("a new size fits again what was shown: phones always, computers when the map appears", () => {
  phone = true;
  const m = make();
  m.draw(trip([re()]), false);
  size = { x: 375, y: 168 }; m.fitRoute(); resized();
  const small = m.map.getZoom();
  size = { x: 375, y: 740 }; resized();
  expect(m.map.getZoom()).toBeGreaterThan(small);
  phone = false;
  const wide = make();
  wide.draw(trip([re()]), false);
  size = { x: 800, y: 0 }; resized(); wide.fitRoute();
  size = { x: 800, y: 600 }; resized();
  expect(wide.map.getBounds().contains(DA)).toBe(true);
  wide.map.setZoom(6);
  size = { x: 700, y: 600 }; resized();
  expect(wide.map.getZoom()).toBe(6);
  phone = true; size = { x: 375, y: 740 }; resized(); wide.map.setZoom(6);
  phone = false; size = { x: 900, y: 375 }; resized(); // turned to landscape
  expect(wide.map.getZoom()).toBeGreaterThan(6);
});

test("you and the goal: moves for a new goal or when you leave the picture, not while you look around", () => {
  vi.useFakeTimers();
  const m = make(), at = (pos: [number, number]) => m.you({ pos, icon: null, guess: false });
  expect(m.follow(DA, "a", 17)).toBeNull();       // nobody knows where you are
  at([49.86, 8.62]);
  expect(m.follow(DA, "a", 17)).toBe("moved");
  expect(m.follow(DA, "a", 17)).toBe("stays");
  at([49.8, 8.5]);
  expect(m.follow(DA, "a", 17)).toBe("moved");
  m.map.fire("dragstart");
  expect(m.follow(FF, "b", 13)).toBe("stays");
  vi.advanceTimersByTime(20_001);
  expect(m.follow(FF, "b", 13)).toBe("moved");
  expect(m.map.getZoom()).toBeLessThanOrEqual(13);
  m.el.dispatchEvent(new Event("wheel"));
  expect(m.follow(DA, "a", 17)).toBe("stays");
  m.free();
  expect(m.follow(FF, "b", 13)).toBe("moved");
  m.el.querySelector<HTMLElement>(".leaflet-control-zoom-out")!.click();
  expect(m.follow(DA, "a", 17)).toBe("stays");   // the zoom buttons count as well
  m.free();
  expect(m.follow(DA, "a", 17)).toBe("moved");
  vi.useRealTimers();
});

test.each([[true, false], [false, true]])("less motion %s: the map flies %s", (less, flies) => {
  calm = less;
  const m = make(), fit = vi.spyOn(m.map, "fitBounds");
  m.draw(trip([re()]), false);
  m.fitRoute();
  expect(fit.mock.calls[0]![1]).toMatchObject({ animate: flies });
});

test("asked for something in the middle of a zoom: done when it ends", () => {
  const m = make();
  m.draw(trip([re()]), false);
  m.map.fire("zoomanim", { center: m.map.getCenter(), zoom: 7 });
  m.fitRoute();
  expect(m.map.getZoom()).toBe(6);
  m.map.fire("zoomend");
  expect(m.map.getZoom()).toBeGreaterThan(8);
});

test("your position: dot, symbol, paler when only worked out, gone when unknown", async () => {
  const m = make(), mark = () => m.el.querySelector<HTMLElement>(".leaflet-marker-icon");
  m.you({ pos: DA, icon: null, guess: false });
  expect(mark()!.style.opacity).toBe("1");
  m.you({ pos: LA, icon: "train", guess: true });
  expect(mark()!.style.opacity).toBe("0.6");
  await vi.waitFor(() => expect(mark()!.querySelector("svg")).not.toBeNull());
  m.you(null);
  expect(mark()).toBeNull();
});

test("a tapped leg is reported", () => {
  const onLeg = vi.fn(), m = make(onLeg);
  m.draw(trip([toStop, re()]), false);
  m.map.eachLayer((layer) => { if (layer instanceof L.Marker && layer.options.zIndexOffset === 500) layer.fire("click"); });
  expect(onLeg).toHaveBeenCalledWith(1);
});

test("the background: violet becomes petrol, ground darker, texts as bright as before", () => {
  const layer = (type: string, paint: object) => ({ id: type, type, paint });
  const out = atNight({ version: 8, sources: {}, layers: [layer("fill", { a: "hsl(225,20%,50%)", b: "#45516E", c: "#ffffff" }), layer("symbol", { a: "hsla(210,10%,50%,0.4)" }), { id: "x", type: "background" }] } as unknown as StyleSpecification);
  expect(out.layers.map((l) => l.paint)).toEqual([{ a: "hsl(202,20%,31%)", b: "#112d3c", c: "#ffffff" }, { a: "hsla(202,10%,50%,0.4)" }, undefined]);
});
