// The service worker. The build replaces the two marks below (scripts/vite-sw.ts).
// NOT FINISHED and not registered yet: the server / PWA department writes the rest (docs/rebuild/HANDBOOK.md, "Offline").

const sw = self as unknown as ServiceWorkerGlobalScope;

const FILES = "__FILES__" as unknown as string[]; // every built file, "/" first
const VERSION: string = "__VERSION__";
const CACHE = `trainask-${VERSION}`;

sw.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

export {};
