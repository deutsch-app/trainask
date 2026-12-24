// The live screen draws made-up views (ride/examples.ts) and sends commands. It decides nothing.
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { rideStore } from "../../app/stores/ride.ts";
import { setSetting, useSettings } from "../../app/stores/settings.ts";
import { useView } from "../../app/stores/view.ts";
import { setClock } from "../../core/clock.ts";
import { setLang } from "../../core/i18n/index.ts";
import { useToast } from "../../ui/toast.ts";
import { useAid } from "../aid/open.ts";
import { device } from "../device/index.ts";
import { BOARDS, EXAMPLE_NOW, EXAMPLES, exampleView, SPECIAL } from "../ride/examples.ts";
import { alarm, rideEngine, useRideInfo, type BoardView, type LiveView } from "../ride/index.ts";
import { LiveBoard, LiveScreen, LiveThumb } from "./index.ts";
import { HOLD } from "./Pocket.tsx";

const boardVehicle = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../aid/index.ts", async () => ({ ...(await vi.importActual<object>("../aid/open.ts")), boardVehicle }));

const query = { from: null, to: { name: "Dom/Römer", place: "50.11,8.68" }, when: null, arriveBy: false, dticket: false } as never;
const put = (view: LiveView) => act(() => { rideStore.begin({ trips: [view.trip], sel: 0, query }); useRideInfo.setState({ view, pocket: false }); });
const All = () => <StrictMode><div id="board" tabIndex={-1}><LiveBoard /></div><main><LiveScreen /></main><LiveThumb /></StrictMode>;
/** What people see, without the flaps (they show every text twice: once for reading aloud). */
const seen = () => { const copy = document.body.cloneNode(true) as HTMLElement; copy.querySelectorAll("[aria-hidden]").forEach((x) => x.remove()); return copy.textContent!; };
const media = (...on: string[]) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: on.includes(q), media: q, addEventListener() {}, removeEventListener() {} }));
const PHONE = "(max-width:860px)";
let send: ReturnType<typeof vi.spyOn>;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  media(PHONE); setClock({ at: EXAMPLE_NOW, rate: 0 }); setLang("en"); boardVehicle.mockClear();
  send = vi.spyOn(rideEngine, "send").mockImplementation(() => {});
  useAid.setState({ open: null }); useToast.setState({ message: null }); useView.setState({ view: "live", bigMap: false });
  setSetting("wake", false);
});

describe.each(["de", "en"] as const)("every board, %s", (lang) => {
  test.each(Object.keys(EXAMPLES))("%s", (name) => {
    const errors = vi.spyOn(console, "error");
    setLang(lang);
    put(EXAMPLES[name]!);
    render(<All />);
    expect(document.querySelector("[data-board]")?.getAttribute("data-board")).toBe(EXAMPLES[name]!.board.board);
    expect(seen()).not.toMatch(/undefined|NaN|null|\{\w+\}|\u0001|<\/?(b|strong)>/);
    expect(errors).not.toHaveBeenCalled();
  });
});

const SENDS: [string, string, string][] = [
  ["moved", "I'm there", "there"], ["movedLeaving", "I'm on board", "aboard"], ["boarding", "I'm on board", "aboard"], ["ask", "Yes, I'm on", "aboard"], ["ask", "No", "missed"], ["waits", "It's gone", "gone"],
  ["run", "I can't run", "run-no"], ["calm", "I'll try anyway", "run-try"], ["calm", "Take the RB68 at 12:14", "take"], ["broken", "Take the RB68 at 12:14", "take"], ["brokenNothing", "Find another way", "alt"],
  ["missed", "Actually, I'm on it", "aboard"], ["catchUp", "Take the H at 12:02", "ahead"], ["catchUp", "Rather wait: 8 at 12:14", "take"], ["look", "Not there", "notthere"],
  ["onboardAsk", "Yes, I'm on", "aboard"], ["onboardAsk", "No", "missed"], ["alightRinging", "I'm awake", "awake"], ["readyRinging", "I'm awake", "awake"],
];
test.each(SENDS)("%s: %s", (name, label, command) => {
  put(EXAMPLES[name]!);
  render(<All />);
  press(label);
  expect(send.mock.calls).toEqual([[command]]);
});
test("'No' to a doubt opens 'which one am I in?', 'Yes' to the late one plans on from it; both stop the ringing first", () => {
  put(SPECIAL.onboardSkipped!);
  render(<All />);
  press("No");
  expect(send).toHaveBeenCalledWith("awake");
  expect(useAid.getState().open).toBe("which");
  send.mockClear();
  const view = EXAMPLES.look!, chance = { ...BOARDS.look.ride, stopId: "s", stop: "Luisenplatz", with: "h" };
  put({ ...view, trip: { ...view.trip, chance: chance as never } });
  press("Yes, I'm on");
  expect(send).toHaveBeenCalledWith("awake");
  expect(boardVehicle).toHaveBeenCalledWith(expect.objectContaining({ tripId: "t8", planned: chance.depPlanned, dep: chance.dep, stopId: "s" }), undefined, { inside: true });
});
test("the backup sends its own command", () => {
  put(SPECIAL.headingBackup!);
  render(<All />);
  press(/^If you miss it: RB68 at 12:28, arrives 14 min later/);
  put(SPECIAL.askCatchUp!);
  press(/^Catch up: H at 12:02, Luisenplatz: 8 at 12:09, tight/);
  expect(send.mock.calls).toEqual([["backup"], ["ahead"]]);
});

