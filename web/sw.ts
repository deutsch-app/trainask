// The service worker: the app opens from its saved copy, at once and without a connection.
// The build writes in the list of files and the version (scripts/vite-sw.ts); a new version is saved next to the old one
// and waits until the page says it may take over (src/app/pwa.ts), so nothing changes in the middle of a trip.
// Questions and live times (/api/…) are never saved, and other sites (map, fonts) are left alone.

const sw = self as unknown as ServiceWorkerGlobalScope;

const FILES = "__FILES__" as unknown as string[]; // every built file, "/" first
const VERSION: string = "__VERSION__";
const CACHE = `trainask-${VERSION}`;

const hashed = (file: string) => file.startsWith("/assets/"); // its content is in its name: the same name is the same file

/** From the version before if it's the same file, else from the server. */
async function save(cache: Cache, file: string): Promise<void> {
  const known = hashed(file) ? await caches.match(file, { ignoreVary: true }) : undefined;
  const answer = known ?? await fetch(file, hashed(file) ? {} : { cache: "no-cache" });
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  if (file === "/") { // while the host changes versions this may still be the old page: its scripts will be gone soon
    const script = (await answer.clone().text()).match(/<script[^>]*\ssrc="([^"]+)"/)?.[1];
    if (!script || !FILES.includes(script)) throw new Error("/: another version");
  }
  await cache.put(file, answer);
}
const saved = async (file: string | Request) => (await caches.open(CACHE)).match(file, { ignoreVary: true });

sw.addEventListener("install", (e) => {
  e.waitUntil((async () => { // one missing file: this version isn't used, the one before stays
    const cache = await caches.open(CACHE);
    await Promise.all(FILES.map((file) => save(cache, file)));
    await save(cache, "/config").catch(() => { /* saved the next time it is asked for */ });
  })());
});

sw.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((key) => key.startsWith("trainask-") && key !== CACHE);
    await Promise.all(old.map((key) => caches.delete(key)));
    await sw.clients.claim();
    for (const page of await sw.clients.matchAll({ type: "window" })) page.postMessage({ changed: true }); // only now the files of the version before are gone
    // very old versions kept a trip notification up all the time: take it away
    const notes = await sw.registration.getNotifications?.().catch(() => []);
    notes?.forEach((note) => note.close());
  })());
});

/** script: the page runs this file; if it is of this version nothing changes for it. now: the page is ready for a new version. */
sw.addEventListener("message", (e) => {
  const { script, now } = (e.data ?? {}) as { script?: string; now?: true };
  if (now || (script && FILES.includes(script))) e.waitUntil(sw.skipWaiting());
});

// A tap on a notification: back to the app
sw.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(sw.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => "focus" in c);
    return open ? open.focus() : sw.clients.openWindow((e.notification.data as { url?: string } | null)?.url || "/");
  }));
});

async function answer(request: Request, path: string): Promise<Response> {
  const page = request.mode === "navigate";
  const copy = path === "/config" ? undefined : await saved(page && path === "/" ? "/" : request);
  if (copy) return copy;
  try {
    const fresh = await fetch(request);
    if (path === "/config" && fresh.ok) await (await caches.open(CACHE)).put(path, fresh.clone()).catch(() => { /* full */ });
    return fresh;
  } catch (e) {
    const last = await saved(page ? "/" : path);
    if (last) return last;
    throw e;
  }
}
sw.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== sw.location.origin || url.pathname.startsWith("/api/")) return;
  e.respondWith(answer(e.request, url.pathname));
});

export {};
