import { afterEach, expect, test, vi } from "vitest";
import { device } from "./index.ts";

const put = (what: object) => { for (const [k, value] of Object.entries(what)) Object.defineProperty(navigator, k, { configurable: true, value }); };
afterEach(() => { for (const k of ["share", "clipboard"]) Reflect.deleteProperty(navigator, k); });

test("the share menu gets the text alone, a link only when there is one", async () => {
  const share = vi.fn(async () => {});
  put({ share });
  expect(await device.share("Um 14:20 da")).toBe("shared");
  await device.share("Karte", "https://example.org/");
  expect(share.mock.calls).toEqual([[{ text: "Um 14:20 da" }], [{ text: "Karte", url: "https://example.org/" }]]);
});

test("closed by you: nothing is copied; failed or missing: copied; not even that: failed", async () => {
  const writeText = vi.fn(async () => {});
  put({ share: async () => { throw new DOMException("closed", "AbortError"); }, clipboard: { writeText } });
  expect(await device.share("x")).toBe("cancelled");
  expect(writeText).not.toHaveBeenCalled();
  put({ share: async () => { throw new DOMException("no", "NotAllowedError"); } });
  expect(await device.share("x")).toBe("copied");
  put({ share: undefined, clipboard: undefined });
  expect(await device.share("x")).toBe("failed");
});
