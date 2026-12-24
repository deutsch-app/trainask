# Architecture of the new TrainAsk (decided by the main department)

**React 19 + strict TypeScript + Vite** for the page, our own small Node server in TypeScript (Node 24 runs `.ts` directly, no server framework), **zustand** for shared state, **Vitest** as the only test runner. Why: `docs/rebuild/tech/`.

## Folders
```
shared/        contracts.ts (types of trips, places, every API request and answer), vehpos.ts, fixtures/ (recorded answers). No imports from web or server.
server/        index.ts http.ts config.ts messages.ts check.ts memory.ts
  routes/      one file per API route
  understand/  reading a question: ai, dates, places, spots, understand
  timetable/   routing, cancelled, status, summary, detect, station, switch, ahead, split
web/           index.html, public/ (icons, manifest), sw.ts
  src/main.tsx
  src/app/     App.tsx, Screens (history, back button), api.ts, stores (search, ride, settings), demo
  src/core/    pure logic without React and without the page: clock, time, geo, format, storage, transport, trip, chance, pace, i18n/
  src/ui/      shared components: Button, Dialog, Toast, Icon, LineBadge, PlatformSign, T (texts), Countdown ...; tokens.css, base.css
  src/features/<name>/   component + css + logic + test side by side, and index.ts with what others may use
tests/         server tests and whole-flow tests
```
Imports only go this way: `shared <- core <- app/stores, app/api, ui <- features <- app/App`. A feature uses another feature only through its `index.ts`. Never in a circle.

## Rules
1. **Port, don't reinvent.** Same behaviour, same words, same look, same numbers as the old app. Pure logic moves nearly unchanged, with types. Known old bugs (end of each list in `features/`) are fixed, not copied, each with a test.
2. **Drawing never changes data.** Components read stores and draw. Everything that ticks, measures, decides or rings (tracker, alerts, chase, alarm, sensors, live checks) is plain TypeScript in an engine that starts once and writes to a store. StrictMode is on.
3. **Trips are replaced, never edited.** A new status answer makes a new trip object. Compare trips with `sameTrip(a, b)`, never with `===`.
4. `useEffect` only to connect to something outside React (map, timer, listener), always with clean-up. Sound, motion permission and wake lock are asked for directly in the click handler.
5. Text comes from `t(key)`; keys are typed and both languages must have them. `<b>` in texts goes through `<T>`; `dangerouslySetInnerHTML` is forbidden.
6. CSS Modules per component, colours and sizes only from `ui/tokens.css`. No hard-coded colours in features.
7. Files under about 250 lines, one job each, names that say what it does, a comment only where the reason isn't obvious. No `any`, no `@ts-ignore`.
8. Every department brings tests: old tests of its area ported with the same cases, plus the items in the feature list that had none.
9. Names and shapes of saved data stay exactly as they are (a running trip must survive the update).
10. No new package without the main department.

## Done means
`npm run check` is green (types, lint, tests, build), and every numbered line of your part of `docs/rebuild/features/*.md` is ticked in `docs/rebuild/status/<department>.md` as `done file:line`, `changed because ...`, or `missing because ...`.
