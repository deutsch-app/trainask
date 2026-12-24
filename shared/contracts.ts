// What page and server send each other. Source of truth: src/routing.js (toLeg, toTrip) and the handlers of each route.
// Frozen: changes only by the foundation department, because every other department builds on it.
// Fields the page adds to a trip by itself are marked "page:".

export type Lang = "de" | "en";
export type Both<T> = Record<Lang, T>;

/** ISO time, always with a zone: "2026-12-24T18:52:00Z". */
export type Iso = string;
export type Pos = [lat: number, lon: number];
export interface Here { lat: number; lon: number }

// ---- places ----
export type PlaceKind = "station" | "address" | "place" | "gps";
/** place: "lat,lon" or a stop id. */
export interface Place { name: string; kind: PlaceKind; place: string }
/** A place in the answer: with "Did you mean …". place is null while it isn't known. */
export interface FoundPlace { name: string; kind: PlaceKind; place: string | null; options?: Place[]; unknown?: boolean; searched?: string }
/** Only what planning needs. */
export interface End { name: string; place: string }

// ---- trips ----
export type RailMode = "HIGHSPEED_RAIL" | "LONG_DISTANCE" | "NIGHT_RAIL" | "REGIONAL_FAST_RAIL" | "REGIONAL_RAIL" | "SUBURBAN" | "RAIL";
/** The planner may send others too (cable cars …): the page shows those as a train. */
export type RideMode = RailMode | "SUBWAY" | "TRAM" | "BUS" | "COACH" | "FERRY" | "OTHER";
export type Mode = RideMode | "WALK";

export interface Stop { name: string; time: Iso; planned?: Iso; pos: Pos | null; track: string; cancelled: boolean }
export interface Step { dir: string; street: string; meters: number; fromLevel: number | null; toLevel: number | null }
export interface Alert { title: string; text: string }
export type CancelReason = "trip" | "from" | "to" | null;
/** This train is divided on the way: `at` that stop, your part goes `to`, the rest to `others`. */
export interface Split { at: string; to: string; others: string[] }

interface LegBase {
  tripId: string;                    // "" for walks
  line: string;
  number: string;                    // train number, also on the platform display ("" = none)
  headsign: string;
  direction: string;                 // same line, same way
  from: string;
  to: string;                        // the planner says "START"/"END" for the ends of a trip: see tidyTrip()
  fromStopId: string;
  toStopId: string;
  fromPos: Pos | null;
  toPos: Pos | null;
  fromLevel: number | null;          // 0 street, -1 underground
  toLevel: number | null;
  dep: Iso;                          // live …
  depPlanned: Iso;                   // … and by the timetable
  arr: Iso;
  arrPlanned: Iso;
  track: string;
  trackPlanned: string;
  toTrack: string;
  realTime: boolean;
  cancelled: boolean;
  cancelReason: CancelReason;
  alerts: Alert[];
  minutes: number;
  meters: number;
  path: Pos[];
  stops: Stop[];
  steps: Step[];
}
export interface Walk extends LegBase { mode: "WALK" }
export interface Ride extends LegBase {
  mode: RideMode;
  noDticket?: true;                  // a bus with its own fare
  split?: Split;                     // page: from /api/split
  last?: string;                     // page: its last stop with the town, for "towards …" (tidyTrip)
  measured?: number;                 // page: minutes late in all, measured by your phone
  risk?: boolean;                    // page: this change only breaks because of the measured delay
}
export type Leg = Ride | Walk;

/** A vehicle by name, as it appears in several answers. */
export interface Named { tripId: string; line: string; number: string; mode: RideMode; headsign: string }

/** You may still catch the ride you missed further on. `with`: tripId of the ride that takes you there. */
export interface Chance extends Omit<Named, "number"> {
  number?: string;
  with: string; stop: string; stopId: string; goalId: string; track: string;
  dep: Iso; depPlanned: Iso; live: boolean; spare: number; end: Iso;
  gone?: number;                     // page: looks in a row that said "gone"
  off?: boolean;                     // page: no longer possible
}
export interface Trip {
  start: Iso; end: Iso; minutes: number; transfers: number;
  legs: Leg[];
  cancelled?: boolean;               // not sent by /api/switch: ask isCancelled()
  checked?: boolean;                 // every ride ahead was looked up
  vsTarget?: number;                 // "arrive by": minutes early (-) or late (+)
  chance?: Chance;
}

