# Ride engine: status

Files: `web/src/features/ride/` (R/ below), `web/src/app/Demo.tsx`, one line in `web/src/main.tsx`, the test harness `web/src/test/rehearse.ts`.
"live", "aid", "device", "map", "home", "trip", "results", "server" = that department has the line; the engine only delivers the data.

| Line | State |
|---|---|
| R1 R9 R10 R13 R23 | trip, home, live; engine: done `R/engine.ts:115` start, `:122` resume, `:139` end (undo only if asked for) |
| R2 to R8, R11, R21 | done `R/engine.ts:81` |
| R12 R14 R15 R22 | done `R/engine.ts:122`, `:139` |
| R16 R260 | done `R/tick.ts:102` |
| R17 R18 R26 | done `R/saved.ts:16`, `:30`; changed because an expired trip is now deleted, so nobody takes it for a running one |
| R19 | done `R/track/memory.ts:78` |
| R20 | done `R/alerts.ts:41` |
| R24 R25 R27 R28 R199 | device; called in `R/engine.ts:81`, `R/tick.ts:113` |
| R29 R135 | done `R/look/splits.ts:14`, `R/boards/parts.ts:29` |
| R30 | done, `tidyTrip` of core |
| R31 to R58 (layout) | live |
| R59 to R62, R68, R69, R83 to R95, R102 | done `R/boards/before.ts:21` to `:86` |
| R63 R64 R103 R104 | done `R/panel.ts:36`, `:48`, `:60` |
| R65 to R67 | done `R/look/last.ts:16` |
| R70 R71 R81 | done, `core/pace.ts` |
| R72 to R80 | done `R/chase.ts:20` |
| R82 | done `R/moments.ts:38` |
| R96 to R99, R108 | done `R/track/tracker.ts:92`, `:108` |
| R100 R101 | done `R/look/you.ts:39` |
| R105 to R107 | done `R/boards/parts.ts:22`, `R/tick.ts:113`, `R/spoken.ts:32` |
| R109 to R113 | done `R/alerts.ts:41`; changed because a change that waited for the sound could ring again after the next one |
| R114 to R116 | done `R/boards/index.ts:58`, `R/moments.ts:14`, `R/look/checks.ts:51` |
| R117 to R131 | done `R/track/evidence.ts`, `R/track/riding.ts:15`, `R/track/tracker.ts:92` |
| R132 R136 R137 R139 to R148 | done `R/boards/index.ts:41`, `R/track/riding.ts:15`, `core/moving.ts` |
| R133 R134 R162 R163 R175 R182 | live (strip, messages, breathing ring) |
| R138 | done `R/panel.ts:70` |
| R149 to R154 | done `R/tick.ts:75`, `:85`, `R/track/riding.ts`; which vehicle: compared with the ride you're on when the answer comes |
| R155 to R161 | done `R/look/checks.ts:36`, `:84` |
| R164 to R174 | done `R/alerts.ts:22`, `:41`, `R/moments.ts:14`; changed because of the five alarm faults below |
| R176 to R181 | done `R/boards/index.ts:41`, `R/boards/parts.ts:37` |
| R183 to R196, R198 | done `R/alarm.ts:24` to `:66`; look of the switches (R195, R197, R200) live |
| R201 to R208 | device; sent from `R/moments.ts:14`, closed in `R/engine.ts:139` |
| R209 to R218 | done `R/track/riding.ts`, `R/track/evidence.ts`, `R/boards/index.ts:37` |
| R219 | map; R220 done `R/panel.ts:27` |
| R221 R222 R225 | done `R/track/tracker.ts:108` |
| R223 R224 R231 to R234 | done `R/boards/index.ts:52`, `:58`, `core/chance.ts` |
| R226 to R230 | done `R/look/overtake.ts:23`, `R/engine.ts:165` |
| R235 | aid, with `rideEngine.change` `R/engine.ts:132` |
| R236 to R248 | done `R/look/ways.ts:35`, `:47`, `R/engine.ts:158` |
| R249 to R252 | done `R/track/riding.ts:15` |
| R253 to R258 | done `R/boards/index.ts:26`, `R/look/you.ts:53`, `R/tick.ts:62`; changed because a reload on the last walk said "You're there" |
| R259 R261 R262 R263 R269 to R271 R273 | live and aid (sheet, pocket screen) |
| R264 to R268 R272 | done `R/panel.ts:78`, `:86`, `R/moments.ts:31`, `R/engine.ts:197` |
| R274 to R289, R293 to R301 | aid (vehicle list, help); R287 done `R/tick.ts:85` |
| R290 to R292 | results |
| R302 to R306, R310 to R314 | device |
| R307 to R309 R315 | done `R/track/gps.ts:18`, `R/look/you.ts:25` |
| R316 | core |
| R317 to R323 | done `R/sim.ts:12` to `:107`, `web/src/app/Demo.tsx` |
| R324 to R329 | engine part done `R/engine.ts:58`, `R/spoken.ts:32`, `:72`, `R/tick.ts:113`; the hidden line itself live |
| R330 to R342 | live, server (service worker) |
| R343 to R357 | kept |
| R358 to R360 | live, aid |
| R361 to R365 | done `R/look/checks.ts:70`, `:84`, `app/api.ts` |
| R366 | the text check of the foundation |
| R367 to R369 | done `R/getoff.test.ts` |
| R370 to R373 | done `R/track/tracker.test.ts`, `R/sim.test.ts` |
| R374 to R377 | done `R/engine.test.ts`, `R/look.test.ts`; R378 device |
| R379 | done `R/track/tracker.test.ts` |
| R380 | fixed `R/saved.ts:16`: a practice ride never touches the saved trip |
| R381 R382 | live; R383 aid; R384 foundation |
| R385 | fixed `R/look/checks.ts:26`, new text `live.never` in `core/i18n/texts/board.ts` |
| R386 | fixed `R/look/ways.ts:44` |
| R387 R388 | fixed `R/saved.ts:16`, `:30` (aboard: kept two hours after the planned end) |

## Faults of the old app that are fixed, too
- An alarm that had to wait for the sound could swallow the next "get off", or make a platform change ring again.
- After a reload the alarm rang before GPS was back: too early, then a second time. Now it waits up to 6 seconds for GPS, and up to 30 seconds before it uses the earlier times of a tunnel.
- A phone that slept past a stop rang "get off" for it on waking. Now it waits for GPS, 6 seconds at most.
- Two alarms waiting for the sound buzzed twice a second; now once each, and again for something new after you tapped.
- Staying in the same train to a later stop: no alarm there.
- A ride without a line, with GPS on: it became "missed" and never rang.

The old helper `nextStop` is gone: nothing used it.

## Needed from others
Nothing.

## Checked
136 tests in `R/`. One independent checker, two rounds. It replayed old and new tracker and alarms side by side: 700 rides without a difference in the first round; in the second, with alarms that couldn't be heard, 11 differences, 8 of them the fixes above.
Demo in headless Chrome with faked answers: normal (375), platform changed (1200), tunnel (375, German), missed and running (320, German): no error in the console, no sideways scrolling.

## Not checked
- What was fixed after the checker's second round has only my own tests: slow GPS after a reload, trips saved by the old app, buzzing again after an answer, a ride with only one known point.
- 3 of the 11 differences above were not traced.
- With `depPlanned` missing at first and filled in later, "get ready" can ring twice (the server fills it in).
- The live screen was not laid next to the old one here (live department).
- No real phone: sound during a call, how long GPS takes after a reload, vibration, wake lock.
