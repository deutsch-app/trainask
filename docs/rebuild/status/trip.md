# Trip: status

Everything in `web/src/features/trip/`. T = `TripScreen.test.tsx`, L = `logic.test.ts`.

| Line | State |
|---|---|
| P42 P203 | done `TripScreen.tsx` (`rideEngine.check({ shown: true })` once on opening, not for the trip you're on); the check and its messages are the ride department's |
| P47 | done `TripScreen.tsx` Head with `useCarry` (`ui/carry.ts`, results department) |
| P48 R10 | done `shown.ts` `takeRunningPlan`, `TripScreen.tsx`; T |
| P202 | done `TripScreen.tsx` Head; T |
| P204 P205 | done `TripScreen.tsx` Head (computers), `ShareTrip.tsx` (phones: placed by the frame); T. Map: map department |
| P206 P227 R51 | done `Timeline.tsx`; T |
| P207 P208 P209 P210 P211 P212 | done `RideRow.tsx`; T. Changed: "Bstg. 7" is written "Bussteig 7", not "Bussteig Bstg. 7"; "no stop" itself is not struck through |
| P213 P214 | done `Change.tsx`; T |
| P215 P216 | done by the foundation, `core/pace.ts` |
| P217 P218 | done `WalkRow.tsx` (logic and tests: `core/walk.ts`, `core/trip.test.ts`) |
| P219 | done `showStep.ts`; T. Second tap and Escape on computers are in `features/map` |
| P220 | done `ifMissed.ts`, `Change.tsx`; L T |
| P221 P259 R359 | done `splits.ts`, `RideRow.tsx` SplitNote; L T |
| P222 | done `lookAhead.ts`; L T |
| P223 | done `Timeline.tsx` ChanceRow; T |
| P224 | done by React, same keys while it is the same trip; T |
| P225 | changed because the shared clock beats every second, not every 15 s; `leave.ts`, `TripScreen.tsx` Leave; T |
| P226 R1 (start, back, reload also with the real engine) | done `TripScreen.tsx`; T |
| P233 P234 R53 | done `share.ts`; L T. The share menu itself: device department |
| P243 to P248 | done for the trip: `Timeline.module.css`, `TripScreen.module.css` |
| P258 P261 P265 P269 | done by core and frame (`core/walk.ts`, `core/trip.ts`, `Screens.tsx`) |

Tests: `trip.test.js` parts about missed changes ported with the same cases; its split/server part, `order.test.js` and `plan()` are server work. `help.test.js` has nothing about sharing: new tests written.

## Old bugs fixed
- "Missed it?" in the running trip looked up the destination of the last *search*: after searching for something else it disappeared or could be wrong. Now it is the destination of that trip (`shown.ts` `useQueryOf`); T.
- A split found during a live check could be written into a trip that was being replaced. The answers are now kept beside the trip (`splits.ts`); L.
- A very long word in a walk, a direction or "wait on the side …" made the panel scroll sideways (320 px 142 px too wide, more with large text). Now it breaks (`Timeline.module.css`).
- Large text: a long stop name became a column of single letters; it now gets its own line (`Timeline.module.css`, last rule).

## For others
- live: `shareArrival(trip)` and `arrivalText(trip)` are exported; hand in the trip with the measured delay (R53).
- ride: the engine asks for splits itself at "Start trip" (R29) and writes `leg.split`; the timeline prefers that.

## Needed from others
- frame (`app/Screens.tsx`): the first opening of a trip shows the empty loading panel for about 0.35 s although its file is already there (`lazy()` suspends once, React keeps the fallback up for 0.3 s), so the times fly late. Render the loaded component directly once `next()` has finished; the same will happen with the live screen.

## Not checked
- A real phone, a real screen reader, iPhone share sheet. Live-check messages (cancelled, late, new platform) after opening a trip: not seen in the page, that is ride's part.
- Known and left as in the old page: a "does it split?" question that fails is not asked again until the page is reloaded (`api.split` can't tell "no" from "failed").
- Checked by an independent checker: four small findings, two fixed (share text without a place name, one needless status request), the failed split above, and: a running trip on foot only is recognised by being the same object, as in the old page.
