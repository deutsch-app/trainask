// Can this page be installed as an app? Chrome and Edge tell us once, soon after the start and whatever screen is open:
// so we listen from the moment this file is loaded.

import { create } from "zustand";

/** Chrome's event. Not in TypeScript's list, because only some browsers have it. */
interface InstallEvent extends Event { prompt: () => Promise<unknown>; userChoice: Promise<unknown> }

// Chrome, Edge and Firefox on the iPhone call themselves CriOS / EdgiOS / FxiOS
export const isOtherIOSBrowser = (): boolean => /CriOS|EdgiOS|FxiOS/.test(navigator.userAgent);
/** iPads call themselves a Mac, but no Mac has a touch screen. */
export const isIOS = (): boolean => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** prompt: the browser's own question is ready. steps: iPhone, there you do it by hand. */
export const useInstall = create<{ way: "none" | "prompt" | "steps" }>()(() => ({ way: "none" }));
let event: InstallEvent | null = null;

export function watchInstall(): void {
  if (isInstalled()) return;
  if (isIOS()) useInstall.setState({ way: "steps" });
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    event = e as InstallEvent;
    useInstall.setState({ way: "prompt" });
  });
  addEventListener("appinstalled", () => { event = null; useInstall.setState({ way: "none" }); });
}

/** Opens the browser's question. It can be asked only once: whatever the answer, the button goes. */
export async function install(): Promise<void> {
  const asked = event;
  if (!asked) return;
  event = null;
  try { await asked.prompt(); await asked.userChoice; } catch { /* closed */ }
  useInstall.setState({ way: "none" });
}
watchInstall();