export type Prefer = "fastest" | "fewest_changes" | "no_highspeed";
/** What a trip was planned with; sent again for live updates. */
export interface Query { from: End; to: End; time: Iso | null; arriveBy: boolean; prefer: Prefer | null; dticket: boolean; head?: Ride[] }
export type Ignored = "via" | "last" | "back";
export interface Understood {
  from: FoundPlace | null; to: FoundPlace | null;
  time: Iso | null; arriveBy: boolean; prefer: Prefer | null; dticket: boolean;
  lateOk?: number | null; early?: number | null;
  ignored?: Ignored[];               // wishes we can't plan
  leftOut?: string;                  // a word nobody knows
}

// ---- departures: four shapes that look alike but aren't ----
export interface Departure extends Named { dep: Iso; planned: Iso; realTime: boolean; cancelled: boolean; track: string; stopId: string; stop: string }
/** May still stand at your stop (/api/ahead). end: arrival with it, null = not known. */
export interface HereDeparture extends Named { dep: Iso; planned: Iso; realTime: boolean; track: string; stopId: string; stop: string; end: Iso | null }
export interface CancelledDeparture extends Named { planned: Iso; stop: string; track: string; cancelled: true }
export interface StationTrain extends Named {
  arr: Iso | null; arrPlanned: Iso | null; dep: Iso; planned: Iso; realTime: boolean; cancelled: boolean;
  track: string; section: string; trackPlanned: string;
  starts: boolean; ends: boolean; from: string; last: string; stopId: string;
}

// ---- requests and answers ----
/** Added to every request by app/api.ts. */
export interface Always { lang: Lang; moreTime?: true }

export interface Picks { fromPick?: Place; toPick?: Place; fromText?: string; toText?: string; trip?: number }
export interface AskBody extends Picks { text: string; dticket?: boolean; prefer?: Prefer | null; lat?: number; lon?: number; aiKey?: string }
export interface Choice { from: string | null; to: string }
export interface AboutAI { noAI?: true; keyRefused?: true }
export interface AskTrips extends AboutAI {
  understood: Understood; query: Query; from: string; to: string;
  trips: Trip[]; cancelledDepartures: CancelledDeparture[];
  walk: number | null;               // minutes, if walking is faster than the first connection
  answer: string | null; answers: Both<string | null>;
  ai: boolean;
}
/** The question names several trips. two: only two places, and nothing says which is the start. */
export interface AskChoose extends AboutAI { choose: Choice[]; two: boolean }
export type AskAnswer = AskTrips | AskChoose;

/** Any answer that isn't 200. 400: the question, 429: too many, 502: our trouble. */
export interface Problem extends AboutAI { error: string; understood?: Understood | null; needStart?: true; needTo?: true; justWalk?: number }

export interface KeyBody { aiKey: string }
export interface KeyAnswer { key: "ok" | "refused" | "unknown" }

export interface RefreshBody { from: End; to: End; time?: Iso | null; arriveBy?: boolean; prefer?: Prefer | null; dticket?: boolean; show?: 1 | 2 | 3 | 4 | 5; gone?: false }
export interface RefreshAnswer { trips: Trip[]; cancelledDepartures: CancelledDeparture[]; checked: Iso }

export type AtStop = { stopId: string } | Here;
export type DeparturesBody = AtStop;
export interface DeparturesAnswer { stop: string; departures: Departure[] }

export interface SwitchBody { tripId: string; stopId: string; dep?: Iso; to: End; prefer?: Prefer | null; dticket?: boolean }
export interface SwitchAnswer { trips: Trip[]; answer: string | null; answers: Both<string>; query: Query }

