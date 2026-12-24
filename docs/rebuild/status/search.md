# Search: status

Files: `web/src/features/search/` (S/ below). 42 tests in `words.test.ts`, `ask.test.ts`, `SearchBox.test.tsx`; the old cases of `tests/home.test.js` (question part) are in them.

| Line | State |
|---|---|
| P36 P37 P38 (question part) | done `S/ask.ts:44` saves the question at once, `S/box.ts:82` puts it back after a reload |
| P49 P50 P55 | done `S/QuestionBox.tsx:25`, `:52` and its css |
| P51 P52 P53 P54 | done `S/QuestionBox.tsx:18`, `:52`; also Safari's way of saying "still composing" (key 229) |
| P56 | done `S/ask.ts:100` |
| P57 | with home |
| P58 P59 P60 P61 | done `S/box.ts:37`, `:48`, `S/QuestionBox.tsx:52` |
| P62 | done `S/QuestionBox.module.css`; also protected against Safari's own text enlarging in landscape |
| P63 P64 P65 | done `S/SearchBox.tsx:32` (text, focus and cursor change inside the tap), `S/box.ts:85` |
| P66 P67 | done `S/useRows.ts`, `S/near.ts:9` |
| P68 P69 P83 P85 | done `S/useSuggestions.ts:43`, `:62`, `:75`, `S/SuggestList.tsx:12` |
| P70 P71 P72 P73 | done `S/match.ts:11`, `:28`, `:48`, `:40` |
| P74 P84 | done `S/SuggestList.tsx:16`, `S/useSuggestions.ts:33` |
| P75 to P82 | done `S/phrase.ts:21`, `:30`, `:45`, `:52`, `S/box.ts:91` |
| P86 P87 | done `S/SearchBox.tsx:23` and its css, `S/QuestionBox.tsx` (voice closes the list) |
| P88 to P91 | done `S/voice.ts:23`; changed because leaving the screen while speaking now stops it without a search |
| P92 to P95 | done `S/Wishes.tsx:16`, saved by `stores/settings`; `moreTime` is sent by `app/api.ts` |
| P96 P97 P98 | done `S/SearchBox.tsx:38`, `S/Wishes.tsx:30`; changed because the summary changes at once, not only after closing |
| P99 | done `S/Wishes.tsx:37` |
| P100 P105 P106 | with device and map |
| P101 P102 P103 P104 | done `S/LocationLine.tsx:8`, `S/ask.ts:44` |
| P110 P111 | done `S/places.ts:17`, `S/ask.ts:44` (the address panel is home's `ui/panels.ts`) |
| P112 P113 | done `S/ask.ts:91` |
| P143 P153 P165 | head with results; `S/ask.ts:107` `repeat`, `:123` `editQuestion` |
| P144 | done `S/Searching.tsx:8` |
| P145 P146 | done `S/ask.ts:44`, `:82`; the older request is also cancelled |
| P147 P148 P149 P150 | done `S/ask.ts:68`, `S/SearchState.tsx:44`; our own texts follow a language switch |
| P151 P152 P264 | done `S/SearchState.tsx:44`, `S/ask.ts:68` |
| P154 to P158 | done `S/MissingEnd.tsx:32`, `:41`, `:47`, `:73` |
| P159 | done `S/ask.ts:110` |
| P160 | done `S/SearchState.tsx:34` |
| P161 | done `S/SearchState.tsx:24`, for every button that goes away, not only this question |
| P243 to P247 (our part) | done in the css; sideways scrolling measured at 375, 320 and 1200 px |
| P248 | done; "take me home" now goes on in a browser that saves nothing (the old page asked for the address forever) |
| P253 P254 | kept: `S/box.ts:91`, `S/QuestionBox.tsx` (the list gets the key first) |
| P272 (old bug) | fixed `S/box.ts:48`, tested |

Other old bugs fixed: an answer that isn't ours with status 200 (login page of a Wi-Fi) says so and offers "Try again"; voice went on and searched after you had left the screen.

## For others
`SearchBox` (parent has to be `position:relative`), `SearchState`, `ask`, `repeat`, `editQuestion`, `dropQuestion`, `useAsking`, `useSuggestions` + `SuggestList`. `useAsking` has three more fields: `nr`, `why`, `tooMany`.

## Needed from others
- Main department: `device.watchLocation()` once at the start (`main.tsx`). Without it questions carry no position until you tap the location line.
- Start size: 126 KB script in the last build (limit 120), all departments together.

## Not checked
- A real iPhone / Safari: the 3 px of the light layer, and that the keyboard really stays open after tapping a suggestion. Headless Chrome only showed that focus and cursor stay.
- Real speech recognition (a made-up one in the tests), a real screen reader, large system text.
- "Ask again after saving a key" with the real key panel.
- Your address saved in another tab is known here only after a reload (addresses are read from `ui/myPlaces.ts`).