test("late: the planned time crossed out, red only from 3 minutes; a new time lights up once", () => {
  const late = (n: number): BoardView => ({ ...BOARDS.heading, ride: { ...BOARDS.heading.ride, dep: new Date(Date.parse(BOARDS.heading.ride.depPlanned) + n * 60_000).toISOString() } });
  put(exampleView(late(0)));
  const { container } = render(<All />), time = () => container.querySelector("[class*=real]")!;
  expect(container.querySelector("s.was")).toBeNull();
  expect(time().className).not.toMatch(/later|earlier/);
  put(exampleView(late(2)));
  expect(container.querySelector("s.was")?.textContent).toBe("12:08");
  expect(time().className).toMatch(/later/);
  expect(time().className).not.toMatch(/\b_?late(_|\b)/);
  put(exampleView(late(1)));
  expect(time().className).toMatch(/earlier/);
  put(exampleView(late(3)));
  expect(time().className).toMatch(/late_|late\b/);
});
test("the language changes in the middle: everything at once", () => {
  put(EXAMPLES.run!);
  render(<All />);
  expect(seen()).toContain("Jog!");
  act(() => setLang("de"));
  expect(seen()).toContain("Joggen!");
  expect(seen()).toContain("Weck mich");
  expect(seen()).not.toContain("Jog!");
});
test("the button you pressed is gone: the focus goes to the board; a button that stays keeps it", () => {
  put(EXAMPLES.moved!);
  render(<All />);
  screen.getByRole("button", { name: "I'm there" }).focus();
  put(EXAMPLES.waiting!);
  expect(document.activeElement?.id).toBe("board");
  put(EXAMPLES.missed!);
  const on = screen.getByRole("button", { name: "Actually, I'm on it" });
  on.focus();
  put({ ...EXAMPLES.missed!, board: { ...BOARDS.missed, other: { is: "loading" } } });
  expect(document.activeElement).toBe(on);
});
test("a button of the panel or the bar is gone: the focus goes to the board too", () => {
  for (const name of [/^If you miss it/, "Help"]) {
    put(SPECIAL.headingBackup!);
    render(<All />);
    screen.getByRole("button", { name }).focus();
    put(EXAMPLES.arrived!);
    expect(document.activeElement?.id).toBe("board");
    cleanup();
  }
});
test("arrived: first the planned time, then it flips to the real one", async () => {
  vi.useFakeTimers();
  put(EXAMPLES.arrived!);
  render(<All />);
  expect(seen()).toContain("11:57");
  act(() => { vi.advanceTimersByTime(950); });
  expect(seen()).toContain("12:00");
  expect(seen()).toContain("3 min later than planned");
  vi.useRealTimers();
  const end = vi.spyOn(rideEngine, "end").mockImplementation(() => {});
  press("Done");
  expect(end).toHaveBeenCalledWith();
  expect(screen.queryByRole("button", { name: "End trip" })).toBeNull();
  put(SPECIAL.arrivedClaim!);
  press(/money back/);
  expect(useAid.getState().open).toBe("claim");
});
test("End trip offers 'go on', but not after the last ride", () => {
  const end = vi.spyOn(rideEngine, "end").mockImplementation(() => {});
  put(EXAMPLES.heading!);
  render(<All />);
  press("End trip");
  put(EXAMPLES.lastWalk!);
  press("End trip");
  expect(end.mock.calls).toEqual([[{ undo: true }], [{ undo: false }]]);
});

