# Migration: risk and architecture

Basis: imports of all `public/js` and `src` modules read by script; the core modules (state, transport, live, ride, tracker, alerts, results, ahead, views, main, board, routing, handlers, http) read in code. Old tests run: 278 pass, 24 s.

## Recommendation
- **React + TypeScript (strict) + Vite** for the page, new code in `web/`, shared types in `shared/`. The old `public/` stays untouched and runnable until the switch.
- **Port logic, rewrite only drawing.** Well over a third of the page's lines are pure logic or texts (2,900 of 7,700 in 18 modules, plus parts of the mixed ones). They move file by file, same function names, types added, no "improvements".
- **Why React is the safest here:** it leaves plain objects alone. The app relies on object identity (`trip === liveTrip()`, `busy.has(trip)`, `state.lastQuery !== query`, `kept.trip === trip`). Svelte 5 `$state` and Vue `reactive` wrap objects in proxies, so such checks can silently turn false (`$state.raw` / `shallowRef` avoid it, but one slip is a bug no type check finds). React also escapes text by itself (replaces hand-written `esc()`), and refs let map, rails and flip stay imperative. Preact would do the same with less weight; choose it only if the size is measured as a problem. Today's JS is 147 KB gzipped unminified, before the map libraries.
- **Server: not converted in this rebuild.** `src` has no import cycles, is the best tested part (about half of the tests) and has no framework problem. Turn on `checkJs` and type what each handler returns against `shared/contracts.ts`. Renaming to `.ts` is a separate, mechanical step after the switch.

## What is really tangled
Only 3 import cycles exist (not "many"), none on the server:

| Cycle | Cause | Cut |
|---|---|---|
| `ifmissed` ↔ `journey` | needs `spareMinutes` | move it to `core/trip` |
| `ahead` ↔ `live` | `retime` one way, `chanceRide/chanceChecked` the other | `retime` to `core/trip`, chance functions to `core/chance` |
| `onboard` ↔ `ride` | panel starts a ride, ride opens the panel | the ride engine only offers commands and reports "unknown vehicle"; the panel listens |

The bigger tangle is hidden:
- **Shared `state`** is written by 11 modules. `api`, `pace`, `views` read it, so "low" modules depend on the app.
- **Screens export logic**: `firstRide`, `isCancelled`, `leaving`, `countdown` live in `results.js`; `cancelText`, `goalName` in `journey.js`. They go to `core/trip`.
- **Drawing changes data**: `boardFor()` runs `chase.update()`, sets `state.spot` and `gaveUp`; `spoken()` sets `toldSplit`; `renderTrip()` runs `tidyTrip()`, which edits the trip. React may render twice, so all of this must happen in the engine's tick, never in a component.
- **Changes in place**: `chanceChecked`, `tidyTrip`, `split.fill`, `state.picks[...]`, `trips[i] = fresh`. React does not notice them.

**Store rule:** keep one plain mutable `state` object with today's field names, plus `changed()` (a version number read through `useSyncExternalStore`). Old tests set `state` directly, so they keep working. No `React.memo` and no React Compiler on anything that takes a trip. Going immutable is a later clean-up.

## Contracts to type first (`shared/contracts.ts`, then frozen)
Source of truth is what the server really sends (`toLeg`, `toTrip` in `src/routing.js`), not what the page seems to use.
1. `Place {name, kind, place}` (`place` = "lat,lon" or stop id), `Pos = [lat, lon]`, `Fix`, `Stop`, `Step`, `Alert`.
2. `Leg` = `Ride | Walk`, told apart by `mode === "WALK"`. Optional: `noDticket`; added by the page: `split`, `last`, `measured`, `risk`.
3. `Trip {start, end, minutes, transfers, legs, cancelled, checked?, vsTarget?, chance?}`, `Chance`, `Query` (with `head?`), `Understood`.
4. Request and answer of all 13 `/api/*` routes and `/config`. `/api/ask` is a union: trips · `choose` · error with `needStart | needTo | justWalk | noAI | keyRefused`. Note 400 (your question) against 502 (our trouble) and 429.
5. `Departure`: four similar shapes today (departures, `here`, cancelled, station train). Type them separately, do not merge.
6. `Where` (tracker output: 7 states, `ask`, `doubt`, `lag`, `clear`, `stage`, `moved`…), `Sample`, `AlertEvent`, `RunView`.
7. `BoardView`: one union member per board (heading, waiting, ready, alight, missed, broken, run, arrived…), replacing `[color, html, run]`; `LiveView = {where, trip, bad, board, spoken, …}`; `RideCommand` = the `data-do` names in `act()`.
8. Saved data, names and shapes unchanged. localStorage: `lang`, `liveTrip`, `places`, `recent`, `route`, `station`, `stationKind`, `stationLast`, `stations`, `dticket`, `moretime`, `aikey`, `al.*`. sessionStorage: `results`.

