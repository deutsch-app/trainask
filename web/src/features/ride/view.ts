// What the live screen draws, as facts: no HTML, no colours, nothing left to decide. The engine makes a new view every second
// and only publishes it when something in it changed. Rides in here already carry the delay your phone measured.

import type { Candidate, Iso, Pos, Ride, Split, Trip } from "../../../../shared/contracts.ts";
import type { Vars } from "../../core/i18n/text.ts";
import type { TextKey } from "../../core/i18n/index.ts";
import type { ChangePace } from "../../core/pace.ts";
import type { VehicleIcon } from "../../core/transport.ts";

/** A text in the language of the page: <T {...say} />. */
export interface Say { k: TextKey; v?: Vars }
/** min: n whole minutes left | now: under a minute | at: more than an hour, show the clock time */
export type Until = { is: "min"; n: number } | { is: "now" } | { is: "at"; at: Iso };

/** The other way on. ride: the first train of it that is new to you. */
export type OtherView = { is: "loading" } | { is: "none"; why: Say | string | null } | { is: "way"; ride: Ride; end: Iso };
/** What the other way costs you, first and big. null: not known yet, then only the reason is shown (big). */
export type Cost = { is: "arrives"; at: Iso } | { is: "later"; n: number; much: boolean } | null;

/** "Catch it": the runner on the board. */
export interface RunView {
  key: string; i: number; calm: boolean;
  verdict: "" | "ok" | "slow" | "go" | "away";
  /** the position is too rough for a speed */
  vague: boolean;
  meters: number; secs: number;
  /** seconds you're short; null = no sensible number ("Faster!") */
  gap: number | null;
  kmh: number; you: number | null;
  /** 0..1 of the way: where you are, and where you'd have to be */
  done: number; due: number;
  /** where to: "platform 3" or the stop. sign: "3", or "" */
  place: string; sign: string; norun: boolean;
}
/** The line below "minutes until it leaves" on the way to the stop. */
export type WayLine =
  | { is: "stop"; stop: string }                                             // nothing more is known
  | { is: "noGps" }                                                          // underground: "No GPS: go to platform 3"
  | { is: "place" }                                                          // position too rough: only the platform
  | { is: "toGo"; meters: number; stop: string }                             // still in a bus or car
  | { is: "pace"; i: number; meters: number; stop: string };                 // PACES[i]; from 2 on as a warning
/** Waiting: are you in the right place? ahead: "Platform 6, 250 m ahead" (meters null: only the place). */
export type SpotLine = { is: "ahead"; meters: number | null } | { is: "getOn" } | { is: "road"; to: string } | { is: "rail" };

/** What the app isn't sure about while you're riding. ask: "Are you on the X?" (yes: "aboard", no: "missed"); doubt: yes "aboard", no: openAid("which") */
export type Question = { is: "offRoute" } | { is: "doubt"; stop: string | null } | { is: "ask" } | null;
/** The change that comes next. minutes: to change; meters: to 10 m. risk: it only breaks because of the measured delay. */
export interface ChangeView { ride: Ride; pace: ChangePace; minutes: number; meters: number; risk: boolean }
/** "In Y maybe still the 8 at hh:mm" */
export interface ChanceView { line: string; mode: Ride["mode"]; stop: string; dep: Iso; live: boolean }

