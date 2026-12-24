# Main department: status

Every line of the four feature lists (1102) is named in a status file. These twelve were in none, so the main department checked them itself, in the code or in the running app.

| Line | State |
|---|---|
| P162 | done `server/timetable/search.ts:34` |
| P249 P250 | done `server/config.ts`, `server/body.ts`, `server/routes/ask.ts`; same numbers |
| P251 P252 | done `server/timetable/`, `server/understand/`; the same questions put to old and new gave the same answers |
| P260 P270 | done `web/src/features/aid/claim.ts`; same texts and numbers |
| S144 | done `web/src/core/transport.ts:13`; same colours |
| S165 | done, tried in the browser |
| S181 | done, tried in the browser |
| S183 S184 | done `web/src/core/i18n/index.ts`; DE and EN say which is on |

## Tried with real timetable data, old and new side by side (24 Dec 2026)
- 26 requests to both servers: the same answers.
- Search, results, trip, start, reload during a trip, end and undo, help, "On a different one?", my route (turned round twice), the bar for a running trip, the demo beside a running trip.
- Update during a trip: started in the old app, went on in the new one, with route, recent places and language.
- Offline start in Chrome.

## Fixed by the main department
- Older phones: `AbortSignal.any`, `toSorted` and `toSpliced` don't exist before iOS 16 or 17; calls would have ended as "No internet". Gone, and `npm run lint` finds them from now on.
- The tunnel demo said "You're there" earlier than the old app at 60x. The same rides played through both trackers every 1, 5, 15 and 30 s: no difference. It only came from the speed.
