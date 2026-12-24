# Handbook: working in the new code

## Run
| | |
|---|---|
| `npm run dev` | page (5173) + server (3000) together; own ports: `PORT=3310 WEB_PORT=5310 npm run dev` (PowerShell: `$env:PORT=3310; $env:WEB_PORT=5310; npm run dev`) |
| `npm run check` | types, lint, tests, build and start size at the same time. Has to be green before you hand in |
| `npx vitest run web/src/features/trip` | only your tests; `npm run test:watch` while working |
| `npm run build`, `npm start` | the built page, served by our server |
| `npm run old`, `npm run test:old` | the old app and its tests, untouched (`public/ src/ tests/*.test.js server.js`) |

## Where things go
- `shared/contracts.ts` what page and server send each other, `shared/vehpos.ts`, `shared/fixtures/` made-up answers for tests. **Frozen**: tell the foundation department if something is wrong.
- `web/src/core/` pure logic: `clock time geo format transport trip walk moving pace chance storage where i18n/`. Look here before writing a helper.
- `web/src/app/` `api.ts`, `ticker.ts`, `steps.ts` (back button), `stores/` (`search ride settings me view`), and the frame `App.tsx`, `Screens.tsx`.
- `web/src/ui/` shared components, `tokens.css` (colours, sizes), `base.css` (elements, movements).
- `web/src/features/<name>/` your part: components, css, logic, tests; `index.ts` = what others may use.
- Import direction and "another feature only through its `index.ts`" are checked by `npm run lint` (`scripts/imports.ts`).

## How to …
**Add a text**: in `core/i18n/texts/<page|home|trip|board|ride|words>.ts`, in `de` and `en`; one missing = type error. In components:
```tsx
const t = useT();                       // ui/T.tsx; also needed if you only show countdown(), changesText() … from core
<h2>{t("home.recent")}</h2>  <T k="ride.changed" v={{ word, track, was }} />   // <T> for texts with <b>/<strong>
```
Plain `t()` from core/i18n is for engines and core only: components would not follow a language switch (lint says so).

**Call the server**: `api.station({ stopId, kind }, signal)` from `app/api.ts`. Throws `ApiError` with a text to show (`errorText(e)`, `e.offline`, `e.why`, `e.status`). `api.ask` gives `{ ok, data }` instead; `suggest spots ahead split` never throw. Every request has a time limit.

**Add a route**: types in `shared/contracts.ts` (`Api`), an answer in `shared/fixtures/answers.ts` + `fetch.ts`, one line in `app/api.ts`, the handler in `server/`.

**Add a component**: `Name.tsx` + `Name.module.css`. Colours and shades from `tokens.css` (`rgb(var(--white) / .12)`); colours only your part has go into `features/<name>/tokens.css`. Movements from base.css in a module: `animation: global(row) .28s var(--ease)`. The screen name: `:global([data-view=live]) .x`.

**Add a test** (Vitest, next to the file):
```ts
const server = fakeServer({ "/api/station": "offline" });   // shared/fixtures/fetch.ts: answer, problem, "offline", "garbage", "silence", or a function
vi.stubGlobal("fetch", server.fetch);  setClock({ at: NOW, rate: 0 });  // NOW = 12:00 in Germany, at(5) = five minutes later
```
Build trips with `trip([ride(…), walk(…)])` from `shared/fixtures/build.ts`. A test without a fake server can't reach anything.

**Save something**: only through `core/storage.ts` (typed, tolerant). Names and shapes of the old page stay.

**Something that changes by itself**: `<Ticking text={() => countdown(trip)} />`, `<TickingFlaps …/>`, `useTick(() => value)`. No own `setInterval` for display. Engines: `onTick(fn, { inBackground: true })`.

**A dialog**: `{open && <Dialog title={t("…")} onClose={…}>…</Dialog>}`; Escape, X, beside it and the phone's back button all call `onClose` once. Other layers: `const done = layer(close)` from `stores/view.ts`.
**A message**: `toast(text, "good" | "warn" | "bad", { label, run })` from `ui/toast.ts`. For screen readers only: `say(text)` from `ui/say.ts`.