With recorded answers for each route in `shared/fixtures/`, screens can be built without server or Transitous.

## Module map
**Pure: port nearly unchanged.** New place, then the tests that guard it:

| Old | New | Tests |
|---|---|---|
| `tracker` | `features/ride/tracker.ts` | tracker (49), getoff |
| `alerts`, `chase` | `features/ride/` | alerts, chase, getoff |
| `sim` | `features/ride/sim.ts` | tracker (`buildJourney`) |
| `vehpos` | `shared/vehpos.js` + types (server uses it too) | vehicle |
| `clock` | `core/clock.ts` | sensors, trip |
| `pace` (`PACES` labels, icons apart) | `core/pace.ts` | alerts |
| `i18n` texts, `text-*` (540 keys, de = en) | `core/i18n/`, tables copied as they are | trip, help |

**Mixed: split logic from page:**

| Old | Logic to | Screen to |
|---|---|---|
| `util`, `transport` | `core/time, geo, format, storage, transport` | `ui/` (LineBadge, PlatformSign) |
| `results` | `core/trip.ts`, `features/results/logic.ts` | `features/results/` |
| `journey`, `ifmissed`, `split` | `core/trip.ts`, `features/trip/logic.ts` | `features/trip/` |
| `live`, `ahead` | `core/trip.ts`, `core/chance.ts`, `features/ride/live.ts`; list part to `features/results/chances.ts` | none |
| `ride` (431 lines) | `features/ride/engine.ts` (tick, save, commands, wake lock) | `features/live/` |
| `board`, `run` | `features/ride/board.ts` returns `BoardView`, `spoken` | `features/live/Board, Run` |
| `suggest`, `search`, `start` | `features/search/logic.ts` (`partOf`, `putStop`, `validPicks`, `withPlaces`, `matching`) | `features/search/` |
| `route`, `home`, `about`, `pwa` | `features/home/route-logic.ts` (`direction`, `matches`, `upcoming`) | `features/home/` |
| `station`, `rails`, `vehicle` | `features/station/logic.ts` (`phase`, `times`, `along`) | `features/station/`, `features/vehicle/` |
| `alarm`, `notify`, `pocket`, `sensors`, `location` | device code without React, one module each | small switches and panels |
| `help`, `rights`, `onboard`, `share` | their pure functions, tested today | `features/aid/` |
| `views` | `createSteps` unchanged | `app/Screens.tsx` |
| `map` | `features/map/map.ts`, imperative behind one ref | `MapPane.tsx` |
| `main` | `ask/keep/restore` to `features/search/ask.ts` | `app/App.tsx` |
| `api`, `state`, `dialog`, `flip`, `icons`, `demo` | `app/api.ts, store.ts, demo.ts` | `ui/` |

Import rule, checked by lint: `shared` ← `core` ← `app/store, api` ← `features/*` ← `app/App`. A feature imports another one only through its `index.ts`.

## Departments and file ownership
Paths are below `web/src/` unless given in full. Only department 1 edits `package.json`, `shared/`, configs and `App.tsx`; others ask for changes. CSS: each department takes over the rules of its own screens as they are.

