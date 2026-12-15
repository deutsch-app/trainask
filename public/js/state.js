// Everything the page needs to remember, in one place.

export const state = {
  // you
  pos: null,            // { lat, lon } from GPS
  mySpeed: null,        // walking speed, metres per second, smoothed (for the pace coach)
  moveSpeed: null,      // any speed incl. trains, m/s (to tell "on board" from "on foot")
  accuracy: null,       // GPS accuracy in metres
  lastFix: null,        // last GPS fix { lat, lon, t }

  // the search
  lastText: "",         // the question as typed
  prefer: null,         // "fastest" | "fewest_changes" | null (buttons)
  dticket: false,       // Deutschlandticket button
  picks: {},            // places chosen with "Did you mean…" { fromPick, toPick }
  lastUnderstood: null, // what the server understood
  lastQuery: null,      // places + time, used for live updates
  answers: null,        // the summary in both languages { de, en }

  // the results
  trips: [],            // connections
  sel: 0,               // which connection is shown
  activeLeg: null,      // which step is highlighted
};

/** The connection on screen. */
export const currentTrip = () => state.trips[state.sel];
