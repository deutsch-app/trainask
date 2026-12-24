# Station, map, vehicle, app shell (page side)

## Station: which one is shown
- [ ] S1. Order of choice when loading fresh: guest station of the search → station you picked (`station`) → your position → last one shown (`stationLast`) → Frankfurt (Main) Hbf `de-DELFI_de:06412:10` — public/js/station.js:21,309-315
- [ ] S2. A repeat load asks for the same station id again (`data.id`), not for the name or position — public/js/station.js:310
- [ ] S3. localStorage keys: `station` ({stopId} or "null"), `stationKind` ("rail"/"road"), `stationLast`, `stations` (last 5 looked at), and `recent` is read (not written) here; broken JSON or blocked storage counts as empty — public/js/station.js:26-28,382-391
- [ ] S4. `stationLast` is saved only for trains (not bus), only with an id and at least one train, never for a guest station — public/js/station.js:342
- [ ] S5. Error 400 on a fresh load of your own station resets `stationLast`, so the next visit starts at Frankfurt (an old id may be gone); a picked station (`station`) whose id is gone is not reset and fails again on each visit — public/js/station.js:312,330
- [ ] S6. First GPS position loads the station near you, unless you picked one, a guest is shown, or the station is not visible — public/js/station.js:477-480
- [ ] S7. Meant: moving more than 500 m switches to the station there, at most once a minute (in a train not at every village); in the old app it never happens, because the 30 s refresh also resets the minute (use a separate time stamp) — public/js/station.js:320,478-479
- [ ] S8. Default kind is trains ("rail"); your choice of Trains / Bus & tram is remembered, except while a guest station is shown — public/js/station.js:28,460-465
- [ ] S9. Switching kind keeps the station's name on screen if loading fails; another station's failure shows "Bahnhof live" / "Station live" — public/js/station.js:317,327-328,465

## Station: guest station beside the results (computers)
- [ ] S10. On computers the station beside the results is the one where the found trips start; never on phones — public/js/station.js:361-380
- [ ] S11. Taken from the first ride of each trip that has a fromStopId; a trip starting with a train/S-Bahn/U-Bahn is preferred over bus/tram — public/js/station.js:363-365
- [ ] S12. Guest kind: "road" for bus, tram, U-Bahn (SUBWAY), else "rail" — public/js/station.js:365
- [ ] S13. Before the first guest the own picture (data, load time, kind) is kept and put back without a request when you return home; it reloads only if older than 30 s — public/js/station.js:367,370-377
- [ ] S14. Picking a station yourself while a guest is shown keeps that station also back home — public/js/station.js:372-373,420
- [ ] S15. "Near me" while a guest is shown drops both the guest id and the kept picture — public/js/station.js:401
- [ ] S16. New results re-check the guest station (MutationObserver on the result list) — public/js/station.js:482
- [ ] S17. Pointing at / focusing a result (`result-focus` event with tripId, line, dep, or null) outlines its lane in yellow and dims the others to 55 %, also marks a free-platform chip — public/js/station.js:261-269,483; public/css/station.css:42,82-84
- [ ] S18. Same train = same tripId, or same line leaving within 3 minutes — public/js/station.js:262
- [ ] S19. Trains of your results are never hidden behind "show all" — public/js/station.js:277-279

## Station: loading and refreshing
- [ ] S20. Refresh every 30 s, checked by a 5 s timer, only while the page is visible and the view is home, or results on a computer — public/js/station.js:22,46,352-357
- [ ] S21. The timer stops completely when the station is not shown; coming back reloads if older than 30 s — public/js/station.js:353-356,484
- [ ] S22. Coming back online reloads at once if the last load had failed — public/js/station.js:485
- [ ] S23. Only the newest request counts; older answers are ignored — public/js/station.js:319,324,326
- [ ] S24. While a station you just picked is loading, no automatic load starts — public/js/station.js:318,412
- [ ] S25. A fresh load fades lanes and figures to 35 % until the answer is there; a refresh changes nothing visible — public/js/station.js:321,333; public/css/station.css:5-6
- [ ] S26. After a failed fresh load the old trains are cleared: never old trains under a new choice — public/js/station.js:328
- [ ] S27. After a failed refresh the old trains stay with "As of {time}, no connection" — public/js/station.js:301
- [ ] S28. Offline (no answer or navigator.onLine false) shows the offline text, else the server's error text — public/js/station.js:45
- [ ] S29. Empty station texts: "No trains stop here right now" (rail, no known platform) or "Nothing leaves here in the next 30 minutes" — public/js/station.js:301
- [ ] S30. With no trains the figures and the minute scale are hidden — public/js/station.js:305; public/css/station.css:137
- [ ] S31. Error text is a plain box; the "nothing" text is large, centred, quiet — public/js/station.js:303; public/css/station.css:148-149

