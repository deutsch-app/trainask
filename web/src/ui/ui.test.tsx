import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { at, NOW } from "../../../shared/fixtures/build.ts";
import { now, setClock } from "../core/clock.ts";
import { setLang } from "../core/i18n/index.ts";
import { hm } from "../core/time.ts";
import { startViews } from "../app/stores/view.ts";
import { Button, Chip, IconButton } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { Clock, LineBadge, PlatformSign } from "./signs.tsx";
import { T, useT } from "./T.tsx";
import { Flaps, Ticking } from "./Ticking.tsx";
import { hideToast, toast } from "./toast.ts";
import { Toast } from "./Toast.tsx";

afterEach(() => { vi.useRealTimers(); act(hideToast); });

test("texts: bold parts, values as plain text, and drawn again in the other language", () => {
  const { container } = render(<p><T k="veh.between" v={{ a: "Langen", b: "<b>Frankfurt</b>", time: "12:30" }} /></p>);
  expect(container.querySelectorAll("b")).toHaveLength(1);
  expect(container.textContent).toBe("Zwischen Langen und <b>Frankfurt</b> (an 12:30)");
  act(() => setLang("en"));
  expect(container.textContent).toBe("Between Langen and <b>Frankfurt</b> (arrives 12:30)");
});
test("texts: plurals with a real number", () => {
  const { container } = render(<p><T k="changes" v={{ n: 1 }} /> <T k="changes" v={{ n: 3 }} /></p>);
  expect(container.textContent).toBe("1 Umstieg 3 Umstiege");
});

test("buttons: never submit by accident, a symbol has a name, a wish says if it's on", () => {
  render(<><Button icon="map">Karte</Button><IconButton icon="x" label="Schließen" /><Chip on>Schnell</Chip><Chip>Mainz</Chip></>);
  expect(screen.getByRole("button", { name: "Karte" }).getAttribute("type")).toBe("button");
  expect(screen.getByRole("button", { name: "Schließen" }).querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect([screen.getByText("Schnell").getAttribute("aria-pressed"), screen.getByText("Mainz").getAttribute("aria-pressed")]).toEqual(["true", null]);
});

test("signs: platform changed, late times", () => {
  const { container } = render(<>
    <LineBadge line="S3" mode="SUBURBAN" />
    <i id="moved"><PlatformSign ride={{ mode: "REGIONAL_RAIL", track: "Gleis 7", trackPlanned: "5" }} /></i>
    <i id="none"><PlatformSign ride={{ mode: "BUS", track: "" }} /></i>
    <i id="late"><Clock at={at(18)} planned={at(14)} /></i><i id="few"><Clock at={at(15)} planned={at(14)} /></i>
  </>);
  const text = (id: string) => container.querySelector(`#${id}`)?.textContent;
  expect([text("moved"), text("none"), text("late"), text("few")]).toEqual(["Gleis7neu", "", "12:18 12:14", "12:15 +1"]);
});

test("a ticking text draws only itself, and only when it changed", () => {
  vi.useFakeTimers();
  setClock({ at: NOW, rate: 1 });
  let outer = 0, asked = 0;
  const Box = () => { outer++; return <p><Ticking text={() => { asked++; return hm(now()); }} /></p>; };
  const { container } = render(<Box />);
  const before = asked;
  act(() => { vi.advanceTimersByTime(61_000); });
  expect([container.textContent, outer]).toEqual(["12:01", 1]);
  expect(asked).toBeGreaterThan(before + 50);
});
test("flaps: one word for screen readers, only changed characters move", () => {
  const { container, rerender } = render(<Flaps text="12:09" />);
  rerender(<Flaps text="12:10" />);
  expect(container.querySelector(".sr")?.textContent).toBe("12:10");
  expect(container.querySelectorAll(".fl-n")).toHaveLength(2);
});

test("messages: from anywhere, with a button, gone by themselves", () => {
  vi.useFakeTimers();
  render(<Toast />);
  const run = vi.fn();
  act(() => toast("Beendet", "good", { label: "Weiter", run }));
  fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
  expect(run).toHaveBeenCalledOnce();
  expect(screen.getByRole("alert").textContent).toBe("");
  act(() => toast("S3 fällt aus", "bad"));
  act(() => { vi.advanceTimersByTime(8000); });
  expect(screen.getByRole("alert").textContent).toBe("S3 fällt aus");
  act(() => { vi.advanceTimersByTime(1500); });
  expect(screen.getByRole("alert").textContent).toBe("");
});

const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));
test("a dialog closes once: X, beside it, Escape, the phone's back button; the focus goes back", async () => {
  const stop = startViews(), closed = vi.fn();
  const Page = () => {
    const [open, setOpen] = useState(false), t = useT();
    return <><button type="button" onClick={() => setOpen(true)}>auf</button>{open && <Dialog title={t("map.open")} onClose={() => { closed(); setOpen(false); }}><p>Inhalt</p></Dialog>}</>;
  };
  try {
    render(<StrictMode><Page /></StrictMode>);
    const opener = screen.getByText("auf"), dialog = () => document.querySelector("dialog");
    const ways: (() => void)[] = [
      () => fireEvent.click(screen.getByRole("button", { name: "Schließen" })),
      () => fireEvent.click(dialog()!),
      () => act(() => dialog()!.close()),
      () => history.back(),
    ];
    for (const [i, close] of ways.entries()) {
      opener.focus(); fireEvent.click(opener); await settle();
      expect(dialog()?.open, `way ${i}`).toBe(true);
      close(); await settle();
      expect([dialog(), closed.mock.calls.length, document.activeElement], `way ${i}`).toEqual([null, i + 1, opener]);
      expect((history.state as { n: number }).n, `way ${i}`).toBe(0);
    }
  } finally { stop(); }
});

test("a broken part says so and can be tried again", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  let broken = true;
  const Part = () => { if (broken) throw new Error("x"); return <p>geht</p>; };
  render(<ErrorBoundary><Part /></ErrorBoundary>);
  broken = false;
  fireEvent.click(screen.getByRole("button", { name: "Nochmal versuchen" }));
  expect(screen.getByText("geht")).toBeTruthy();
});