describe("panel and bar", () => {
  const names = (el: HTMLElement) => within(el).queryAllByRole("button").filter((b) => !b.closest("details")).map((b) => b.textContent);
  const main = () => document.querySelector("main")!;
  test("phone: wake me, share, help in the bar; after arrival the bar is gone and share is back in the panel", () => {
    put(EXAMPLES.heading!);
    render(<All />);
    expect(names(screen.getByRole("navigation", { name: "During the trip" }))).toEqual(["Wake me", "Share", "Help"]);
    expect(names(main())).not.toContain("Share arrival");
    put(EXAMPLES.arrived!);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(names(main())).toEqual(["Share arrival"]);
  });
  test("computers and wide phones: help and share are in the panel (old bug R382)", () => {
    media();
    put(EXAMPLES.heading!);
    render(<><LiveBoard /><main><LiveScreen /></main></>);
    expect(names(main())).toEqual(expect.arrayContaining(["On a different one?", "Share arrival", "Help"]));
    press("Help");
    expect(useAid.getState().open).toBe("help");
    expect(names(main())).not.toContain("Map");
  });
  test("a 'Map' button where the strip has no room", () => {
    media(PHONE, "(max-width:860px) and (max-height:620px)");
    put(EXAMPLES.heading!);
    render(<All />);
    expect(names(main())).not.toContain("Map");
    put(EXAMPLES.onboard!);
    press("Map");
    expect(useView.getState().bigMap).toBe(true);
  });
  test("the bell: while it rings 'I'm awake', else 'Wake me' on or off with a message", () => {
    const toggle = vi.spyOn(alarm, "toggle").mockImplementation((what) => { const on = !useSettings.getState()[what]; setSetting(what, on); return on; });
    put(EXAMPLES.alightRinging!);
    render(<All />);
    const bell = within(screen.getByRole("navigation")).getByRole("button", { name: "Wake me" });
    fireEvent.click(bell);
    expect(send).toHaveBeenCalledWith("awake");
    expect(toggle).not.toHaveBeenCalled();
    put(EXAMPLES.onboard!);
    fireEvent.click(bell);
    expect(useToast.getState().message?.text).toMatch(/^Wake me is on/);
    expect(screen.getAllByRole("button", { name: "Wake me" }).map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
  });
  test("switches: sound, voice, test; notifications say when the browser forbids them", async () => {
    const toggle = vi.spyOn(alarm, "toggle").mockReturnValue(true), tried = vi.spyOn(alarm, "test").mockImplementation(() => {});
    vi.spyOn(device, "switchNotes").mockResolvedValue("blocked");
    put(EXAMPLES.heading!);
    render(<All />);
    press("Sound"); press("Voice"); press("Test the sound");
    expect(toggle.mock.calls).toEqual([["sound"], ["voice"]]);
    expect(tried).toHaveBeenCalledOnce();
    press(/^Notifications/);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/browser doesn't allow/));
  });
  test("an opened 'Whole trip' stays open when the board changes", () => {
    put(EXAMPLES.heading!);
    render(<All />);
    const whole = document.querySelector("details")!;
    whole.open = true;
    put(EXAMPLES.waiting!);
    expect(document.querySelector("details")).toBe(whole);
    expect(whole.open).toBe(true);
  });
});

describe("pocket", () => {
  const open = () => { vi.spyOn(rideEngine, "setPocket").mockImplementation((pocket) => useRideInfo.setState({ pocket })); put(SPECIAL.movedLeaving!); render(<All />); const from = screen.getByRole("button", { name: /pocket/ }); from.focus(); fireEvent.click(from); return from; };
  const dark = () => screen.queryByRole("dialog", { name: /pocket/ });
  test("only a long press opens it; the focus goes back", () => {
    vi.useFakeTimers();
    const from = open(), box = dark()!;
    expect(box.textContent).toContain("Gleis 3");
    expect(box.dataset.mood).toBe("track");
    fireEvent.pointerDown(box);
    act(() => { vi.advanceTimersByTime(HOLD - 100); });
    fireEvent.pointerUp(box);
    act(() => { vi.advanceTimersByTime(HOLD); });
    fireEvent.click(within(box).getByRole("button", { hidden: true }), { detail: 1 });
    expect(dark()).toBe(box);
    fireEvent.pointerDown(box);
    act(() => { vi.advanceTimersByTime(HOLD); });
    expect(dark()).toBeNull();
    expect(document.activeElement).toBe(from);
    vi.useRealTimers();
  });
  test("keyboard: one press or Escape is enough; the page behind can't be reached", () => {
    open();
    const page = [...document.body.children].find((x) => x.contains(document.querySelector("main"))) as HTMLElement;
    expect(page.inert).toBe(true);
    fireEvent.click(within(dark()!).getByRole("button", { hidden: true }), { detail: 0 });
    expect(dark()).toBeNull();
    expect(page.inert).toBe(false);
    act(() => rideEngine.setPocket(true));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(dark()).toBeNull();
  });
  test("nothing left to show: it closes by itself", () => {
    open();
    put(EXAMPLES.arrived!);
    act(() => useRideInfo.setState({ pocket: true }));
    expect(dark()).toBeNull();
    cleanup();
    expect(document.body.className).toBe("");
  });
});
