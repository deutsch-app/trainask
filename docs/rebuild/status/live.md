# Live screen and aid dialogs: status

`web/src/features/live/` and `web/src/features/aid/`. L = `live/live.test.tsx` (every board of `ride/examples.ts`, German and English), A = `aid/aid.test.tsx`. B = `live/boards/`.
"ride" = the fact comes from the ride engine; here it is only drawn.
New shared files: `ui/Fill.tsx` (a text whose places are filled with elements, such as a line sign), `ui/Breakable.tsx` (long names may break at brackets and slashes).

| Line | State |
|---|---|
| R31 | done `LiveBoard.tsx:55`, `LiveScreen.tsx:62`, `LiveThumb.tsx:11`; order of map and panel: app shell |
| R32 | done `LiveBoard.tsx:47` (LOOK), `LiveBoard.module.css:15` |
| R33 | done `useFocusKept.ts`, also for the panel, the bar and closed dialogs; L A |
| R34 R35 R331 | done by the foundation (`ui/flip.ts`), used in `B/parts.tsx` |
| R36 | done `B/parts.tsx` RealTime; L. Changed: no light when the board itself changes at the same moment |
| R37 R38 R39 R41 R42 | done `B/parts.tsx`; L. Direction and platform words: `core/` |
| R40 | done `B/parts.tsx` UntilFact |
| R43 | done `B/parts.tsx` StopName, `B/board.module.css` `.long`; names in other texts break too (the old app cut them off) |
| R44-R50 | done `LiveScreen.tsx` Sense, Next; texts and when: ride |
| R51 R52 | done `LiveScreen.tsx` Whole; the timeline: trip |
| R53 P233 P234 | done `LiveScreen.tsx`, `LiveThumb.tsx`; `shareArrival`: trip |
| R54 R55 R56 R57 | done `LiveScreen.tsx:62`, `LiveScreen.module.css`, `LiveThumb.tsx`; L |
| R58 | app shell |
| R59 | done `B/Before.tsx` Leave; L |
| R63 R64 R216 R229 | done `LiveScreen.tsx` Backup; L; when: ride |
| R65 R67 | done `LiveScreen.tsx` (`last`); when: ride |
| R68 R69 R74 R84 R86 R87 | done `B/Before.tsx` Heading, Way; L |
| R75 R76 R77 R83 R353 | done `B/Run.tsx`, `B/run.module.css`; L |
| R88 R91 R92 | done `B/Trouble.tsx` Calm; L; when: ride |
| R102 R105 R344 R359 | done `B/Before.tsx` Waiting, Spot, SplitStrip; L |
| R103 R104 | done `LiveBoard.tsx` Track, `view.rail` narrowed to 15 min on phones; the rail: vehicle |
| R111 | done `B/Before.tsx` Moved; L |
| R117 R118 R120 | done `B/Before.tsx` Boarding, Ask, Waits; L |
| R132 R133 R134 R135 | done `B/Riding.tsx` Onboard; L; the moving strip: vehicle |
| R143 R146 R147 R150 R151 | done `B/Riding.tsx` Late, Asked; L |
| R158 | done `LiveScreen.tsx` Sense; text: ride |
| R162 R163 | done `LiveThumb.module.css`; also on wide phones without the bar |
| Get ready, get off (section 9), "Press STOP" | done `B/Riding.tsx` Ready, Alight; L; when: ride |
| R191 R192 R193 R195 R200 | done `LiveBoard.tsx` (I'm awake), `LiveThumb.tsx`, `Switches.tsx`; L |
| R196 R197 and the notification switch | done `Switches.tsx`; L; sound itself: ride, device |
| R223 R224 | done `B/Trouble.tsx` Missed; L |
| R226 R231 R232 R233 R235 | done `B/Trouble.tsx` CatchUp, Look, `B/Riding.tsx` ChanceStrip; L |
| R237 R238 R243 R244 R249 | done `B/Trouble.tsx` Broken, Other, Past; L |
| R253 R255 R256 R258 R261 | done `B/Arrived.tsx`; L |
| R259 P235 P236 | done `aid/ClaimDialog.tsx`, `aid/claim.ts`; A; when it is offered: ride |
| P237 | changed because a message lies behind an open dialog and nobody saw it: "copied" / "marked" now stands in the button; A |
| R262 R263 R270 R271 R273 | done `Pocket.tsx`; L; back, Escape, Enter, long and short press also tried in Chrome |
| R264-R268 R272 | done `Pocket.tsx`; texts and mood: ride |
| R269 R287 | done `aid/Noticed.tsx`; A |
| R274-R280 R285 R286 R288 | done `aid/finder.ts`, `aid/VehicleChoice.tsx`, `aid/StopForm.tsx`; A |
| R281 | done `aid/VehicleRow.tsx`; the minutes go on counting; A |
| R282 R283 R284 R289 | done `aid/open.ts`, `aid/VehicleChoice.tsx`, `aid/WhereTo.tsx`; A |
| R294-R301 | done `aid/HelpDialog.tsx`, `aid/help.ts`; A |
| R324 | done, L (language switch on the run board), all boards in Chrome |
| R325-R329 | ride (`ui/say.ts`) |
| R330 R332 | done app shell, `Switches.tsx`, `LiveThumb.tsx` |
| R333-R341 | done in the `.module.css` files; looked at in Chrome. Changed: on phones up to 700 px high every board may take 80 % (before only three), so its buttons are in view |
| R381 | fixed `LiveScreen.module.css` (end): sideways phones over 860 px keep a small map above the panel. They have no bar, so Share and Help are in the panel |
| R382 | fixed `LiveScreen.tsx`: Help in the panel wherever there is no bar; L |
| R383 | fixed `aid/open.ts` closeAid; A |

More old bugs fixed: a double tap on "Help" landed on "110 Police" (`aid/AidDialogs.tsx` Guarded, tried in Chrome); "No, show others" showed the same row again; a stop typed on a slow network was lost.

## Needed from others
- Foundation, `app/api.ts`: `AbortSignal.any` needs Safari 17.4 / Chrome 116 / Firefox 124. On older phones every call with a signal would end as "No internet". One controller aborted by both would do.
- Foundation, `ui/Dialog.tsx`: the double-tap guard and "focus to the board when the opening button is gone" could move there, for all dialogs.

## Compared with the old app
Side by side in Chrome with the same `?demo` ride at the same moments: normal ride 375x740, missed train 375x740, running 1200x740, platform change and tunnel 320x568 German. Same boards, same words, same places. Differences on purpose: long directions break instead of being cut off, Help in the panel on computers, "No connection, times not checked yet" (R385, ride).
Seen once, belongs to the engine: at the end of the tunnel ride at 60x the new app says "You're there" 6 minutes after arrival, the old one still "Get off".

## Not checked
- Real phones: vibration, sound, full screen, notch, iPhone. A real screen reader.
- "Where are you going?" by hand (only tests).
- The demo rides ran without a server, so "another way" and live delays were only looked at with made-up views.
