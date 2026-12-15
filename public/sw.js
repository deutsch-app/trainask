// Service worker: makes TrainAsk installable as an app and lets the page open without a connection.
//
// Network first: when online you always get the newest version of the page (so updates need no extra step);
// the saved copy is only used when the network fails. Questions and live updates (/api/…) are never saved –
// timetables must always be fresh. Map tiles and other sites are left alone.

const CACHE = "trainask-v12";
const SHELL = [
  "/", "/css/app.css", "/manifest.webmanifest", "/icons/icon-192.png",
  "/js/main.js", "/js/i18n.js", "/js/util.js", "/js/state.js", "/js/api.js", "/js/sheet.js", "/js/map.js",
  "/js/location.js", "/js/search.js", "/js/understood.js", "/js/options.js", "/js/journey.js", "/js/guide.js",
  "/js/live.js", "/js/pace.js", "/js/transport.js", "/js/pwa.js", "/js/coach.js", "/js/tracker.js", "/js/switch.js", "/js/vehicle.js", "/js/vehpos.js", "/js/notify.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

// Tap the trip notification: back to the app
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => "focus" in c);
    return open ? open.focus() : clients.openWindow(e.notification.data?.url || "/");
  }));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match("/"))),
  );
});