## Station: head, figures, ticker, chart
- [ ] S32. Station name is a button (down arrow, hidden text "Choose another station"); "Hauptbahnhof" is written "Hbf" — public/js/station.js:54,273; public/js/util.js:65
- [ ] S33. Clock in German time beside the name, flips only the digits that change — public/js/station.js:472,476
- [ ] S34. Figures: on-time share in %, average delay ("+0.4", one decimal, in the page's number format), number cancelled — public/js/station.js:198-206
- [ ] S35. On time = less than 3 minutes late; only trains with live data that are not cancelled count; "–" if there are none — public/js/station.js:199-202
- [ ] S36. "Cancelled" figure is red only when above 0; label is singular/plural in German — public/js/station.js:204-205; public/css/station.css:22
- [ ] S37. Delay is never negative: early trains count as 0 — public/js/station.js:34
- [ ] S38. Ticker: one entry per line (first train of the line with live data or cancelled), at most 12 — public/js/station.js:208-214
- [ ] S39. Ticker shows ✕ cancelled (red), ▲ +n from 3 min (red), ● +n or "on time" (green); line name coloured by kind — public/js/station.js:212-213; public/css/station.css:50-51
- [ ] S40. Ticker hidden with fewer than 3 entries ("two prices are no market") — public/js/station.js:218
- [ ] S41. Ticker repeats its entries to at least 11 per half so the loop has no hole; 3.2 s per entry — public/js/station.js:221-223
- [ ] S42. Ticker is rebuilt only when its content changed, so it doesn't restart; pauses on hover and while a dialog is open — public/js/station.js:215; public/css/station.css:53
- [ ] S43. Chart: one bar per train in time order (live or cancelled only, max 40), hidden below 4 trains — public/js/station.js:228-229
- [ ] S44. Bar height: under 3 min 4+2n px green, from 3 min 6–34 px red (full height at 15 min), cancelled 34 px dashed red — public/js/station.js:234; public/css/station.css:31
- [ ] S45. Chart width max 240 px (computer) or 110 px / remaining room (phone); bar at most 4 px, spacing at most 16 / 9 px — public/js/station.js:230-231
- [ ] S46. Chart label "Delays, next half hour" is only visible on computers (hidden text on phones) — public/css/station.css:181,193
- [ ] S47. Chart, ticker and scale are hidden from screen readers — public/js/station.js:64-67
- [ ] S48. Trains / Bus & tram switch with aria-pressed — public/js/station.js:63,360
- [ ] S49. Minute scale above the rails: now, 5, 10, (15) and the end "15 min" (phone) or "20 min" (computer) — public/js/station.js:76-80
- [ ] S50. Foot line: "Worked out from live times, not GPS. Red from 3 minutes late" — public/js/station.js:73
- [ ] S51. "Late" limit is one constant (3) used everywhere: 0 ok, 1–2 "few" (grey), from 3 red — public/js/util.js:74-77

## Station: lanes
- [ ] S52. One lane per known platform with a train in view, then one per line + direction for trains without a platform; a platform is never guessed — public/js/station.js:83-95
- [ ] S53. Trains without platform stand under "Platform not announced" / "No stop number given" with "Check the display at the station" — public/js/station.js:71,291
- [ ] S54. At most 6 such lanes, or 12 if no train in view has a platform; "Show all {n}" / "Show fewer" — public/js/station.js:22,276-279,292-293
- [ ] S55. If no train in view has a platform, these lanes come first and the free platforms below them — public/js/station.js:281-284
- [ ] S56. Lanes and trains keep their element between refreshes; only what changed is written (nothing blinks, focus stays) — public/js/station.js:4,122-138
- [ ] S57. First 8 new lanes appear one after another (25 ms apart) — public/js/station.js:128
- [ ] S58. Sign (tile): "Platform"/"Stop" + number; names longer than 3 characters in small type; without platform the line badge — public/js/station.js:100-102
- [ ] S59. Prefixes Bstg, Bussteig, Steig, Gleis, Gl are cut from the platform name — public/js/transport.js:25
- [ ] S60. Platform section ("A-C") under the number, only while its train is in view — public/js/station.js:169-172
- [ ] S61. Which train speaks for a lane: one standing at the platform first, else the next; a cancelled one only within the visible span — public/js/station.js:149-150
- [ ] S62. While a train pulls out, the words already belong to it; the next one takes over when it is gone — public/js/station.js:151-152
- [ ] S63. Lane states: far, coming, near (under 1 min), in, out, off (cancelled), free — public/js/station.js:155
- [ ] S64. Words: "coming in", "standing here now" ("ends here" if it ends), "leaving", "cancelled"; on phones only "cancelled" is visible, the yellow sign tells the rest — public/js/station.js:183; public/css/station.css:182-183
- [ ] S65. Sign turns yellow when a train stands there, number yellow when one comes in — public/css/station.css:134-136
- [ ] S66. Delay display: 1–2 min small grey "+1" after the time, from 3 min the planned time crossed out and the new one red — public/js/station.js:179-184; public/css/station.css:80-81
- [ ] S67. Cancelled: destination crossed out, planned time, red dashed train — public/js/station.js:173,181; public/css/station.css:110-111,141
- [ ] S68. The time flips only when it changes on the same train; a red (later) or green (earlier) glow of 1.4 s goes with a changed delay — public/js/station.js:160-166,186
- [ ] S69. A line lane without a train in view is hidden; a platform lane becomes "free" — public/js/station.js:154
- [ ] S70. Destination: headsign, else last stop, else line name; bare "Hauptbahnhof/Hbf/Bahnhof" is never shown alone — public/js/station.js:36-39; public/js/util.js:68-69
- [ ] S71. Trains ending here show "from {place}" — public/js/station.js:39
- [ ] S72. Rail: a trailing "Bahnhof" is cut from the destination — public/js/station.js:40
- [ ] S73. Bus & tram: the town is left out if it is the station's own town ("Darmstadt Maulbeerallee" → "Maulbeerallee"), also for Bad/Groß/Klein/Neu/Alt/Sankt names, not if a "(" follows — public/js/station.js:41-42
- [ ] S74. Tapping a lane opens the vehicle popup of its train; on a cancelled one the next that runs; nothing if there is none — public/js/station.js:156,467-468
- [ ] S75. Screen readers get one sentence per lane: platform, line to destination, time, minutes late, state, next — public/js/station.js:188-194
- [ ] S76. Each lane is one button; everything visual in it is aria-hidden — public/js/station.js:101-104

## Station: free platforms
- [ ] S77. Free platforms share one strip "Free: 1 2 9", with the time of the next train; those with a next train are buttons opening it, others plain text — public/js/station.js:241-259,467
- [ ] S78. A platform is busy if a train pulls out, stands, or arrives within the visible span (15 / 20 min) — public/js/station.js:242
- [ ] S79. Platforms seen earlier stay in the list although they have no train now (server remembers them) — public/js/station.js:85
- [ ] S80. When a platform gets a train or becomes free the picture is redrawn at that second, without a request — public/js/station.js:473
- [ ] S81. Strip scrolls sideways with a fading edge; keyboard focus returns to the same platform (or the station name) after a redraw — public/js/station.js:255-258; public/css/station.css:36-41

## Station: choosing another one
- [ ] S82. Dialog "Which station?" with a search box (combobox), focused at once — public/js/station.js:428-431,438
- [ ] S83. Below it up to 5 chips: last 5 stations looked at, then stations from recent trips; without doubles and without the one shown — public/js/station.js:383-388,430
- [ ] S84. "Station near me" only if the position is known — public/js/station.js:431
- [ ] S85. Suggestions start with an empty box: 4 stops near you ("Near you") or around the shown station ("around {name}"); chips and "near me" hide while something is typed — public/js/station.js:432-437; public/js/suggest.js:81,141
- [ ] S86. Distances are shown only if they are measured from your own position — public/js/station.js:434-435; public/js/suggest.js:88
- [ ] S87. Suggestions: max 6, server asked 220 ms after the last letter and from 2 letters on; local stops filter at once — public/js/suggest.js:9,111-127
- [ ] S88. One spelling mistake per word is forgiven from 4 letters on; exact matches first; the same station under two names (within 300 m) once — public/js/suggest.js:13-45
- [ ] S89. "No matching stop. Keep typing, or tap Show" from 3 letters on when nothing fits — public/js/suggest.js:87
- [ ] S90. Keys: arrows go round, Enter picks the marked one, Escape closes only the list first; typed letters bold; count is announced — public/js/suggest.js:92-101,128-137
- [ ] S91. Tapping a suggestion doesn't take the focus from the box (keyboard stays) — public/js/suggest.js:138-139
- [ ] S92. "Show" without choosing takes a suggestion that is exactly what was typed, else the first of a finished list, else the typed name goes to the server — public/js/station.js:405-414; public/js/suggest.js:142-143
- [ ] S93. A picked stop without trains is shown with its buses and trams and switches the kind — public/js/station.js:408,416
- [ ] S94. Pick is asked by position if known, else by name — public/js/station.js:407
- [ ] S95. Closing the dialog while it loads cancels the choice — public/js/station.js:415
- [ ] S96. An error stays inside the dialog and the button works again; a load this one had replaced is made up for — public/js/station.js:423-426

## Trains on rails
- [ ] S97. A rail is a time line: left end = platform = now, right end 15 min (up to 860 px) or 20 min — public/js/rails.js:20
- [ ] S98. Distance is min/span to the power 0.8: the last minutes get more room — public/js/rails.js:22
- [ ] S99. Standing times: a train that starts here stands 5 min, one that ends here 3 min after its arrival, every other at least 40 s — public/js/rails.js:25-29
- [ ] S100. Pulling out takes 25 s, then "gone" — public/js/rails.js:14,31-33
- [ ] S101. One timer (1 s) moves everything; stops when the page is hidden or no rail is visible — public/js/rails.js:144-173
- [ ] S102. Only rails on screen move (IntersectionObserver); widths come from ResizeObserver, never measured per step — public/js/rails.js:48-68
- [ ] S103. Under an open dialog the station rails and lane texts stand still; the strip inside the dialog moves — public/js/rails.js:147-162
- [ ] S104. After a pause over 2.5 s, a resize or first sight trains jump instead of gliding — public/js/rails.js:147,159
- [ ] S105. A new train on its way rolls in once from the far end — public/js/rails.js:79-81,101
- [ ] S106. Two trains never overlap: the next keeps 8 px distance until the first pulls out — public/js/rails.js:93-94
- [ ] S107. Only trains under 1.2 min away, leaving, or moved more than 0.6 px glide; others creep — public/js/rails.js:91-95,103
- [ ] S108. Headlight is off while standing; the first train lies above the next one's light — public/js/rails.js:99,106
- [ ] S109. Cancelled train stays at its planned place and disappears at its departure, it never pulls out — public/js/rails.js:87,97
- [ ] S110. Train shape: line name + 1 car, bus/ferry none, long-distance 2; colours by kind — public/js/rails.js:15-16,36-40; public/css/station.css:94-105
- [ ] S111. Trains further away than span + 1 min get no element yet; one pulling out stays although the answer no longer has it — public/js/station.js:111-112,131-132
- [ ] S112. Reduced motion: no gliding, no rolling in, no flipping, ticker stands still and can be scrolled by hand, its copy is hidden — public/js/rails.js:42,79,103; public/js/flip.js:15; public/css/station.css:202
- [ ] S113. Strip ("stations come toward your train"): train stands at 24 %, stops 112 px apart, at most 5 stops in the page, your stops yellow — public/js/rails.js:111-142; public/css/station.css:114-129
- [ ] S114. Strip with reduced motion stands at stops or halfway between — public/js/rails.js:123
- [ ] S115. The same rail and strip are used by the live board and the vehicle popup — public/js/rails.js:114; public/js/board.js:160,264-268; public/js/vehicle.js:67-69

## "Where is it now?" popup
- [ ] S116. Opens from a station lane, a free platform and the ride in a trip — public/js/station.js:468; public/js/journey.js:199
- [ ] S117. Own dialog: line → destination, strip, small map, state text, note "Position worked out from live times, not GPS" (only with live data) — public/js/vehicle.js:91-96,43
- [ ] S118. Heading falls back to last stop / your stop when the headsign is only "Hauptbahnhof"; line alone if nothing better — public/js/vehicle.js:70-71
- [ ] S119. Fresh data every 15 s; position recalculated every second without the server, using the page clock (demo too) — public/js/vehicle.js:41-44,121-122
- [ ] S120. State texts: not running yet / standing at / between A and B / arrived, each with time — public/js/vehicle.js:31-38
- [ ] S121. Delay "+n min" red from 3; "on time" (green) only with live data and delay 0; unknown delay says nothing — public/js/vehicle.js:33
- [ ] S122. Below: "Live · delays checked {s} s ago" counting up, or "No live data – position from the timetable" — public/js/vehicle.js:45-47
- [ ] S123. Map shows the stretch between two stops, both with name and time, and moves only with the next stretch (zoom max 15) — public/js/vehicle.js:52-61
- [ ] S124. Dragging the map stops following for good (until reopened) — public/js/vehicle.js:106
- [ ] S125. Line in the kind's colour, stops as dots, your boarding/leaving stops yellow and larger, your position blue — public/js/vehicle.js:76-84
- [ ] S126. First load fails: only the message (strip and map hidden), retried every 15 s; later failures keep the last data silently — public/js/vehicle.js:114,117,121
- [ ] S127. Closes by ✕, tap beside it, Escape, phone's back button; focus returns to the opening button; late answers for a closed popup are ignored — public/js/vehicle.js:19-29,97-101,108-112
- [ ] S128. Works without the map library (strip and text only) — public/js/vehicle.js:102
- [ ] S129. Position rule: a stop shorter than 2 min in the timetable counts as 20 s standing, the rest of the minute as driving — public/js/vehpos.js:5,33-35
- [ ] S130. Between two stops it follows the real track by distance, straight line only if there is no path — public/js/vehpos.js:57-62
- [ ] S131. vehpos.js is shared by page and server — public/js/vehpos.js:2; src/vehicle.js:8

## Map
- [ ] S132. Leaflet 1.9.4 with MapLibre GL 4.7.1 and maplibre-gl-leaflet 0.1.3 from unpkg; if it fails to load, the rest of the app works — public/index.html:20-21,148-150; public/js/map.js:23
- [ ] S133. Start view: Germany [51.1, 10.4] zoom 6, zoom steps 0.25 — public/js/map.js:24
- [ ] S134. Zoom buttons (bottom right) only on computers — public/js/map.js:27
- [ ] S135. Background always dark: OpenFreeMap style "fiord" recoloured from violet to petrol; if the style can't be changed, the original — public/js/map.js:50-62
- [ ] S136. With CARTO_KEY: CARTO dark_all raster tiles, zoom max 20; without WebGL and without key: OpenStreetMap tiles (max 19) inverted to grey — public/js/map.js:67-81; public/css/app.css:370
- [ ] S137. Attribution always shown: OpenStreetMap, OpenFreeMap/OpenMapTiles or CARTO — public/js/map.js:69-80
- [ ] S138. Map hidden on home and results; on phones a strip of 150 px (trip) or 168 px (live, min 96), on computers the right side — public/css/app.css:66-85; public/css/station.css:190-191
- [ ] S139. Route: each ride in its kind's colour (6 px, dark 11 px outline), walks dotted 5 px; legs appear one after another (120 ms) — public/js/map.js:106-117,143-148
- [ ] S140. Live updates redraw without moving the view or replaying the drawing — public/js/map.js:97-103,115,138
- [ ] S141. Stops on the way as small dots with "name · time"; boarding points with "Board {line} · Platform n"; A and B at start and end — public/js/map.js:119-135
- [ ] S142. Cancelled rides dashed (4 12) and meant to be dimmed to 50 %; the old app's highlight() sets them back to full right after — public/js/map.js:131,223
- [ ] S143. Straight line between start and end if a leg has no path — public/js/map.js:92
- [ ] S144. Colours: train #cfdae1, S-Bahn green, U-Bahn blue, tram red, bus purple, ferry teal, walk grey — public/js/transport.js:11
- [ ] S145. Tapping a leg on the map opens the big map (phones) — public/js/main.js:215
- [ ] S146. Phones: tapping the strip opens the big map; only its close button is reachable (the rest is inert), focus goes there and back; Escape and the back button close it — public/js/main.js:275-278; public/js/views.js:111-123
- [ ] S147. Closing the big map shows the whole route again; rotating to a wide screen closes it — public/js/main.js:276; public/js/views.js:121,156
- [ ] S148. Fit leaves room for the back and share buttons on the trip strip: below or between them, whichever gives more zoom — public/js/map.js:167-174
- [ ] S149. What was last shown is fitted again when the map changes size (phones always, computers when it appears) — public/js/map.js:28-34,157-164
- [ ] S150. Requests during a zoom animation are repeated afterwards, because Leaflet drops them — public/js/map.js:36-37,158-164
- [ ] S151. Your position: pulsing blue dot (3 pulses), or a big symbol of how you travel; 60 % opacity when only worked out from the timetable — public/js/map.js:254-268; public/css/app.css:367-369
- [ ] S152. First position centres the map (zoom 14) only if no trip is shown — public/js/location.js:39; public/js/map.js:266
- [ ] S153. During a trip the map shows you and the boarding place (zoom max 17), then you and the next stop (max 13) — public/js/map.js:195-209
- [ ] S154. It moves again only for a new goal, or if you are in the outer 20 % and moved over a quarter of the map since the last fit — public/js/map.js:202-204
- [ ] S155. After you drag, wheel, pinch or use the zoom buttons the map stays as it is for 20 s — public/js/map.js:39-44,204
- [ ] S156. Tapping a step: that leg bright, others 18 %, fitted; boarding zoom 16; computers: second tap returns to the whole route — public/js/map.js:219-252
- [ ] S157. Reduced motion: the map jumps instead of flying — public/js/map.js:163-165

## App shell
- [ ] S158. Title "TrainAsk"; page is marked translate="no" / notranslate: browser translation mangles station names — public/index.html:2,5
- [ ] S159. viewport-fit=cover, keyboard resizes content, theme colour #07131f, iOS standalone with black-translucent status bar — public/index.html:6-7,13-16
- [ ] S160. Fonts Barlow and Barlow Semi Condensed (Google Fonts, display swap) — public/index.html:17-19
- [ ] S161. Four screens home, results, trip, live in one page; live board above; landmarks and labels for each — public/index.html:28-137
- [ ] S162. Phone layout up to 860 px, computer from 861 px: panel left (27.5rem, max 50vw), map or station right — public/js/util.js:49; public/css/app.css:79-85
- [ ] S163. On computers the station element moves to the big right side, on phones into the home screen; crossing the limit redraws it — public/js/station.js:444-455
- [ ] S164. Header: brand, "Install app" (when possible), DE | EN — public/index.html:51-55
- [ ] S165. "Your trip is running / Open trip" bar on home while a trip runs — public/index.html:56; public/js/main.js:274
- [ ] S166. Trip screen on phones has back and share buttons floating on the map — public/index.html:44; public/css/app.css:265-266
- [ ] S167. Assertive hidden live region `say` for announcements — public/index.html:39
- [ ] S168. Double-tap guard: taps within 350 ms after a screen change are swallowed — public/js/views.js:158
- [ ] S169. After typing, the page is scrolled back to the top (iPhone keyboard gap) — public/js/main.js:212
- [ ] S170. iOS installed app uses 100vh, elsewhere 100dvh — public/css/app.css:62-63
- [ ] S171. ?demo loads the simulator module — public/js/main.js:279-280
- [ ] S172. Results, chosen trip and question survive a reload in the same tab for 10 minutes; older: only the question — public/js/main.js:137-155
- [ ] S173. Symbols are inline SVG (no emoji), aria-hidden, filled from data-icon / data-size (default 24) — public/js/icons.js:42-47
- [ ] S174. Vibration only after a first tap, never throws — public/js/util.js:52-55
- [ ] S175. Storage never throws (private mode) — public/js/util.js:58-62
- [ ] S176. All times shown in Europe/Berlin, 24 h, also in English; day label empty today, "tomorrow", else short date — public/js/util.js:16,32-38
- [ ] S177. Text from outside is escaped before it goes into HTML — public/js/util.js:12-13
- [ ] S178. Every page time uses the page clock (demo can shift it), except load ages — public/js/clock.js:6; public/js/station.js:320

## Languages
- [ ] S179. German first, English by switch; saved in localStorage `lang`; the browser language is not used — public/js/i18n.js:865-871
- [ ] S180. Switching redraws everything at once without a new search (both summaries are there) and sets <html lang> — public/js/i18n.js:888-906; public/js/main.js:195-203
- [ ] S181. Station after a switch: frame rebuilt, same data — public/js/station.js:442; public/js/home.js:65
- [ ] S182. 540 keys in each language, the same set in both (i18n.js + text-home/-trip/-live.js); missing key falls back to English, then the key itself — public/js/i18n.js:863,881-885
- [ ] S183. Plurals by function (1 / other); {placeholders} left as they are if no value — public/js/i18n.js:14,884
- [ ] S184. Static page texts by data-i18n, -html, -ph, -aria; DE/EN buttons carry aria-pressed — public/js/i18n.js:888-895
- [ ] S185. Dates: de-DE or en-GB — public/js/i18n.js:878

## Install and offline
- [ ] S186. Service worker registered after load; failure is ignored — public/js/pwa.js:17-19
- [ ] S187. "Install app" button: hidden if installed; appears on beforeinstallprompt (Android, Chrome, Edge) and always on iOS — public/js/pwa.js:22-32
- [ ] S188. Click opens the browser's prompt; after an answer (also "no") the button disappears — public/js/pwa.js:34-39
- [ ] S189. iOS gets instructions: Safari "Share at the bottom", other browsers "address bar, iOS 16.4+"; iPads that call themselves Mac are recognised — public/js/pwa.js:12-14,41
- [ ] S190. Manifest: name TrainAsk, id/start/scope "/", standalone, portrait, icons 192, 512 and maskable 512, categories travel, navigation — public/manifest.webmanifest:2-18
- [ ] S191. Offline copy: network first for every GET of our own site, copy only used when the network fails, unknown addresses fall back to "/" — public/sw.js:39-54
- [ ] S192. /api/ is never saved or touched, nor are other sites (map, fonts, Leaflet) — public/sw.js:41
- [ ] S193. All page files are saved at install (cache `trainask-v34`); old caches deleted; new worker takes over at once (skipWaiting, claim) — public/sw.js:7-28
- [ ] S194. One missing file in the list makes the whole pre-save fail silently: new build must generate the list — public/sw.js:19
- [ ] S195. On activation all notifications still showing are closed (older versions kept one up) — public/sw.js:26-27
- [ ] S196. Tapping a notification focuses the open app or opens its url / "/" — public/sw.js:31-37

## Looks like a bug, is on purpose
- [ ] S197. Only 1–2 minutes late is not red: red for each minute would hide real trouble — public/js/util.js:74
- [ ] S198. After a platform change the train stands at the live platform, and the planned platform stays in the list as a free one — src/station.js:86; public/js/station.js:88
- [ ] S199. Delays 1–2 min still count as "on time" in the percentage — public/js/station.js:201
- [ ] S200. Cancelled lanes are clickable only if another train follows (cursor default) — public/js/station.js:156,468; public/css/station.css:142
- [ ] S201. `left`/`guest` exist so that coming home needs no request — public/js/station.js:376
- [ ] S202. Glass over moving trains is a plain translucent colour, no live blur; only transform and opacity move — public/css/station.css:1-2
- [ ] S203. The station's rail kind excludes U-Bahn (it is under Bus & tram) — src/station.js:23-26
- [ ] S204. "Wrong station" is never shown: an unclear name is an error — src/station.js:12