export interface StatusRide { tripId: string; fromStopId: string; toStopId: string; depPlanned?: Iso }
export interface StatusFound {
  tripId: string; found: true; cancelled: boolean; cancelReason: CancelReason; realTime: boolean;
  dep: Iso; depPlanned: Iso; arr: Iso; arrPlanned: Iso; track: string; trackPlanned: string; toTrack: string; stops: Stop[];
}
export interface StatusMissing { tripId: string; found: false }
export type RideStatus = StatusFound | StatusMissing;
export interface StatusBody { rides: StatusRide[] }
export interface StatusAnswer { rides: RideStatus[]; checked: Iso }

export type StationKind = "rail" | "road";
export type StationAsk = AtStop | { name: string };
export type StationBody = StationAsk & { kind: StationKind };
export interface StationAnswer { id: string; stop: string; place: string; kind: StationKind; checked: Iso; platforms: string[]; trains: StationTrain[] }

/** lat/lon are missing for the big stations the server knows by heart. */
export interface StopHint { name: string; lat?: number; lon?: number; rail: boolean; km?: number }
export interface SuggestBody { text?: string; lat?: number; lon?: number }
export interface SuggestAnswer { stops: StopHint[] }

export interface SpotsBody { text: string; lat?: number; lon?: number }
/** marks: [start, end] in the text. read: the name without mistakes. */
export interface SpotsAnswer { marks: [number, number][]; read: string | null }

/** One reading of your position; the trail that recognises your train. t: ms */
export interface Fix extends Here { t: number; speed: number | null; accuracy: number }
export interface DetectBody { fixes: Fix[]; prefer?: string[] }
export interface Candidate {
  tripId: string; line: string; mode: RideMode; headsign: string; score: number; meters: number;
  stopId: string; stop: string; planned: Iso; next: { name: string; time: Iso }; delay: number | null;
}
export interface DetectAnswer { sure: boolean; candidates: Candidate[] }

export interface VehicleBody { tripId: string }
export interface VehicleStop { name: string; pos: Pos | null; arr: Iso; dep: Iso; track: string }
export interface VehiclePlace { status: "before" | "at" | "moving" | "done"; pos: Pos | null; prev: number | null; next: number | null }
export interface VehicleAnswer extends VehiclePlace { line: string; mode: RideMode; headsign: string; realTime: boolean; delay: number | null; now: Iso; stops: VehicleStop[]; path: Pos[] }

/** rest: minutes from getting off to the destination, null = not known. */
export interface AheadGoal { stopId: string; rest: number | null }
export interface AheadBody { stopId: string; missed?: string; goals: AheadGoal[]; end: Iso; skip?: string[]; walk?: number; to: End; prefer?: Prefer | null; dticket?: boolean }
export interface AheadAnswer { way: Trip | null; here: HereDeparture[] }

export interface SplitBody { tripId: string; fromStopId: string; toStopId: string; toName: string; depPlanned: Iso; mode: RideMode }
export interface SplitAnswer { split: Split | null }

export interface ConfigAnswer { cartoKey: string }

/** All POST routes: what goes in, what comes back. */
export interface Api {
  "/api/ask": { body: AskBody; answer: AskAnswer };
  "/api/key": { body: KeyBody; answer: KeyAnswer };
  "/api/refresh": { body: RefreshBody; answer: RefreshAnswer };
  "/api/departures": { body: DeparturesBody; answer: DeparturesAnswer };
  "/api/switch": { body: SwitchBody; answer: SwitchAnswer };
  "/api/status": { body: StatusBody; answer: StatusAnswer };
  "/api/detect": { body: DetectBody; answer: DetectAnswer };
  "/api/station": { body: StationBody; answer: StationAnswer };
  "/api/suggest": { body: SuggestBody; answer: SuggestAnswer };
  "/api/spots": { body: SpotsBody; answer: SpotsAnswer };
  "/api/split": { body: SplitBody; answer: SplitAnswer };
  "/api/ahead": { body: AheadBody; answer: AheadAnswer };
  "/api/vehicle": { body: VehicleBody; answer: VehicleAnswer };
}
export type Route = keyof Api;
