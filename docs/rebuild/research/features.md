# What other transport apps do, and what TrainAsk could add

Research, 24 December 2026. Nothing here is built. "Checked" means seen in a real answer or the official definition that day. "Not confirmed" means exactly that.

## In short

- Travellers complain most about wrong or late information, missed changes and having to find another way themselves. TrainAsk already covers much of that (30-second check, plan B, catch the ride you missed).
- Two of the best ideas close gaps the app admits today: it says it can't search the **last connection** or a **place on the way (via)**.
- **Clear this first:** Transitous asks apps to talk to them before going above about 720 requests in 24 hours [1]. Our live check runs every 30 s: by our own sum, one person on one train for an hour can cause about 120 requests, so about six such hours reach the mark. Ask the Transitous team, or plan an own MOTIS server, before adding features that ask more.

## 1. What others do that TrainAsk doesn't

| App | What it has | Sources |
|---|---|---|
| DB Navigator | Several saved trips, tickets, sharing by QR code, coach order for long-distance trains, trains on a map | [2] [3] |
| Citymapper | Best part of the train to board, best exit, network maps offline, bikes and scooters in the route | [4] [5] |
| Transit (GO) | Riders share the vehicle's position and report crowding | [6] [7] |
| Google Maps | How full it will probably be, from users' reports and past data | [8] |
| Moovit | Crowding and punctuality from users; many complaints about adverts and subscriptions | [9] [10] |
| SBB Mobile | Tickets by swipe, seat choice, station parking; a trip companion on the lock screen is being tested | [11] |
| Öffi | Free, open source, compass arrow to the stop, calendar entry; Android only | [12] |
| Railwise, Bahn-Vorhersage | How reliable a train or a change usually is | [12] [13] |
| VBB, bahnhof.de | Broken lifts; VBB also plans around them | [14] [15] |
| Träwelling | Check-ins, friends, points, travel log | [16] |
| Bahn.Expert | Departures and train details for experts; its public interface is closed | [17] |

**What travellers complain about**

- *Wrong live data:* a train shown on time that was cancelled, a train on another platform than shown (press comment, DB Navigator) [18].
- *No help after a disruption:* late or partial information, finding the alternative yourself (ADAC test) [19]. A Citymapper reviewer says the same about missed trains [4].
- *Missed changes:* the VCD lists connecting trains that don't wait [20].
- *Accessibility:* in ADAC's test of 20 local apps only 7 let you set lifts, stairs and escalators one by one. Settings are hard to find; three quarters of the riders asked didn't know them [21].
- *Tickets and offline:* fear of an empty battery or no network with a phone-only ticket [2].

Limits: we saw few single store reviews and no large forum threads; the SBB page itself was blocked, so that row relies on a news article.

## 2. The ten best ideas, best first

Effort: S = up to about a day, M = a few days, L = a week or more, for one developer (a rough guess).

**1. The last way home. Effort S**
- *Sees:* types "last train home" and gets the last connection of the night, with "after this, nothing until 04:32". On an evening trip, one quiet line: "Last connection today: 00:12".
- *Data:* Transitous, search by arrival time. Checked: it works for Germany.
- *Risk:* on weekends trains run all night (Darmstadt–Frankfurt did in our check), so "last" must mean "before a long gap", or say that trains run all night.

**2. A place on the way. Effort S**
- *Sees:* "Darmstadt to Cologne via Koblenz" simply works. No new button.
- *Data:* Transitous `via`: up to 2 stops, with a minimum stay. Checked: accepted for Koblenz, and the routes changed to the Mainz line.
- *Risk:* stops only, not shops or addresses: use the nearest station and say so.

**3. Avoid stairs. Effort M**
- *Sees:* one switch, "Avoid stairs", for wheelchair, pram or suitcase. Each change says "step-free, 6 min", "stairs" or "not known".
- *Data:* Transitous foot paths from OpenStreetMap, with stairs and lifts. Checked: works for single foot paths.
- *Risk, important:* do **not** switch the whole search to the wheelchair profile. In our test Darmstadt–Cologne then became coach trips through Paris, and every ride in a normal search was marked "not accessible", so that field is no use here. Search normally, then check each change. No path found means "not known", never "impossible". One extra request per change: only when the switch is on.

**4. Keep a trip for later. Effort S**
- *Sees:* "Keep" on a connection. It waits on the first screen until it is over and opens without internet, marked "as of 18:40".
- *Data:* none new; stored on the phone, as the running trip already is.
- *Risk:* old times look current: always show their age, reload when opened. Three trips at most, or it gets cluttered.

**5. The way back. Effort S**
- *Sees:* after a search, a small "Way back" that swaps start and destination and asks only when. "There and back" stops being an apology.
- *Data:* Transitous, one normal search, only when tapped.
- *Risk:* hardly any.

**6. What you may do now. Effort S**
- *Sees:* when the last connection fails at night: "You may be allowed a taxi, up to €120", with the conditions and "keep the receipt". Extends the money-back page, no message.
- *Data:* rules from the Verbraucherzentrale [22]; delays we already have.
- *Risk:* wrong advice costs money. Deutschlandticket holders generally can't claim back an ICE after a 20-minute delay, only in the late-evening and night cases. Careful wording, link to the source, check the rules twice a year.

