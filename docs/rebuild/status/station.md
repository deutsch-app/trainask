# Station and "Where is it now?": status

`station/` = `web/src/features/station/`, `vehicle/` = `web/src/features/vehicle/`. Tests: `station/{engine,picture,StationBoard}.test.*`, `vehicle/{rails,VehicleDialog}.test.tsx`.

| Line | State |
|---|---|
| S1 S2 S3 | done `station/engine.ts:56` (`where`), saved data through `core/storage.ts` |
| S4 | done `station/engine.ts:96` (`take`) |
| S5 | changed because it was an old bug: a picked station whose id is gone is looked for by its name and saved anew; not found either: the next in order, at once. A gone "last shown" goes on to Frankfurt at once `station/engine.ts:67` |
| S6 S7 | done `station/engine.ts:189` (`moved`), changed because S7 was an old bug: own time stamp, at most once a minute; the picture stays until another station's answer is there |
| S8 S9 | done `station/engine.ts:119`, `:67` |
| S10 to S12 | done `station/guest.ts:17`, `station/engine.ts:164` (`visit`) |
| S13 S14 S15 S201 | done `station/engine.ts:164`, `:126`, `:160` |
| S16 | changed because the engine listens to `stores/search`, no MutationObserver |
| S17 S18 S19 | done `station/engine.ts:199` (event `result-focus`), `station/picture.ts:45`, `:89` |
| S20 to S24 | done `station/engine.ts:106`, `:48`, `:200`; changed: no refresh starts while a request is still out |
| S25 to S28 | done `station/engine.ts:67` |
| S29 to S31 | done `station/StationBoard.tsx:37` |
| S32 S33 S49 S50 | done `station/StationBoard.tsx:26`, `:62`, `:65`, `:72` |
| S34 to S37 S51 | done `station/figures.ts:8`, `:11`, `station/Figures.tsx:18` |
| S38 to S42 S47 | done `station/figures.ts:19`, `:25`, `station/Figures.tsx:58` |
| S43 S44 S46 | done `station/figures.ts:29`, `station/Figures.tsx:40` |
| S45 | changed because phones show no chart (as in the old page: `home.css` hid it, also the average and a zero); only the 240 px width is left |
| S48 | done `station/Figures.tsx:30` |
| S52 to S55 S79 | done `station/picture.ts:53`, `:89`, `station/Lanes.tsx` |
| S56 S57 | done `station/picture.ts:83`, `station/Lane.tsx:41` |
| S58 to S60 | done `station/Lane.tsx:63` |
| S61 to S63 S69 | done `station/picture.ts:64`; a line without a train leaves the page instead of being hidden |
| S64 S66 S67 S75 S76 | done `station/Lane.tsx:47` to `:50`, `station/station.module.css` |
| S65 | done; white, not yellow, as `home.css` had it |
| S68 | done `station/Lane.tsx:17`, `:26` |
| S70 to S73 | done `station/names.ts:10`, `:16` |
| S74 S200 | done `station/Lane.tsx:62`; a lane without a train to open says so to screen readers (`aria-disabled`) |
| S77 S78 S80 S81 | done `station/Lanes.tsx:15`, `station/picture.ts:89`, `station/StationBoard.tsx:55` (focus) |
| S82 S84 S93 S94 | done `station/ChooseStation.tsx` |
| S83 | done `station/recent.ts:16` |
| S85 to S92 | done with `useSuggestions` and `SuggestList` of features/search |
| S95 S96 | done `station/engine.ts:126`, `:143` |
| S97 to S100 | done `vehicle/rails/times.ts` |
| S101 S103 S104 | done `vehicle/rails/loop.ts` |
| S102 S105 to S109 | done `vehicle/rails/rail.ts` |
| S110 | done `vehicle/rails/Rail.tsx:14`, colours `vehicle/tokens.css` |
| S111 | done `station/picture.ts:48`, `:64` |
| S112 | done `vehicle/rails/rail.ts`, `station/station.module.css` (last lines), `ui/flip.ts` |
| S113 S114 | done `vehicle/rails/strip.ts:13` |
| S115 | done: `Rail`, `StopStrip`, `railSpan` from `station/index.ts` or `vehicle/index.ts` |
| S116 | done `openVehicle` (trip department calls it too) |
| S117 S118 S127 | done `vehicle/VehicleDialog.tsx`, `vehicle/open.ts:19`; changed: it uses the shared `ui/Dialog` |
| S119 S126 | done `vehicle/useLive.ts:10`; changed: no fetching while the page is hidden |
| S120 to S122 | done `vehicle/VehicleView.tsx:15`, `:39` |
| S123 to S125 | done `vehicle/draw.ts` |
| S128 | done `vehicle/VehicleMap.tsx:12` |
| S129 to S131 | done by foundation, `shared/vehpos.ts` |
| S197 to S199 S202 S204 | done as before |
| S203 | with the server |

## For others
- `StationBoard({ at })` shows that station as a guest. Without `at` it finds the guest beside the results by itself (`stores/search`, `stores/view`): the frame has nothing to do.
- `openVehicle(ride)` also takes `from`, `to` (your stops, yellow) and `last`.
- The rails live in `features/vehicle/rails` because the popup needs the strip and the station needs the popup.

## Bugs of the old page fixed, each with a test
- S5 and S7 (above); the first position that came while results were open was only used with the next one.
- "Not known" lanes disappear when their train is gone, not at the next answer. A lane's entrance no longer repeats when lanes change places.
- 320 px: "cancelled" with its time stays on one line (no test).
- The button you were on disappears (platform no longer free): the focus goes to the station's name, now for lanes too.
- Tapping the other kind, opening results before the answer and going home no longer shows the old trains under the new kind.

## Needed from others
- Main department: the start is over its budget (122 of 120 KB script at 18:13, all departments together).

## Checked
- Side by side with the old page, same made-up answers: 375x740, 320x568 German, 1200x740, large text, reduced motion. Train positions compared frame by frame for 100 s: differences are those of the two pages' second beats, nothing jumps or rolls in twice.
- Independent checker, two rounds: 6 findings in the first, all fixed and confirmed; 2 small ones in the second, fixed with the department's own tests only, not looked at again.

## Not checked
- A real phone, Safari, a real screen reader, real timetable data, Vite's dev server (only one can run; the tests use StrictMode).
- As in the old page: Escape in the station box needs several presses once something is typed (list, text, dialog); dots on the popup's map can be reached with Tab but have no name.
