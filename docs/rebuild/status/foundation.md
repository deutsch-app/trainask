# Foundation: status

Lines of `features/plan.md` (P), `features/station.md` (S), `features/ride.md` (R) that belong to the foundation. Everything else is with its feature.

| Line | State |
|---|---|
| P1 S161 | done `web/src/app/Screens.tsx`, `App.tsx`; one screen is in the page at a time |
| P2 S179 R17 R183 P93 P94 P108 P113 P118 P136 S3 | done `web/src/core/storage.ts` (reading and shapes; the features use them) |
| P4 S180 | done `web/src/ui/T.tsx`, `main.tsx` (html lang); each screen has to use `useT` |
| P5 S182 | changed because a missing key is now a type error; all 540 old keys compared word for word with the old page, one new: `err.slow` |
| P6 P20 S158 S159 | done `web/index.html` |
| P7 P8 P9 P255 S176 S185 | done `web/src/core/time.ts` |
| P10 P11 | done `web/src/core/format.ts` |
| P12 P13 P14 S162 S163 | done `web/src/app/App.module.css`, `App.tsx` (on phones home shows the station) |
| P15 P16 | missing because the server/PWA department does it (install, `sw.ts`, registration) |
| P17 P18 P19 S169 S170 | done `web/src/main.tsx`, `App.module.css`; not tried on an iPhone |
| P21 S171 R324 ff. | missing because `?demo` is with the ride department |
| P22 | done `web/src/main.tsx` (`rideEngine.resume` is a stub) |
| P23 | done `App.tsx` (own error boundary around the map) |
| P24 S178 | done `web/src/core/clock.ts` |
| P25 S160 | done as before; fonts still come from Google |
| P26 to P35 P262 P263 | done `web/src/app/steps.ts`, `stores/view.ts`; the 10 old tests ported |
| P36 P37 P38 P40 S172 | done `web/src/app/stores/search.ts` |
| P39 | changed because results are written on every new list by themselves, not only at certain moments |
| P41 | changed because a screen that breaks says so with "try again" (`ui/ErrorBoundary.tsx`) instead of going home |
| P42 P47 P48 | missing because they are with trip / results |
| P43 P44 P45 P46 P265 S168 | done `Screens.tsx`; the scroll position and the double tap guard have no test |
| P238 P240 P262 | done `web/src/ui/Dialog.tsx`; changed: it closes at once, without sliding out |
| P239 | done for a new title; scroll position and focus stay by themselves because React keeps the elements |
| P241 P242 R162 S174 | done `web/src/ui/toast.ts`, `Toast.tsx` |
| P243 P246 P247 | done for the shared parts; P244 P245 are with the features |
| P248 S175 | done `storage.ts`, tested with broken data and a browser that saves nothing |
| P229 S146 (closing, focus) | done `App.tsx`, tested |
| S166 S167 S173 | done `App.tsx`, `ui/say.ts`, `ui/icons.tsx` |
| S177 | done by React; `dangerouslySetInnerHTML` is forbidden by the linter |
| R384 (old bug: no time limit) | fixed `web/src/app/api.ts`, tested |

## Open
- `npm audit`: maplibre-gl below 5.24.1 has a critical advisory (GHSA-jrc7-96c5-q579, its HTML sanitizer can be bypassed). 4.7.1 is the decided version. The main department has to decide; until then the map must not show HTML from outside.
- `server/index.ts` is only a front for the old handlers in `src/`.
