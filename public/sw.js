// Service worker: makes TrainAsk installable as an app and lets the page open without a connection.
//
// Network first: when online you always get the newest version of the page (so updates need no extra step);
// the saved copy is only used when the network fails. Questions and live updates (/api/…) are never saved –
// timetables must always be fresh. Map tiles and other sites are left alone.

const CACHE = "trainask-v31";
const SHELL = [
  "/", "/css/app.css", "/css/station.css", "/css/live.css", "/css/home.css", "/manifest.webmanifest", "/icons/icon-192.png",
  "/js/about.js", "/js/alarm.js", "/js/alerts.js", "/js/api.js", "/js/board.js", "/js/chase.js", "/js/clock.js", "/js/demo.js", "/js/dialog.js", "/js/flip.js", "/js/home.js", "/js/i18n.js",
  "/js/icons.js", "/js/journey.js", "/js/live.js", "/js/location.js", "/js/main.js", "/js/map.js", "/js/notify.js",
  "/js/onboard.js", "/js/pace.js", "/js/pocket.js", "/js/pwa.js", "/js/rails.js", "/js/results.js", "/js/ride.js", "/js/run.js", "/js/search.js", "/js/sensors.js",
  "/js/share.js", "/js/sim.js", "/js/state.js", "/js/station.js", "/js/suggest.js", "/js/tracker.js", "/js/transport.js", "/js/util.js", "/js/vehicle.js",
  "/js/text-home.js", "/js/text-trip.js", "/js/text-live.js", "/js/route.js", "/js/start.js", "/js/ifmissed.js", "/js/split.js", "/js/help.js", "/js/rights.js",
  "/js/vehpos.js", "/js/ahead.js", "/js/views.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
  // older versions kept a trip notification up all the time: take it away
  self.registration.getNotifications?.().then((list) => list.forEach((n) => n.close())).catch(() => {});
});

// Tap on a notification: back to the app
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
