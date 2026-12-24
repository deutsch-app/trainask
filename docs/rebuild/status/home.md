# Home: status

Files: `web/src/features/home/` and four small shared ones in `web/src/ui/` that search and results use too: `Panels.tsx` + `panels.ts` (address, AI key), `myPlaces.ts`, `myRoute.ts`.

| Line | State |
|---|---|
| P3 S164 | done `HomeScreen.tsx:40` language switch, `HomeScreen.module.css` |
| P15 S187 S188 S189 | done `install.ts`, `InstallButton.tsx`; the event is caught from the start, whatever screen is open |
| P107 P114 P115 P116 | done `Shortcuts.tsx` |
| P108 | done `ui/myPlaces.ts` |
| P109 P111 | done `ui/Panels.tsx:34` (`openPlace(place, then)`, called by search) |
| P110 P112 P113 | with search (`ask()` writes `recent`; home reads it) |
| P117 | done `Shortcuts.module.css`; changed because "On board" had no name for screen readers on phones |
| P118 | done `ui/myRoute.ts`; the star above the results is with results |
| P119 P123 | done `route.ts` |
| P120 P129 P131 P132 | done `RouteCard.tsx`, `KeepFocus.tsx` |
| P121 P122 | done `openRoute.ts` |
| P124 P125 P126 P128 P130 P133 P266 | done `routeLoader.ts` |
| P127 | changed because all countdowns now hang on the shared clock (every second instead of every 15 s); asking again works as before |
| P134 P135 | done `About.tsx` |
| P136 | done `core/storage.ts`, `ui/Panels.tsx` |
| P137 to P141 | done `ui/Panels.tsx:55` (`openKey(then)`, also called by search) |
| P142 | done `app/api.ts` (foundation) |
| P243 to P248 | done for these parts; changed because below 360 px the header is tighter, so "App installieren" and DE/EN fit on one line |
| P271 (old bug) | fixed `routeLoader.ts` (the card loads as soon as anything its answer depends on changes), tested |

Tests: `route.test.ts`, `RouteCard.test.tsx`, `HomeScreen.test.tsx` (the old "my route" cases, and the lines above that had none).

## Found by the checker, fixed (each with a test that failed before)
- P130: turned round twice, or "More time" on and off, before the answer was there: the unwanted answer replaced good rows and caused a third request. `routeLoader.ts` now drops an answer nobody wants any more.
- P125 P132: after a reload during a trip the hidden card asked once. It now waits up to 5 s for the saved trip (`rideComing`); not for good, because a trip that was never ended stays saved.

## Needed from others
- Ride: `savedRide()` returns null for a trip that is over but leaves it in storage `liveTrip`. `app/pwa.ts` (`calm`) then thinks a trip is running until the next one ends. Forgetting it there would solve both.
- Main department (taken over by it): `device.watchLocation()` at the start (P126), and the start size.

## Not checked
- No second look by the checker at the two fixes above; they are covered by tests only, not tried in a browser.
- A real iPhone or iPad, a real install prompt, a screen reader, a real key at Groq.
- 320 px German next to the old page: only the new one was looked at.
