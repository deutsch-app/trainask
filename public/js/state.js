// Everything the page needs to remember, in one place.

export const state = {
  // you
  pos: null,            // { lat, lon } from GPS
  mySpeed: null,        // walking speed, metres per second, smoothed (for the pace advice)
  moveSpeed: null,      // any speed incl. trains, m/s
  accuracy: null,       // GPS accuracy in metres
  lastFix: null,        // last GPS fix { lat, lon, t }
  fixes: [],            // your trail: up to 30 fixes 10 s apart { lat, lon, t, speed, accuracy } – to recognise the train you're in

  // the search
  lastText: "",         // the question as typed
  prefer: null,         // "fastest" | "fewest_changes" | null (buttons)
  dticket: false,       // Deutschlandticket button
  moreTime: false,      // "More time" button: longer changes, slower paces, never told to run
  aiKey: null,          // your own Groq key (about.js)
  picks: {},            // places chosen for it { fromPick, toPick }, or a typed start { fromText }
  lastUnderstood: null, // what the server understood
  lastQuery: null,      // places + time, used for live updates

  // the results
  trips: [],            // connections
  cancelled: [],        // cancelled departures between them, shown in the list
  here: null,           // a departure that may still stand at your stop (ahead.js)
  walk: null,           // minutes on foot, if that is faster than the first connection
  sel: 0,               // which connection is shown

  // the trip you're on
  live: false,          // "Start trip" was pressed
  run: null,            // the trip you're on: { trips, sel, lastQuery }. Searching for something else doesn't touch it
  arrived: false,       // you reached the destination
  promise: null,        // the trip as you started it: { start, planned } – what "3 min earlier than planned" is measured against
  reached: "",          // arrival at your last stop, measured by GPS
  norun: false,         // "I can't run", for this trip only
  tryRun: null,         // the ride you want to run for although it looks impossible
  spot: null,           // the ride whose boarding place you've reached
  alt: null,            // another way, already loaded: { trips, query } | { loading: true } | { error }
};

/** The connection on screen. */
export const currentTrip = () => state.trips[state.sel];

/** The trip you're on (it may differ from the one on screen). */
export const liveTrip = () => (state.live ? state.run?.trips[state.run.sel] : null);
