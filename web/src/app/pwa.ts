// The saved copy of the app (web/sw.ts), and when a new version may take over: never during a trip, never while you type.

import { storage } from "../core/storage.ts";

const MINUTE = 60_000;
/** Nothing would be lost by loading the page again: no trip is running and nothing is typed. Results come back by themselves. */
const calm = () => !storage.get("liveTrip") && ![...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=checkbox],[type=radio]),textarea")].some((x) => x.value.trim());

/** The file this page was started with: it stands for its version. */
const ownScript = () => { const src = document.querySelector<HTMLScriptElement>("script[type=module][src]")?.src; return src ? new URL(src).pathname : null; };

/** After the page has loaded. A browser that can't do it, or doesn't want to: the app works all the same. */
export function keepOffline(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const start = () => void register().catch(() => { /* works without it */ });
  if (document.readyState === "complete") start(); else addEventListener("load", start, { once: true });
  // a part of this version is gone from the server: get the new one. Not again and again
  addEventListener("vite:preloadError", () => {
    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (calm() && navigator.onLine && (entry?.type !== "reload" || performance.now() > MINUTE)) location.reload();
  });
}

async function register(): Promise<void> {
  const reg = await navigator.serviceWorker.register("/sw.js");
  let asked = false, checked = Date.now(), away: ReturnType<typeof setTimeout> | undefined;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (asked) location.reload(); });
  // another tab changed the version: the files of this page are no longer saved
  let old = false;
  const renew = () => { if (old && document.hidden && calm()) location.reload(); };
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent<{ changed?: true } | null>) => {
    const script = ownScript();
    if (e.data?.changed && script) void caches.match(script).then((copy) => { old = !copy; renew(); });
  });

  /** The new version, if it is ready and this is a good moment. */
  const change = () => {
    if (!reg.waiting || !calm()) return;
    asked = true;
    reg.waiting.postMessage({ now: true });
  };
  /** This page may be the new version already (it came from the network): then the worker takes over unnoticed. */
  const same = () => {
    const script = ownScript();
    if (script) reg.waiting?.postMessage({ script });
  };
  const watch = (worker: ServiceWorker | null) => worker?.addEventListener("statechange", () => { if (worker.state === "installed" && reg.waiting) same(); });
  watch(reg.installing);
  reg.addEventListener("updatefound", () => watch(reg.installing));
  same();
  if (navigator.serviceWorker.controller) setTimeout(change, 300); // saved during the last visit: change right at the start

  document.addEventListener("visibilitychange", () => {
    clearTimeout(away);
    if (document.hidden) away = setTimeout(() => { if (document.hidden) { renew(); change(); } }, MINUTE); // you're elsewhere
    else if (Date.now() - checked > 60 * MINUTE) { checked = Date.now(); reg.update().catch(() => { /* offline */ }); } // an app left open for days
  });
}
