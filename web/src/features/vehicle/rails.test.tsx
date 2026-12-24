import { act, render } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { at, NOW } from "../../../../shared/fixtures/build.ts";
import { setClock } from "../../core/clock.ts";
import { along, phase, Rail, railSpan, StopStrip, times, type RailRide } from "./index.ts";

const train = (o: Partial<RailRide> = {}): RailRide => ({ tripId: "a", line: "RE60", mode: "REGIONAL_RAIL", dep: at(5), planned: at(5), arr: at(4), ...o });
const media = (on: string[]) => { window.matchMedia = ((query: string) => ({ matches: on.some((x) => query.includes(x)), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia; };
/** The clock at minute `min`; the next beat has run. */
const goTo = (min: number) => act(async () => { setClock({ at: Date.parse(at(min)), rate: 0 }); });
const xOf = (el: Element) => Number(/translate3d\((-?[\d.]+)px/.exec((el as HTMLElement).style.transform)?.[1]);

beforeEach(async () => {
  media([]);
  setClock({ at: NOW, rate: 0 });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(80);
});

test("times: every train stands at least 40 s; one that starts here 5 minutes, one that ends here 3 minutes after it came", () => {
  const span = (o: Partial<RailRide>) => { const x = times(train(o)); return [(x.arr - NOW) / 1000, (x.dep - NOW) / 1000]; };
  expect(span({})).toEqual([240, 300]);
  expect(span({ arr: at(5) })).toEqual([260, 300]);
  expect(span({ arr: at(30) })).toEqual([260, 300]);           // a leg: its arrival is somewhere else
  expect(span({ arr: null, starts: true })).toEqual([0, 300]);
  expect(span({ arr: null, ends: true })).toEqual([300, 480]);
});
test("phases: coming, in, out for 25 s, gone", () => {
  const x = times(train()), look = (s: number) => phase(x, NOW + s * 1000);
  expect([look(239), look(240), look(299), look(300), look(324), look(325)]).toEqual(["coming", "in", "in", "out", "out", "gone"]);
});
test("a rail shows 15 minutes on phones, 20 on computers; the last minutes get more room", () => {
  expect(railSpan()).toBe(20);
  media(["max-width"]);
  expect(railSpan()).toBe(15);
  expect([along(0, 15), along(15, 15), along(-3, 15)]).toEqual([0, 1, 0]);
  expect(along(5, 15)).toBeGreaterThan(1 / 3);
});

test("a train glides in, stands, pulls out and is gone; its headlight is off while it stands", async () => {
  const { container } = render(<Rail trains={[train()]} />), tr = container.querySelector("[data-arr]")!;
  await goTo(0);
  const far = xOf(tr);
  expect(far).toBeGreaterThan(6);
  await goTo(3.5);
  expect(xOf(tr)).toBeLessThan(far);
  expect(tr.hasAttribute("data-glide")).toBe(true);
  await goTo(4.5);
  expect([xOf(tr), tr.hasAttribute("data-halt")]).toEqual([6, true]);
  await goTo(5.2);
  expect(xOf(tr)).toBeLessThan(6);
  expect(tr.hasAttribute("data-halt")).toBe(false);
  await goTo(5.5);
  expect(tr.hasAttribute("data-hid")).toBe(true);
});
test("two trains never share a place", async () => {
  const { container } = render(<Rail trains={[train(), train({ tripId: "b", arr: at(4.5), dep: at(6) })]} />);
  await goTo(4.7);
  const [a, b] = [...container.querySelectorAll("[data-arr]")].map(xOf);
  expect(b! - a!).toBe(88);
});
test("a cancelled one never pulls out", async () => {
  const { container } = render(<Rail trains={[train({ cancelled: true })]} />), tr = container.querySelector("[data-arr]")!;
  await goTo(4.9);
  expect(tr.hasAttribute("data-hid")).toBe(false);
  await goTo(5.1);
  expect([xOf(tr), tr.hasAttribute("data-hid")]).toEqual([6, true]);
});
test("new trains roll in once; not when they were here before, and not with less motion", async () => {
  const intro = async (still: boolean) => {
    const { container, unmount } = render(<Rail trains={[train()]} still={still} />);
    await act(async () => {});
    const is = container.querySelector("[data-arr]")!.hasAttribute("data-intro");
    unmount();
    return is;
  };
  expect(await intro(false)).toBe(true);
  expect(await intro(true)).toBe(false);
  media(["reduced-motion"]);
  expect(await intro(false)).toBe(false);
});
test("less motion: nothing glides", async () => {
  media(["reduced-motion"]);
  const { container } = render(<Rail trains={[train()]} />);
  await goTo(1);
  await goTo(3.5);
  expect(container.querySelector("[data-glide]")).toBeNull();
});
test("fresh times keep the train, a new trip is a new one", async () => {
  const { container, rerender } = render(<Rail trains={[train()]} />), tr = container.querySelector("[data-arr]");
  rerender(<Rail trains={[train({ dep: at(8), arr: at(7) })]} />);
  expect(container.querySelector("[data-arr]")).toBe(tr);
  expect(tr!.getAttribute("data-arr")).toBe(String(Date.parse(at(7))));
  rerender(<Rail trains={[train({ tripId: "z" })]} />);
  expect(container.querySelector("[data-arr]")).not.toBe(tr);
});
test("under a dialog the rails stand still", async () => {
  const { container } = render(<Rail trains={[train()]} />), tr = container.querySelector("[data-arr]")!, dialog = document.createElement("dialog");
  await goTo(1);
  const x = xOf(tr);
  dialog.open = true;
  document.body.append(dialog);
  await goTo(3);
  expect(xOf(tr)).toBe(x);
  dialog.remove();
  await goTo(3);
  expect(xOf(tr)).toBeLessThan(x);
});

test("the strip: five stations at most, yours are marked, and the train stands at 24 %", async () => {
  const stops = Array.from({ length: 12 }, (_, i) => ({ name: `Halt ${i} Hauptbahnhof`, arr: at(i * 5), dep: i === 11 ? null : at(i * 5), yours: i === 7 }));
  const { container } = render(<StopStrip ride={{ line: "RE60", mode: "REGIONAL_RAIL" }} stops={stops} />);
  await goTo(30);
  const marks = [...container.querySelectorAll<HTMLElement>("[data-look]")];
  expect(marks.map((m) => m.textContent)).toEqual([5, 6, 7, 8, 9].map((i) => `Halt ${i} Hbf`));
  expect(marks.map((m) => m.dataset.look)).toEqual(["past", "past", "next", "far", "far"]);
  expect(marks.filter((m) => "yours" in m.dataset).map((m) => m.textContent)).toEqual(["Halt 7 Hbf"]);
  expect(xOf(marks[0]!.parentElement!)).toBeCloseTo(400 * 0.24 - 6 * 112, 0);
});
test("the strip with less motion stands at a stop or halfway", async () => {
  media(["reduced-motion"]);
  const { container } = render(<StopStrip ride={{ line: "4", mode: "TRAM" }} stops={[{ name: "A", arr: at(0), dep: at(0) }, { name: "B", arr: at(10), dep: at(10) }]} />);
  await goTo(2);
  expect(xOf(container.querySelector("[data-look]")!.parentElement!)).toBeCloseTo(96 - 56, 0);
});