**7. Share a trip that stays live. Effort M**
- *Sees:* "Share arrival" can also send a link. The other person sees the arrival time move, without an app or account.
- *Data:* Transitous, by the ride's id. The trip sits in the part of the link after `#`, which browsers don't send to the server; no position is shared.
- *Risk:* the live check still asks our server about the rides; ids can change overnight; each viewer adds requests (the 20-second cache helps). Today's share deliberately has no link, so this is the owner's decision.

**8. Lift out of order. Effort M, after idea 3**
- *Sees:* "The lift to platform 7 is out of order", only with "Avoid stairs" on and only for lifts on the way.
- *Data:* DB's FaSta gives state and position of lifts and escalators at German stations (CC BY 4.0 in a 2021 third-party listing) [23]. DB's newer OpenStation also has lift data in the SIRI format, according to its team's talk [24].
- *Not confirmed:* price, limits and today's terms; DB's developer site was down. A key is needed, and the owner has to register. City U-Bahn lifts are probably missing.

**9. Does this change usually work? Effort L**
- *Sees:* at tight changes only: "Usually works" or "Often missed". Words, no percentages.
- *Data:* a free archive of DB delays and cancellations, CC BY 4.0, all stations since November 2025, monthly files [25]. Bahn-Vorhersage publishes data and models too, but its interface isn't open [13].
- *Risk:* a private project with gaps (July and December 2026); trains only; station numbers must be matched to Transitous. Prepare a small table once a month, not per search. Show nothing when there are too few cases.

**10. A bike for the last stretch. Effort M**
- *Sees:* one line when it saves a lot, for example when the last bus is gone: "Bike from the station: 9 min instead of 40 on foot. 4 available".
- *Data:* Transitous includes free rental feeds for many German cities, among them Call a Bike, nextbike in Berlin and Leipzig, and Dott [26]. The feed list was checked, not live numbers.
- *Risk:* gaps between cities, prices unknown, booking needs the provider's app. Bikes only, never adverts.

**Under the hood, no new screen:** one Transitous search can return the next rides for each part of the trip (`numLegAlternatives`; checked, it does for German rides). This might replace some of the separate plan B requests, which helps with the request limit.

**Suggested order:** 1, 2, 5 (small, known gaps), then 4 and 6, then 3 with 8. Decide 7, 9 and 10 after talking to Transitous.

## 3. Ideas to reject, and why

- **How full is it?** The Transitous interface has no such field, and we found no free live source for all of Germany. VBB has published counts, but only for its region.
- **Where to board for the exit.** Loved in Citymapper, which collected it by hand [5]. For Germany we found only an old open list for Berlin [27]; the proposed OpenStreetMap tag has 0 to 16 uses worldwide. A wrong hint is worse than none.
- **Coach order.** We found only unofficial ways into DB's data; those can break or be blocked.
- **Taking a bicycle on the train.** The field was "no" for every ride we checked, even regional trains: not usable.
- **Selling tickets or showing prices.** The fare fields came back empty; selling needs contracts, accounts and payment.
- **Reports from riders, points, friends, check-ins.** Need accounts or many users, collect data, add clutter. Träwelling does this well.
- **More notifications, lock-screen or line alerts.** Against the owner's rule of two.
- **Weather, calories, adverts, taxi offers, news.** Clutter; doesn't help anyone arrive.
- **Our own offline timetable for Germany.** Too large for a web app, and without live data it would mislead. Idea 4 covers the real need.

## Sources

[1] transitous.org/api · [2] apps.apple.com/DE/app/id343555245 · [3] bahn.de/service/fahrplaene/wagenreihung (search extract) · [4] apps.apple.com/DE/app/id469463298 · [5] content.citymapper.com/news/726/where-to-get-on-the-train
[6] help.transitapp.com/article/91-what-is-go-crowdsourcing · [7] masstransitmag.com/home/press-release/21160934 (search extract) · [8] support.google.com/transitpartners/answer/9551309 (search extract) · [9] trustpilot.com/review/moovit.com (search extract) · [10] kimola.com, Moovit app store report (search extract)
[11] thelocal.ch/20261029/how-to-make-the-most-of-the-new-features-on-sbbs-transport-app · [12] pcwelt.de/article/2423818 · [13] bahnvorhersage.de · [14] vbb.de/barrierefrei-unterwegs/aufzuege (search extract) · [15] bahnhof.de/entdecken/aufzugs-push (search extract)
[16] help.traewelling.de/en/faq (search extract) · [17] github.com/marudor/Bahn.expert (search extract) · [18] pcwelt.de/article/3220148 · [19] adac.de/reise-freizeit/ratgeber/tests/qualitaetscheck-deutsche-bahn (search extract) · [20] hessen.vcd.org, VCD Schwarzbuch, July 2026 (search extract)
[21] adac.de/reise-freizeit/ratgeber/tests/barrierefreiheit-oepnv-apps-test · [22] verbraucherzentrale.de/node/12080 · [23] api.apis.guru/v2/specs/deutschebahn.com:fasta/2.1.json · [24] fosdem.org/schedule/event/WQS9YL-openstation (subtitles of the talk) · [25] github.com/piebro/deutsche-bahn-data
[26] github.com/public-transport/transitous, feeds/de.json · [27] npmjs.com/package/vbb-change-positions · MOTIS definition: github.com/motis-project/motis, openapi.yaml · Tag use: taginfo.openstreetmap.org
"Search extract" means we read only what the search showed, not the page itself.
