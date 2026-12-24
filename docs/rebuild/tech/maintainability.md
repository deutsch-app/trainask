# Maintainability seat: which stack is easiest to live with for years?

**Recommendation: React 19 + TypeScript + Vite as a plain single-page app. Keep our own Node server, converted to TypeScript, with no server packages. No Next.js.**

## What the code shows
- The hard part isn't the framework: `tracker.js` (681 lines), `alerts.js`, `chase.js`, `ahead.js` and most of `src/` are pure logic with tests. They move over nearly unchanged, with types added.
- The hard-to-maintain part is the page: 42 lines in 20 files set `innerHTML`, `esc()` must be remembered each time, 10 files write to the shared `state` object, and `ride.js` holds about 20 loose variables plus "did it change?" strings (`lastBoard`, `lastPlan`) so it doesn't lose the focused button. Components remove this whole class of work.
- `sw.js` has a hand-kept list of every file and a hand-raised version number. A build step can fill in both.
- The app has 4 screens and 13 small JSON routes. It needs no server rendering, no data framework and no big router.

## Three strongest reasons
1. **Most help available.** npm downloads, 17–23 Dec 2026: React 301 M, Preact 64 M, Vue 29 M, Solid 14 M, Svelte 12 M. (Many are indirect installs, so read this as a rough order.) React means the most people to hire, the most answers, and in my judgement the most reliable AI-written code. The owner also named it.
2. **Mistakes show up before users see them.** TypeScript checks trips, legs and API answers on both sides from one `shared/` folder. With `en` typed as `Record<keyof typeof de, Text>`, a missing English text fails the check. JSX escapes text by itself.
3. **Few moving parts.** 6 packages reach the browser, 3 of them the map libraries we already load from a CDN. Node 24.12+ runs `.ts` files directly (stable), so the server needs no build step.

## Strongest argument against
React is the least natural fit for a screen that ticks every second. `useEffect` with GPS, timers, wake lock and sound is the classic source of double starts and stale values, and Svelte or Solid would need less code. React is also heavier than Svelte or Preact.
Answer: keep those parts **outside** React. The tracker, sensors, alarm and clock stay plain TypeScript services that write to a store; components only read and draw. Rule: `useEffect` only in `hooks/`. If the download size proves to be a problem, Preact is the way out with mostly the same code.

## Compared
| | For | Against |
|---|---|---|
| **React 19.3.1** | biggest pool of people, examples, AI knowledge | effects and re-renders need discipline; bigger |
| **Svelte 5.63.0** (runner-up) | least code, closest to HTML/CSS, scoped styles and transitions built in | smaller pool; Svelte 4 and 5 syntax get mixed up in examples and AI answers |
| Vue 3.5.48 | gentle, stable, good docs, official store and router | two styles (Options/Composition) in examples; no clear win over React here |
| Preact 11.3.0 | React's style, much smaller | React libraries go through a compatibility layer; signals are a second way to do things |
| SolidJS 2.0.6 | best fit for fine live updates | 2.0 is only weeks old with breaking changes; most examples are for 1.x |

**Server:** keep `node:http`. `http.js` is 114 lines, tested, and holds the visitor limit and proxy rules. Hono 5.0.5 or Fastify 5.12.10 would save perhaps 50 lines for a dependency. Next 16.5.3 would replace a working server to give us rendering we don't need, on 512 MB.

## Packages (versions checked on npm, 24 Dec 2026)
- **In the browser:** `react` 19.3.1, `react-dom` 19.3.1, `zustand` 5.1.1, `leaflet` 1.9.4, `maplibre-gl` 4.7.1 (what we use today; 6.23.1 is current, upgrade *after* the port), `@maplibre/maplibre-gl-leaflet` 0.1.4
- **Build and check:** `vite` 8.4.6, `@vitejs/plugin-react` 6.4.0, `typescript` 7.1.2, `@types/react` 19.3.4, `@types/react-dom` 19.3.0, `@types/leaflet` 1.9.23, `@types/node` (24.x, to match Node)
- **Tests:** `vitest` 5.1.2, `jsdom` 31.3.0, `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2
- **Own code instead of a package:** routing (`createSteps` in `views.js` already handles the back button), i18n (typed `t()`), service worker (keep ours; a small step in `vite.config.ts` writes the file list. Fallback: `vite-plugin-pwa` 2.0.0), styling (existing CSS split into CSS Modules, shared colours in one file).

## Folders
```
shared/      types.ts (Trip, Leg, Stop, API in/out)  transport.ts  time.ts
client/
  index.html  public/ (icons, manifest)  sw.ts
  src/main.tsx  App.tsx
  src/features/  search/ results/ trip/ live/ station/ vehicle/ map/ onboard/ home/ about/   (component + css + test together)
  src/live/      tracker.ts alerts.ts chase.ts sensors.ts alarm.ts clock.ts   (no React in here)
  src/store/     search.ts ride.ts settings.ts
  src/hooks/  src/ui/ (Dialog, Toast, Icon, LineBadge)  src/api.ts  src/i18n/ (de.ts en.ts index.ts)
server/
  index.ts  http.ts  config.ts  i18n.ts
  routes/   ask refresh key departures switch vehicle status detect station suggest spots split ahead
  understand/ (ai, dates, places, spots)   timetable/ (routing, cancelled, status, summary)
tests/       server and whole-flow tests, recorded answers
```
House rules: files under about 250 lines, `strict` on, no `any`, `erasableSyntaxOnly` on (Node only strips types: no enums; imports end in `.ts`; no `.tsx` or path aliases on the server).

## Deploy and order of work
- Render: build `npm ci && npm run build`, start `node server/index.ts`, `engines.node` `24.x`. Render sets `NODE_ENV=production` only at runtime, so build tools do get installed.
- Order: move the logic and its tests first, then the screens one by one, the live screen last.
- **Not tried yet:** no build was run with this set, and memory use and phone speed were not measured. Do a small trial (live board + map) before the departments start.

Sources: npm registry and download API; nodejs.org/api/typescript.html; render.com/docs/environment-variables; Solid 2.0 stable in Nov 2026: alternativeto.net (second-hand)
