// Runs before every page test: what jsdom lacks, and a clean phone each time. No test reaches a real server.
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { resetClock } from "../core/clock.ts";
import { setLang } from "../core/i18n/index.ts";

const calm = (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} });
if (typeof window !== "undefined") {
  window.matchMedia ??= calm as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.animate ??= (() => ({ cancel() {}, finish() {}, set onfinish(fn: () => void) { fn(); } })) as unknown as Element["animate"];
  Element.prototype.scrollTo ??= () => {};
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); };
}
beforeEach(() => { vi.stubGlobal("fetch", () => Promise.reject(new Error("a test asked a real server: use fakeServer()"))); });
afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); resetClock(); setLang("de"); });