## Trips
- Replaced, never edited: `search.replaceTrip(old, fresh)`, `rideStore.replaceTrip(old, fresh)`. Compare with `sameTrip(a, b)`; `isMine(trip)` = the one that is running.
- `changePace`, `paceFor`, `brokenRide`, `measured` take `moreTime` (`useSettings`), `goalName` the name you asked for: core knows no stores.
- Stores tidy trips themselves (`tidyTrip`): no missing walk times, no "END".

## Decisions of the main department
1. **Start size**: at most 125 KB script and 25 KB styles (gzip) before the first screen works; `npm run check` fails above. React and all texts are already about 88 KB, so home, search, results and station share about 30 KB. Trip, live, ride and map come as their own files: load `ride` and `live` from the start with `import()` only.
2. **Map libraries** (Leaflet, MapLibre 5.24.2; below 5.24.1 there is a critical security hole) come from npm and are loaded with `import()` inside `features/map`, only when a map can be seen. `maplibregl.supported()` is gone: test WebGL yourself. If loading fails, everything else still works.
3. **One clock** (`app/ticker.ts`), components get finished texts. Map, flip (`ui/flip.ts`) and rails move outside React.
4. **Offline**: our own `web/sw.ts`; the build writes `__FILES__` and `__VERSION__` (`scripts/vite-sw.ts`). It is not finished and not registered: saved copy first, never a new version during a ride, old `trainask-v*` caches deleted. Server/PWA department.

## Who gives what (interfaces between departments)
Functions marked "stub" do nothing yet. Keep the signatures; need another one? Add it to your `index.ts` and say so in your status file.
| Feature | Others may use | Reads / writes |
|---|---|---|
| search | `SearchBox`, `ask(text, { picks, replace })` stub, `useAsking` (busy, problem, retry, choose) | writes `stores/search` |
| home | `HomeScreen` (shows `SearchBox`; on phones also `StationBoard`) | storage `places recent route` |
| results | `ResultsScreen` | `stores/search`, `useAsking` |
| trip | `TripScreen`, `Timeline({ trip, current })`, `ShareTrip` | `stores/search` |
| station | `StationBoard({ at })`; on computers the frame shows it on the right of home and results | storage `station…` |
| vehicle | `openVehicle(ride)`, `closeVehicle()`, `VehicleDialog` (in the frame) | `/api/vehicle` |
| map | `MapPanel` (in the frame on trip and live), `showLeg(li)`, `showWholeRoute()` | reads `search ride me`; `setBigMap` in `stores/view` |
| device | `device.*` stub: location, motion, sound, voice, wake lock, notifications, sharing | writes `stores/me` |
| ride | `rideEngine.start resume end change send(command) check` stub, `useRideInfo` (chase, checked, later, way, chance) | the only writer of `stores/ride` |
| live | `LiveBoard` (id `board` in the frame), `LiveScreen`, `LiveThumb` | reads `stores/ride`, `useRideInfo`; sends commands |
| aid | `openAid("help" \| "claim" \| "other" \| "which")`, `AidDialogs` (in the frame) | `rideEngine` |

- Imports between features never go in a circle. Order, a feature uses only those before it: device, map, search, vehicle, ride, station, aid, trip, results, live, home.
- `VehicleDialog` and `AidDialogs` are in the start: keep them tiny and load their contents with `lazy()`.
- Sound, motion and location questions are called directly in the click handler (`device.unlockSound()`), never in an effect.
- The practice mode (`?demo`) belongs to the ride department: `app/Demo.tsx`, loaded from `main.tsx` with `import()`; `setClock` exists. The bar has the class `demo`.
- Results are kept for a reload by themselves (`keepResults`), restored by `startViews`.
- `Placeholder.tsx` goes away with the last stub.
