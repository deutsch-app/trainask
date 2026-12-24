# Server and delivery: status

`server/` is complete and imports nothing from `src/`. Start: `node server/index.ts`. The old tests are ported to `tests/server/` with the same cases.
Old and new server get the same questions and the same faked world in `tests/server/compare.test.ts`: same status and JSON, except the bugs below.

| Line | State |
|---|---|
| V1 | changed because it is Node 24 and TypeScript: `server/index.ts`, tests with Vitest |
| V2, V3 | done `server/index.ts:9`, `server/config.ts:12,87` |
| V4, V5, V7, V12, V17 to V19 | done `server/http.ts` |
| V6 | changed because HEAD is answered now (V236); the 405 has a short text |
| V8 to V10 | done `server/files.ts` (from `dist/`; no hidden files) |
| V11 | changed because there are headers now: `server/send.ts` (CSP, nosniff, referrer, permissions, HSTS on Render), `files.ts` (ETag, hashed files for a year, brotli/gzip) |
| V13, V14 | done `server/body.ts`; both languages (V235) |
| V15, V16, V26 to V30 | done `server/messages.ts:34`, `server/check.ts` |
| V20 to V25 | done `server/limits.ts`, `server/config.ts:69`, `server/routes/status.ts:10` |
| V31 to V38 | done `server/timetable/planner.ts`, `server/memory.ts`; trips, plans and boards are now shared between people (below) |
| V39 | changed because the AI's words are kept, not a moment: `server/understand/understand.ts:44` |
| V40 | changed because people watching the same vehicle share an answer up to 10 s old: `server/routes/vehicle.ts:13` |
| V41 | done, as before |
| V42 to V60 | done `server/routes/ask.ts` |
| V61 to V71 | done `server/timetable/search.ts`, `extras.ts`, `routes/ask.ts` |
| V72 to V83 | done `server/timetable/routing.ts`, `shape.ts` |
| V84 to V86 | done `server/timetable/status.ts:64` |
| V87 to V93 | done `server/timetable/cancelled.ts` |
| V94 to V99 | done `server/timetable/summary.ts` |
| V100 to V119 | done `server/understand/understand.ts`, `peel.ts`, `quick.ts` |
| V120 to V130 | done `server/understand/dates.ts`, `when.ts` |
| V131 to V139, V144 | done `server/understand/ai.ts`, `server/routes/key.ts` |
| V140 to V143 | done `server/understand/repair.ts`, `match.ts:152` |
| V145 to V155 | done `server/understand/places.ts`, `match.ts` |
| V156 to V162 | done `server/routes/spots.ts`, `server/understand/spots.ts`, `spotsAround.ts`, `names.ts` |
| V163 to V166 | done `server/routes/suggest.ts`, `server/understand/suggest.ts` |
| V167 to V170 | done `server/routes/refresh.ts` |
| V171 to V184 | done `server/routes/station.ts`, `server/timetable/station.ts`, `server/understand/stationName.ts` |
| V185, V186 | done `server/routes/vehicle.ts`, `shared/vehpos.ts` |
| V187 to V189 | done `server/routes/status.ts`, `server/timetable/status.ts` |
| V190 to V195 | done `server/routes/detect.ts`, `server/timetable/detect.ts` |
| V196 to V201 | done `server/routes/departures.ts`, `switch.ts`, `server/timetable/switch.ts` |
| V202 to V208 | done `server/routes/ahead.ts`, `server/timetable/ahead.ts` |
| V209 to V211 | done `server/routes/split.ts`, `server/timetable/split.ts` |
| V212 to V215 | done `server/config.ts` |
| V217 | changed because there is a build now: `render.yaml` |
| V218, V220 | changed because only counts, status numbers and kinds of errors are logged: `server/log.ts` |
| V219, V221 | done `server/log.ts`, `server/understand/ai.ts`, `server/http.ts`; tested |
| V222 to V231 | done as before, on purpose |
| V216, V232 to V237 | fixed, a test each in `tests/server/fixed.test.ts` |
| S186, P16 | done `web/src/app/pwa.ts`, called in `web/src/main.tsx` |
| S187 to S189, P15 | done by the home department `web/src/features/home/install.ts` |
| S190 | done `web/public/manifest.webmanifest` |
| S191 | changed because the saved copy comes first and opens at once; `/config` still asks the network first: `web/sw.ts` |
| S192, S195, S196 | done `web/sw.ts` |
| S193 | changed because a new version waits: never during a trip, never while something is typed (`web/src/app/pwa.ts`) |
| S194 | fixed: the build writes the list (`scripts/vite-sw.ts`); with one file missing the version before stays |

## More bugs fixed
- Claude Haiku 5.5 thinks first unless told not to, which could use up the answer: switched off, and only its text is read.
- "Only 9 minutes on foot" was lost for "arrive by".
- Odd AI answers: "9" or "9 pm" as a time was silently dropped, "false" counted as yes, trips that aren't a list broke the search.
- One empty entry in a list from the timetable cost the whole answer. Now it is left out; a trip with a missing piece isn't offered.
- Two people waiting for the same failed request could have shared one error object with what one of them had asked.

## Checked by someone else
Two rounds by a checker who built nothing. Found and fixed: a new version threw away typed text; a visit during a deploy could save a mixed version and end in a blank page; a second open tab kept running without its files; odd AI times and lists; small robustness things. Their last six findings were fixed after round 2 and checked with tests and in Chrome (two tabs, old worker to new one, offline), not by them again.
Left as before: if looking up nearby stops fails for a moment, the second-best stop is kept for 10 minutes.

## Requests to Transitous
Measured with a faked timetable, one hour of riding (`SHOW=1 npx vitest run tests/server/riders --reporter=verbose`). Rhythm assumed: status every 30 s, two refreshes, the vehicle for 5 min, "which train" for 1 min, the station for 5 min.

| People on the same connection | before | after |
|---|---|---|
| 1 | 290 | 279 |
| 5 | 480 | 381 |
| 20 | 844 | 424 |

The numbers are for all of them together. So sharing helps with many people; one rider alone still needs about 280 an hour, and about 720 a day are reached after 2 to 3 hours of riding by different people. Write to Transitous before the app is made known. What would really help one rider: look less often at rides that are still far off (not done, it would change the freshness). The server logs the number of requests once an hour.

## Needed from others
- Main: `compare.test.ts` and `riders.test.ts` go away together with `src/`; README still names `node server.js`.
- Main: a file from outside a new host (map, font) also needs a line in `server/send.ts`, else the browser blocks it.

## Not checked
- The real timetable, a real AI, a real Render deploy, Firefox, Safari, real phones.
- Read against the old code, not run line by line: V145 to V166 beyond the comparisons, very slow answers.
- The notifications in the service worker (S195, S196) are only read.
