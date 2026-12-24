# Phone performance, battery, offline

**Recommendation: Svelte 5 is first on measurements, React 19 a safe second. The gap is too small to decide on.**
What a rider notices is the map library, the network and the service worker, and those fixes are the same in every framework. If the maintenance seats prefer React, performance has no veto.

## Measured (24 Dec 2026)
Benchmark: js-framework-benchmark, Chrome 152 run, medians, on a computer, not a phone. It used slightly older versions than "latest".

| | latest | tiny app, brotli | update 100 of 1,000 rows, script time | memory after 1,000 rows |
|---|---|---|---|---|
| plain JS | - | 2.5 KB | 0.5 ms | 1.9 MB |
| Solid (1.9.3 tested) | 2.0.6 | 4.5 KB | 0.8 ms | 2.7 MB |
| Preact hooks | 11.3.0 (10.29 tested) | 5.7 KB | 9.2 ms (signals 0.9) | 3.3 MB |
| **Svelte 5** | 5.63.0 | 9.7 KB | 1.1 ms | 2.9 MB |
| Vue 3.5 | 3.5.48 | 23.3 KB | 2.5 ms | 3.9 MB |
| **React 19** | 19.3.1 | 51.4 KB (69 KB gzip, bundlejs) | 4.0 ms | 4.4 MB |

- **One-second updates: no real difference.** We change perhaps 5-30 texts a second. Even at several times these numbers it is well under 2% of each second (estimate).
- **Size: a small, one-time difference.** React costs about 40-60 KB more: roughly 1 s on a 400 kbit/s connection, first visit only, nothing once precached. Svelte's lead shrinks as the app grows, because its components compile to more code each.
- Solid measures best, but 2.0 is a new major version. Preact's gain over React is about 45 KB; not worth the compatibility risk.
- iOS and service worker behaviour, and Vite tooling, are the same for all five.

## What the app costs today (gzip)
- Our JS: 147 KB as one file, 168 KB as the 50 separate files. CSS 21 KB.
- Map: Leaflet 42 + MapLibre 4.7.1 211 + bridge 3 = **257 KB, loaded at every start**, even when no map is seen. Nearly four times React.
- These are ordinary `<script>` tags from unpkg placed before `main.js`, so **a slow unpkg holds up the whole app**. They and the Google fonts are not in our service worker's cache: offline there is no map library.
- `sw.js` is network-first **without a timeout**: with one bar of signal the app waits for the network although a saved copy exists. After 15 idle minutes Render sleeps and needs about a minute.
- `ride.js` `tick()` runs each second: tracker, alerts, whole HTML strings, compared with the last ones; only changed parts are redrawn. `rails.js` and `vehicle.js` have their own one-second timers, `station.js` 5 s, `live.js` 30 s, `route.js` 15 s.
- Battery (judgement, not measured): screen kept on, high-accuracy GPS, WebGL map and endless animations cost far more than any framework.

## Needed in both
1. **One clock** module (keeps the `?demo` speed), stopped when hidden, with a catch-up look on return. `live.js` keeps its slower background check for people who switched notifications on. Tracker and alerts stay plain modules without a framework.
2. Components receive the finished text ("7 min"), not the time, so most seconds change nothing.
3. Animate only `transform` and `opacity`, in CSS or `element.animate()`. Never a framework state change per frame. Respect reduced motion; stop endless animations when off screen.
4. **Map:** one component owns an empty `<div>`; the framework never draws inside it. The old `map.js` functions stay as a plain module. Load it when a map becomes visible, move the marker directly, `remove()` on leaving.
5. Stay on **MapLibre 4.7.1** for the rebuild. Newer is bigger: 5.24.2 is 276 KB, 6.23.1 is 270 KB plus a 144 KB worker file. Keep Leaflet: it also draws the picture-tile map. Bug to fix: `map.js` asks `maplibregl.supported()`, which 4.7.1 does not have, so phones without WebGL never get that fallback; test for WebGL ourselves.
6. Split by screen, and fetch the live part as soon as a trip is opened, not at "Start trip".

**Svelte 5:** `$state.raw` for trips and server answers (replaced whole, no deep proxies); `$derived` for texts; `{#key}` or a small action for flipping digits; `import()` per screen.
**React 19:** the clock in an external store read with `useSyncExternalStore`, each component selecting its *text*, so only changed ones render. Never keep "now" in state at the top. Keep board, rail, list and map as separate components. `lazy()` per screen. The flip and the rail move through refs. React Compiler 1.0 helps, but native support in `@vitejs/plugin-react` 6 is marked experimental: do not depend on it.

## Budget (gzip; targets, to be checked in the build)
| When | What | Svelte | React |
|---|---|---|---|
| Start | framework, home, search, one language | **70 KB** | **120 KB** |
| Trip opened | results, journey | +25 | +25 |
| Then, ahead of time | live ride | +60 | +60 |
| On demand | station / demo | +12 / +4 | +12 / +4 |
| Map visible | Leaflet, MapLibre, map code | +262 | +262 |

CSS at most 25 KB. Fonts from our own server, only the weights used. The build fails above the start budget. Today's groups: home 33, texts in both languages 12, trip 24, live 63, station 10, map code 5.
On a mid-range Android, check: a tick under 8 ms script, no long task over 50 ms while riding, 30 minutes of ride without growing memory.

## Service worker
Vite 8.4.6 with `vite-plugin-pwa` 2.0.0 (accepts Vite 8, Workbox 7.4.1), mode **`injectManifest`**: we keep our own short `sw.js` (notification tap, clean-up) and the build fills in the file list that is kept by hand today.
- **Saved copy first** for the page, JS, CSS and fonts: opens at once offline, on weak signal and while Render sleeps. Precache every screen, including live.
- Map library: saved after the start, in the background, so a first visit is not slowed. Map tiles: left alone, as now.
- `/api/*`: never saved. The page shows the last known trip with its "last checked" time, as now.
- **Updates:** no `skipWaiting()` on install. The new version waits, and is switched on at home when no ride is running. Otherwise a ride could ask for a file that no longer exists. Cost: people can be one start behind; today they get the newest version when online.
- Server: files with a hash in the name get `immutable` for a year; `index.html` and `sw.js` get `no-cache`. Replace the old worker at the same address `/sw.js` and delete its `trainask-v*` caches.

## iPhone
- Wake lock works in Home Screen apps only from iOS 18.4: keep the current fallback, ask again whenever the app becomes visible.
- Safari can delete saved data after 7 days of use without a visit; Home Screen apps count their own use. Call `navigator.storage.persist()`; treat saved trips as losable.
- Timers and GPS stop in the background: work from timestamps, never count ticks.

## Not checked
iPhone background behaviour is from general knowledge, not looked up. No test on a real phone, no battery measurement, no trial build. Svelte and Solid sizes come only from the benchmark. Render lists Brotli compression, but I did not check our live site.

Sources: krausest.github.io/js-framework-benchmark/2026/chrome152.html · deno.bundlejs.com · registry.npmjs.org · unpkg.com · react.dev · webkit.org/blog/10218 and /14403 · bugs.webkit.org 254545 · render.com/docs/free · vite-pwa-org.netlify.app
