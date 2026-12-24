# Results: status

Files: `web/src/features/results/` (R/ below), `web/src/ui/carry.ts` (new, also used by trip). Tests: `list.test.ts`, `fresh.test.ts`, `ResultsScreen.test.tsx`, `web/src/app/Screens.test.tsx`.

| Line | State |
|---|---|
| P163 | done `R/Head.tsx:24` |
| P164 | done `R/Head.tsx:28` (`editQuestion` of search) |
| P165 P153 | done `R/Head.tsx:36` (`repeat` of search) |
| P166 P167 | done `R/Head.tsx:43` |
| P168 | done `R/Connections.tsx:48` |
| P169 | done `R/Connections.tsx:57`, `R/results.module.css` (.dayrow) |
| P170 | done `R/Connections.tsx:58` |
| P171 | done `R/axis.ts:14`; changed because a list left open for long ran away from "now": the axis is redrawn every 5 minutes |
| P172 | done `R/axis.ts:23` |
| P173 | done `R/Connections.tsx:78`; follows the shared clock instead of its own 10 s timer |
| P174 | done `R/axis.ts:36`, `R/Rows.tsx` (data-rib) |
| P175 P176 P177 P179 P186 P201 P255 P256 P261 | done `R/Rows.tsx:56` |
| P178 | done `core/transport.ts`, `ui/signs.tsx` (foundation) |
| P180 P257 | done `R/Rows.tsx` (Go), `core/trip.ts` |
| P181 | done `R/list.ts:53` |
| P182 | done `R/list.ts:51`, `R/Connections.tsx` |
| P183 P184 | done `R/list.ts:37` |
| P185 | done `core/trip.ts` (longWait), `R/Rows.tsx:56` |
| P187 | done `R/list.ts:13`; changed because one that is cancelled while you look now goes to the end as well |
| P188 | done `R/list.ts:18` |
| P189 P273 (old bug) | done `R/list.ts:58`: the row goes away by itself, tested |
| P190 | done `R/Connections.tsx:65` (`boardVehicle` of aid), tried in Chrome up to the live screen |
| P191 R290 R291 P268 | done `R/putTrips.ts` (the one you opened stays open), `R/fresh.ts:63` |
| P43 P44 P265 | the frame (foundation) had a bug, fixed by the main department; tested in `app/Screens.test.tsx` (place in the list, focus) and seen in Chrome |
| P192 | done `R/Connections.tsx:42`, `R/Rows.tsx` (Item) |
| P193 P194 | done `R/later.ts:23`; changed because cancelled departures of the later hour are added too |
| P195 R292 P267 | done `R/fresh.ts:52`; changed because only the trip you are on is left out, not its whole list; back after more than 45 s it looks at once |
| P196 | done `R/tellStation.ts:7` (event `result-focus`, heard by station) |
| P197 | done by React: the list always shows the store |
| P198 P199 P200 | done `R/Star.tsx:14`, `ui/myRoute.ts` (home) |
| P47 | done `ui/carry.ts:12` (used here and in trip) |
| P243 P244 P245 P246 P247 | done `R/results.module.css:67` for this screen |
| R293 | done `R/results.module.css` (.hererow) |
| Order of the connections (`tests/order.test.js`) | with the server department: it tests `src/handlers.js` |

P191 after a reload: changed because the same list asks `/api/ahead` once more; so the "may still be there" row comes back.
P193 the button is `aria-disabled` while loading, so it keeps the keyboard focus.

## Needed from others
- `app/stores/search.ts` `setTrips` (foundation): it finds the shown connection by its vehicles, so with the same vehicle from two stops it takes the first. Here solved with `R/putTrips.ts`; others who call `setTrips` still have it.

## Not checked
- A real phone, a real screen reader, a mouse hovering over a row with the station next to it, the demo (`?demo`), and the 5-minute redraw of the axis.
- Leaving out the trip you are on (P267): only by test, not in the browser.
- "Saved instead of A -> B" and the notes for last/back: only by test or by reading.