| # | Department | Owns | Start |
|---|---|---|---|
| 1 | Foundation | `shared/`, `core/`, `app/`, `ui/`, root configs, `web/index.html` | **first, alone** |
| 2 | Search | `features/search/` | wave 1 |
| 3 | Home, my route, about | `features/home/` | wave 1 |
| 4 | Results list | `features/results/` | wave 1 |
| 5 | Trip screen, sharing | `features/trip/` | wave 1 |
| 6 | Station, vehicle popup | `features/station/`, `features/vehicle/` | wave 1 |
| 7 | Map, location, sensors | `features/map/`, `features/device/` | wave 1 |
| 8 | Ride engine (no screen) | `features/ride/` | wave 1 |
| 9 | Live screen, alarm, pocket, onboard, help, money back | `features/live/`, `features/aid/`, `features/alarm/` | wave 1 on fixtures; joins 8 in wave 2 |
| 10 | Server, PWA, build, end-to-end tests | `src/`, `server.js`, `render.yaml`, `web/public/`, `e2e/`, `tests/port-map.mjs` | wave 1 |

Wave 0: contracts, `core`, store, fixtures, empty screens that build, all packages installed. Wave 2: engine with live screen, then App. Wave 3: side-by-side check of old and new, then the switch.

## How the old tests guard the port
- Tried: `tests/alerts.test.js`, **unchanged**, passes against a `.ts` copy of `alerts.js`, using a small Node resolve hook that sends the old import path to the new file (Node 24, `registerHooks`, no build). So `tests/port-map.mjs` gets one line per ported module, and `npm test` runs the old tests on old and new code. It needs `.ts` without JSX, enums or decorators; pin Node 24 in `engines`.
- The hook does not fit tests that read page HTML: `ride.test.js` (11), some of `help.test.js`. Rewrite them with the same cases: engine tests check `LiveView`, component tests (Vitest) render `BoardView`. The old versions stay green on the old code until the switch.
- **No test file imports these directly:** main, search, station, rails, map, onboard, start, home, dialog, vehicle, flip, run, pocket, pwa, share, about, demo, split. They need a written feature list before porting, and end-to-end tests with faked answers.

## Risks, and the check for each
| # | Risk | Check |
|---|---|---|
| 1 | Logic inside drawing runs twice (chase, `state.spot`): wrong "hardly possible", wrong "right place" | StrictMode on; test: drawing the same `LiveView` twice changes nothing in `state` |
| 2 | Alarm rings twice, too early or never | old getoff, alerts and ride cases on the new engine; one engine outside React, started once |
| 3 | Timers and listeners doubled by effects (30 s check, GPS, wake lock, 15 s vehicle) | test: open and close each screen 5 times, count requests and timers; Transitous load no higher than today |
| 4 | A late answer overwrites a newer search | keep every `mine !== asking` / `state.alt !== job` guard; test with answers in reversed order |
| 5 | Identity or in-place changes lost: list or board stays old | store rule above; test: status answer with a new delay shows in list, trip and board |
| 6 | Back button (history, dialogs, big map, reload) | `createSteps` and its 10 tests unchanged; no router library; end-to-end: back from each layer |
| 7 | Sound, iPhone motion permission, wake lock need the tap itself | call `unlock()` and `startSensors()` directly in the click handler, not in an effect; try on a real iPhone |
| 8 | Running trip or saved places lost at the update | storage names as above; test: load data written by the old app |
| 9 | Old service worker keeps the old page | keep `/sw.js` and network first, new cache name, list from the build; test: old version, then new, online and offline |
| 10 | Station or board flickers, loses focus or opened details | stable keys (`tripId` + planned time, lane); `rails` and `flip` move elements by ref; compare by eye |
| 11 | 13 texts contain `<b>`/`<strong>`: shown as tags, or unsafe | one `<T>` component that allows only these two; lint forbids `dangerouslySetInnerHTML` elsewhere; old "names can't put anything into the page" test |
| 12 | German/English gap, no redraw after switching | typed keys; test: both languages have the same keys (540 today); end-to-end switch on each screen |
| 13 | `/?demo`, computer layout, landscape, reduced motion, screen reader texts forgotten | they are lines in the feature list, each ticked by someone who did not build it |
| 14 | Teams overwrite each other in one working tree | ownership table; frozen contracts; main department checks changed paths per department before each commit |
| 15 | Render: build tools missing or memory too small | `npm ci --include=dev && npm run build`; try the build on a separate Render service before the switch |
| 16 | No way back | the server picks old or new page by one setting; old `public/` is deleted only after a week without trouble |

Not checked: bundle size of the new page, behaviour on real phones, the build on Render.