/** One member per board. `ride` is the vehicle in the top line, with its time (departure before, arrival during the ride). */
export type Board =
  | { board: "leave"; ride: Ride; until: Until; walk: { stop: string; minutes: number } }   // still at home
  | { board: "heading"; ride: Ride; until: Until; way: WayLine }
  | { board: "run"; ride: Ride; run: RunView }
  /** can't be made any more; needsRun: only by running, and you can't. canTry: "I'll try anyway" */
  | { board: "calm"; ride: Ride; needsRun: boolean; cost: Cost; other: OtherView; canTry: boolean }
  | { board: "waiting"; ride: Ride; until: Until; spot: SpotLine; split: Split | null }
  /** leaving: it should be going already, so "I'm on board" too */
  | { board: "moved"; ride: Ride; until: Until; from: string; to: string; leaving: boolean }
  | { board: "boarding"; ride: Ride }
  /** late: minutes; 0 = "it may still be there" */
  | { board: "ask"; ride: Ride; late: number }
  | { board: "waits"; ride: Ride }
  /** stops: until you get off; of: all of this ride. next: only if it isn't your stop */
  | { board: "onboard"; ride: Ride; stops: number; of: number; minutes: number; question: Question; next: { name: string; time: Iso } | null; split: Split | null; chance: ChanceView | null }
  | { board: "ready"; ride: Ride; minutes: number; question: Question; pressStop: boolean; split: Split | null; change: ChangeView | null; chance: ChanceView | null }
  /** trouble: what is wrong with the next ride, else then: the next ride, else you're nearly there */
  | { board: "alight"; ride: Ride; minutes: number; question: Question; pressStop: boolean; trouble: Say | null; then: Ride | null; chance: ChanceView | null }
  /** stay: the ride you're in; first: the ride you still have to take */
  | { board: "broken"; ride: Ride; why: Say; stay: Ride | null; first: Ride | null; cost: Cost; other: OtherView }
  | { board: "missed"; ride: Ride; early: boolean; cost: Cost; other: OtherView }
  /** "Catch up with the 8?" bus: what to take; safe: the ride after it, end: arrival with that; wait: the next one from here ("take") */
  | { board: "catchUp"; ride: Ride; bus: Ride; chance: ChanceView; safe: Ride; end: Iso; wait: Ride | null }
  /** "Is the 8 still there?" yes: "caught", no: "notthere". coming: live, and it leaves in more than a minute. inside: you may still be in this one. other: only if the safe ride broke */
  | { board: "look"; ride: LookedFor; coming: boolean; inside: Ride | null; safe: Ride; end: Iso; other: OtherView | null }
  | { board: "past"; ride: Ride; cost: Cost; other: OtherView }
  | { board: "lastWalk"; to: string; minutes: number; meters: number }
  | { board: "arrived"; to: string; planned: Iso; end: Iso; later: number; minutes: number; stations: number; changes: number; claim: boolean };
/** The vehicle you may still catch: all we know of it. */
export type LookedFor = Pick<Ride, "tripId" | "line" | "mode" | "headsign" | "dep" | "depPlanned" | "track"> & { live: boolean };
/** ringing: "Wake me" repeats, so every board gets "I'm awake". */
export type BoardView = Board & { ringing: boolean };
export type BoardName = Board["board"];
export type BoardOf<N extends BoardName> = Extract<Board, { board: N }> & { ringing: boolean };

/** "You're on the S3 · no GPS" and below when the live data was looked at. Finished texts. */
export interface SenseView { icon: VehicleIcon | "run" | "still" | "pin"; text: string; how: string; checked: string }
/** "After that" */
export type NextView = { is: "ride"; ride: Ride; stops: number } | { is: "change"; ride: Ride } | { is: "walk"; title: string; sub: string };
/** "If you miss it: …" command: what a tap sends. later: minutes; way: instead of `later`, the ride it catches up with. */
export interface BackupView { command: "backup" | "take" | "ahead"; ride: Ride; later: number; way: ChanceView | null }
/** The dark screen in your pocket: finished texts. */
export interface PocketView { big: string; sub: string; mood: "" | "ready" | "off" | "track" | "bad" }

export interface LiveView {
  board: BoardView;
  /** the train to draw on the platform track (it leaves within 20 min or just did); null: no track */
  rail: Ride | null;
  /** null: nothing to say (you've arrived) */
  sense: SenseView | null;
  next: NextView | null;
  backup: BackupView | null;
  /** "Don't miss this one: the next connection only leaves at …" */
  last: Iso | null;
  /** null: nothing to show, pocket mode has to close */
  pocket: PocketView | null;
  /** the trip with the measured delay: for sharing, the help sheet, "After that". The timeline shows liveTrip(). */
  trip: Trip;
  /** for the timeline: the step you're at; legs.length when all is over */
  current: number;
  riding: boolean;
  /** the last ride is over: no bar, no switches, no "On a different one?" */
  over: boolean;
  /** in a tunnel: where the train should be now */
  guess: Pos | null;
}
/** Vehicles you seem to be in instead of yours (sure, best first). n counts up with every look that found something. */
export interface OtherVehicle { n: number; list: Candidate[] }
