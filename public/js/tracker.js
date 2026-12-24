// "Where am I on my trip?" from GPS, the motion sensor and the timetable. Pure maths (no page, no AI), so it can be tested.
//
//   heading   – on your way to the next ride
//   atStop    – in the station zone, the ride hasn't left yet
//   boarding  – it should be leaving / have left and you're near it, but nothing proves you're on it
//   onboard   – you're riding (stays through tunnels, stops, red signals and delays)
//   alight    – your stop is next / now
//   missed    – it left without you: you said so, or you were clearly away from the stop, on foot, for a while.
//               In the station zone it's never decided for you (you may sit in a train that hasn't left): it asks.
//               With offRoute: you were on it, but got off before your stop.
//   done      – every ride is over
//
// While riding it also says: `lag`, how many minutes later than its live times the vehicle really is (GPS, null = not sure),
// `clear`, has it left the last stop before yours (null = GPS can't tell): before that nobody is told to get off,
// and `doubt`, { why: "skipped" | "early", stop }: it drove past a planned stop or runs early, so it may be another train.
//
// Trains are up to 400 m long, so "at the station" is a zone along the track, never one point.
// One GPS reading never decides anything: evidence has to last. A ride only ends when *you* moved away on foot (GPS and
// not just steps – people walk to the door of a train that waits outside the station), and a wrong end is taken back.

const ms = (iso) => Date.parse(iso);
const SEC = 1000, MIN = 60 * SEC;
const isWalk = (leg) => leg.mode === "WALK";
const M_PER_DEG = 111320;

function metersBetween(a, b) {
  const k = Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((b[1] - a[1]) * k, b[0] - a[0]) * M_PER_DEG;
}

/** Nearest spot on the piece a–b to point p: { off: metres away, f: 0..1 along the piece }. */
function toSegment(p, a, b) {
  const k = Math.cos((p[0] * Math.PI) / 180) * M_PER_DEG;
  const ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * M_PER_DEG;
  const dx = (b[1] - a[1]) * k, dy = (b[0] - a[0]) * M_PER_DEG, len2 = dx * dx + dy * dy;
  const f = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return { off: Math.hypot(ax + f * dx, ay + f * dy), f };
}

/** Shortest distance in metres from a point to a line through `path` ([lat, lon] points). */
export function metersToPath(point, path) {
  if (!path.length) return Infinity;
  if (path.length === 1) return metersBetween(point, path[0]);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, toSegment(point, path[i - 1], path[i]).off);
  return best;
}

/** While on board: the next stop (name + time) by the timetable, or null when the next stop is where you get off. */
export function nextStop(leg, now) {
  const s = leg.stops.find((x) => !x.cancelled && x.time && ms(x.time) > now);
  return s ? { name: s.name, time: s.time } : null;
}

// ---- how big things are, by kind of transport ----

/** How far from the stop's point you can be and still be "at" it (metres along the track). */
function zoneOf(mode) {
  if (mode === "BUS" || mode === "COACH") return 80;
  if (mode === "TRAM") return 120;
  if (mode === "SUBWAY") return 250;
  if (mode === "FERRY") return 200;
  return 450; // trains
}
/** How far past a stop's point you can be while the vehicle stands there: half its length and a blurred stop. */
const halfOf = (mode) => (["BUS", "COACH"].includes(mode) ? 30 : mode === "TRAM" ? 45 : mode === "SUBWAY" ? 80 : mode === "SUBURBAN" ? 130 : 220);
const isRoadMode = (mode) => ["BUS", "COACH", "TRAM"].includes(mode);

// ---- the line of a ride, measured once per leg ----

const shapes = new WeakMap();
function shapeOf(leg) {
  if (shapes.has(leg)) return shapes.get(leg);
  const stops = leg.stops || [];
  const line = leg.path?.length > 1 ? leg.path : [leg.fromPos, ...stops.map((s) => s.pos), leg.toPos].filter(Boolean);
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + metersBetween(line[i - 1], line[i]));
  const shape = { line, cum, total: cum[cum.length - 1] || 0, real: leg.path?.length > 1, before: null, marks: [] };

  // The front or back of a long train stands *before* the boarding point too: extend the line backwards.
  if (line.length > 1 && shape.total > 0) {
    let i = 1;
    while (i < line.length - 1 && cum[i] < 150) i++;
    const f = zoneOf(leg.mode) / Math.max(1, metersBetween(line[0], line[i]));
    shape.before = [line[0][0] - (line[i][0] - line[0][0]) * f, line[0][1] - (line[i][1] - line[0][1]) * f];
  }

  // where along the line, and when, each stop is
  let at = 0;
  shape.marks.push({ along: 0, t: ms(leg.dep) });
  stops.forEach((s, i) => {
    const t = ms(s.time);
    const guess = ((t - ms(leg.dep)) / Math.max(1, ms(leg.arr) - ms(leg.dep))) * shape.total;
    const along = s.pos && line.length > 1 ? project(shape, s.pos, Math.max(at, guess)).along : guess;
    at = Math.min(shape.total, Math.max(at, Number.isFinite(along) ? along : at));
    if (!s.cancelled && Number.isFinite(t)) shape.marks.push({ along: at, t, i });
  });
  shape.marks.push({ along: shape.total, t: ms(leg.arr) });
  shapes.set(leg, shape);
  return shape;
}

/** Where on the line you are: { off, along, slack }. `expected` picks the right spot when a line passes the same place twice. */
function project(shape, p, expected = null) {
  const { line, cum } = shape;
  if (line.length < 2) return { off: line.length ? metersBetween(p, line[0]) : Infinity, along: 0, slack: 0 };
  const hits = [];
  let min = Infinity;
  for (let i = 1; i < line.length; i++) {
    const { off, f } = toSegment(p, line[i - 1], line[i]);
    const len = cum[i] - cum[i - 1];
    min = Math.min(min, off);
    // a very long straight piece is usually a simplified curve: allow more there
    hits.push({ off, along: cum[i - 1] + f * len, slack: shape.real ? Math.min(400, Math.max(0, len - 500) * 0.1) : 1500 });
  }
  const near = hits.filter((h) => h.off <= min + 25);
  const hit = near.reduce(expected == null ? (a, b) => (b.off < a.off ? b : a) : (a, b) => (Math.abs(b.along - expected) < Math.abs(a.along - expected) ? b : a));
  return { ...hit, min }; // min: how far from the line at all, the fitting piece may be a little further
}

/** When the vehicle should be at `along` metres. */
function timeAt(shape, along) {
  const m = shape.marks;
  for (let i = 1; i < m.length; i++) {
    if (along <= m[i].along || i === m.length - 1) {
      const span = m[i].along - m[i - 1].along;
      return m[i - 1].t + (span > 0 ? Math.min(1, Math.max(0, (along - m[i - 1].along) / span)) : 0) * (m[i].t - m[i - 1].t);
    }
  }
  return m[0].t;
}

/** Where the vehicle should be at `now` (metres along the line). */
function alongAt(shape, now) {
  const m = shape.marks;
  if (now <= m[0].t) return 0;
  for (let i = 1; i < m.length; i++) {
    if (now < m[i].t) return m[i - 1].along + ((now - m[i - 1].t) / Math.max(1, m[i].t - m[i - 1].t)) * (m[i].along - m[i - 1].along);
  }
  return shape.total;
}

/** Which way the line runs around `along`: a unit vector in metres [north, east]. */
function directionAt(shape, along) {
  const a = pointAt(shape, Math.max(0, along - 250)), b = pointAt(shape, Math.min(shape.total, Math.max(along, 250)));
  const n = (b[0] - a[0]) * M_PER_DEG, e = (b[1] - a[1]) * M_PER_DEG * Math.cos((a[0] * Math.PI) / 180), d = Math.hypot(n, e) || 1;
  return [n / d, e / d];
}

/** From a to b, seen along `dir`: { fwd, side, dist } in metres. */
function movement(a, b, dir) {
  const n = (b[0] - a[0]) * M_PER_DEG, e = (b[1] - a[1]) * M_PER_DEG * Math.cos((a[0] * Math.PI) / 180);
  return { fwd: n * dir[0] + e * dir[1], side: Math.abs(n * dir[1] - e * dir[0]), dist: Math.hypot(n, e) };
}

function pointAt(shape, along) {
  const { line, cum } = shape;
  let i = 1;
  while (i < line.length - 1 && cum[i] < along) i++;
  const f = Math.min(1, Math.max(0, (along - cum[i - 1]) / Math.max(1, cum[i] - cum[i - 1])));
  return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f];
}

/** A ride's line for the demo: { total, alongAt(ms), pointAt(metres) }. The vehicle stands up to 30 s at every stop. */
export function rideLine(leg) {
  const shape = shapeOf(leg), m = shape.marks;
  const real = (now) => {
    const i = m.findIndex((x, k) => k > 0 && now < x.t);
    if (i < 1 || m[i].i == null) return alongAt(shape, now);
    const whole = m[i].t - m[i - 1].t, drive = whole - Math.min(30 * SEC, whole * 0.4);
    return m[i - 1].along + Math.min(1, Math.max(0, (now - m[i - 1].t) / Math.max(1, drive))) * (m[i].along - m[i - 1].along);
  };
  return { total: shape.total, alongAt: real, pointAt: (along) => pointAt(shape, along) };
}

// ---- the tracker ----

const keyOf = (leg) => leg && (leg.tripId || `${leg.line}@${leg.depPlanned || leg.dep}`);
const rideAfter = (legs, li) => { for (let i = li + 1; i < legs.length; i++) if (!isWalk(legs[i])) return i; return -1; };

/** What we remember about the ride we're looking at. */
const freshRide = (li, key) => ({
  li, key,
  aboard: null,        // null | "guess" | "likely" | "sure" | "user"
  missed: null,        // null | "seen" | "user"
  waits: false,        // you said "I'm not on it" at the stop, and nobody knows whether it has left: you wait on
  wasNear: false,      // you were in the station zone
  there: null,         // where you reached the boarding area ([lat, lon])
  quietSince: 0,       // since when you aren't taking steps
  fixes: 0,            // good GPS fixes seen for this ride
  hits: 0, hitSince: 0, hitAlong: 0, // fixes that show you riding along the line
  along: null, alongT: 0,            // last known spot on the line
  missFixes: 0, missSince: 0,        // evidence that it left without you
  offFixes: 0, offSince: 0,          // evidence that you left its line
  foot: null,                        // the walk you're on: { t, p, n, steps, gap }
  stuckAt: 0,                        // the stay we asked about
  stay: null,                        // where you've been staying put: { p, t }
  steady: [],                        // spots along the line over the last 2 min, for slow buses: { t, along, steps }
  stepSince: 0,                      // since when the sensor feels steps
  exitSteps: 0,                      // steps felt at your exit
  reachedExit: false, halted: false, pastExit: false, pastSince: 0,
  awaySince: 0,                      // since when you're off the line, not riding
  left: false,                       // you got off before your stop
  track: [],                         // fixes along the line in the last 3 min, while surely on board: { t, along, v, acc }
  lagArr: 0,                         // the arrival time that `lag` was measured against
  lag: null,                         // minutes later than the live times, once that is sure
  stood: null, clear: "",            // the last stop before yours: where it stood there, and which one it has left
  judged: 0,                         // up to where (metres) planned stops were looked at
  doubt: null, doubted: false,       // may be another train: { why, stop }, once per ride
});

export function createTracker() {
  let m = null;      // memory of the current ride
  let trail = [];    // last accepted fixes { p, t, acc }
  let odd = null;    // a fix that looked impossible; believed only when others agree
  let everGps = false;
  let finished = false;
  let prev = null;   // the ride that ended last, in case that was wrong: { m, at }
  let shown = null;  // the state last reported

  const reset = () => { m = null; trail = []; odd = null; everGps = false; finished = false; prev = null; shown = null; };

  /** Take a new fix in. Returns true if it's new and believable. */
  function accept(s) {
    if (!s.pos || s.fixAt == null) return false;
    const last = trail[trail.length - 1];
    if (last && s.fixAt <= last.t) return false;
    if ((s.accuracy ?? 30) > 300) return false;
    const fix = { p: [s.pos.lat, s.pos.lon], t: s.fixAt, acc: s.accuracy ?? 30 };
    const jump = (a) => Math.max(0, metersBetween(a.p, fix.p) - a.acc - fix.acc) / Math.max(1, (fix.t - a.t) / SEC);
    if (last && (jump(last) > 100 || (s.speed != null && s.speed >= 0 && s.speed < 3 && jump(last) > 25 && fix.t - last.t < 60 * SEC))) {
      const agrees = odd && jump(odd.fix) < 60;
      odd = { fix, n: agrees ? odd.n + 1 : 1 };
      if (odd.n < 3) return false;
      trail = []; // three in a row agree: the old position was the wrong one
    }
    odd = null;
    everGps = true;
    // keep a minute, one fix about every 4 s, however often the phone reports
    if (trail.length > 1 && last && last.t - trail[trail.length - 2].t < 4 * SEC) trail.pop();
    trail.push(fix);
    trail = trail.filter((x) => fix.t - x.t <= 60 * SEC);
    return true;
  }

  /** Speed in m/s: what the phone reports, else from fixes at least 8 s apart (closer ones are mostly GPS noise). */
  function speedNow(s, fresh) {
    if (!fresh) return null;
    if (s.speed != null && s.speed >= 0) return s.speed;
    const b = trail[trail.length - 1], a = trail.find((x) => b.t - x.t <= 40 * SEC);
    if (!a || b.t - a.t < 8 * SEC) return null;
    const d = metersBetween(a.p, b.p);
    return d <= (a.acc + b.acc) * 0.7 ? 0 : d / ((b.t - a.t) / SEC);
  }

  /** Count fixes that show riding along the line, forwards, at a time that fits. */
  function countHits(r, pr, t, good) {
    if (good) {
      if (!r.hits) { r.hits = 1; r.hitSince = t; r.hitAlong = pr.along; }
      else if (pr.along > (r.along ?? 0) + 15) r.hits++;
      else if (pr.along < (r.along ?? 0) - 150) r.hits = 0;              // the other direction
    }
  }

  /** Slow buses never get fast: has it moved steadily along the line, quicker than anyone walks? */
  function steadyRide(r, activity, acc) {
    const b = r.steady[r.steady.length - 1];
    if (!b || b.steps) return false;
    const need = activity === "vehicle" ? 2.3 : 3;
    return r.steady.some((a) => {
      const dt = (b.t - a.t) / SEC, d = b.along - a.along;
      if (dt < 30 || d < 200 + acc || d / dt < need) return false;
      const part = r.steady.filter((x) => x.t >= a.t);
      return part.filter((x) => x.steps).length <= part.length * 0.2;
    });
  }

  /** How much later than its live times the vehicle is, in ms, and how far off that can be between two stops. */
  function lateness(r, sh) {
    const list = r.track.map((x) => x.t - timeAt(sh, x.along)).sort((a, b) => a - b);
    const x = r.track[r.track.length - 1], at = timeAt(sh, x.along);
    // times are only known at the stops; in between, trains are faster and slower than the average
    return { by: list[list.length >> 1], blur: Math.min(...sh.marks.map((k) => Math.abs(k.t - at))) * 0.15 };
  }

  /** Is it later than the timetable knows, or not our train at all? Only from good fixes on the line. */
  function measure(r, sh, leg, now, fix) {
    if (r.aboard !== "sure" && r.aboard !== "user") { r.lag = null; r.track = []; return; }
    if (r.lag != null && r.lagArr !== ms(leg.arr)) {                               // the live times caught up: don't count the delay twice
      const rest = Math.round(r.lag - (ms(leg.arr) - r.lagArr) / MIN);
      Object.assign(r, { lag: rest >= 1 ? rest : null, lagArr: ms(leg.arr) });
    }
    if (!fix) return;                                                              // no GPS (tunnel): what was measured last is still the best we know
    r.track.push(fix);
    r.track = r.track.filter((x) => now - x.t <= 3 * MIN);
    const n = r.track.length;
    if (sh.real && !isRoadMode(leg.mode) && leg.mode !== "FERRY") for (const k of sh.marks) { // rail: did it stop where it should?
      if (k.i == null || !leg.stops[k.i].pos || k.along <= r.judged || fix.along < k.along + 250) continue;
      r.judged = k.along;
      const near = r.track.filter((x) => Math.abs(x.along - k.along) <= 260);     // a stop's point can be 200 m from your car
      if (near.length < 2 || !near.some((x) => x.along < k.along) || !near.some((x) => x.along >= k.along)) continue;
      if (near.some((x, i) => i && x.t - near[i - 1].t > 12 * SEC)) continue;       // a gap: it may have stopped there
      // over 3.5 s or more: from one second to the next, the spot on the line can stick at a corner of the drawn track
      const pace = near.flatMap((a) => { const b = near.find((x) => x.t - a.t >= 3.5 * SEC); return b ? [(b.along - a.along) / ((b.t - a.t) / SEC)] : []; });
      if (!pace.length) continue;
      const slowest = Math.min(...pace, ...near.map((x) => x.v ?? Infinity));
      if (slowest > 8 && !near.some((x) => x.acc > 50) && !r.doubted) { r.doubted = true; r.doubt = { why: "skipped", stop: leg.stops[k.i].name }; }
      else if (slowest < 3 && r.doubt) r.doubt = null;                             // it does stop where ours stops
    }
    if (n < 5 || r.track[n - 1].t - r.track[0].t < 2 * MIN) return;                // not enough to judge anew
    const { by, blur } = lateness(r, sh);
    if (by < -2 * MIN - blur && !r.doubted && !isRoadMode(leg.mode) && leg.mode !== "FERRY" && r.track.every((x) => x.acc <= 50)) { r.doubted = true; r.doubt = { why: "early", stop: null }; }
    if (by < (r.lag == null ? 2 * MIN : 1.5 * MIN) + blur) r.lag = null;
    else if (r.lag == null || Math.abs(by - r.lag * MIN) >= 45 * SEC) Object.assign(r, { lag: Math.round(by / MIN), lagArr: ms(leg.arr) }); // no flicker between two minutes
  }

  /**
   * Has the vehicle left the last stop before yours? It counts as "passed" on the display while the train still rolls in,
   * and in the next minute the doors open there: "get off now" would send you out one stop too early.
   * True: it stood there and drove on, went through without braking, or is far behind it. Null: GPS can't tell now.
   */
  function hasLeft(r, sh, leg, along, onLine, reported, now) {
    const mark = sh.marks.findLast((x) => x.i != null);
    if (!mark || r.clear === leg.stops[mark.i].name) return true;
    const last = trail[trail.length - 1], hop = sh.total - mark.along, past = along - mark.along, road = isRoadMode(leg.mode), half = halfOf(leg.mode);
    let speed = reported >= 0 ? reported : null;
    const exact = speed != null, before = exact ? null : trail.findLast((x) => last.t - x.t >= 7 * SEC);
    if (before && last.t - before.t <= 15 * SEC) { // the phone reports no speed: from the last 10 seconds, a stop is too short for speedNow()
      const d = metersBetween(before.p, last.p);
      speed = d <= Math.max(8, (before.acc + last.acc) * 0.35) ? 0 : d / ((last.t - before.t) / SEC);
    }
    if (!onLine || !last || now - last.t > (speed < 1 ? 45 : 12) * SEC) return null; // a phone that lies still sends nothing new
    if (speed != null && speed < 1 && Math.abs(past) <= half + 60) r.stood = Math.min(r.stood ?? along, along);
    const start = Math.min(road ? 15 : 60, hop * 0.3);
    // it stood well before the stop: held at a signal, it still has to call there. A bus also waits at the red light just before its stop
    const held = r.stood < mark.along - half * 0.6;
    const drove = r.stood != null && along > r.stood + (speed > 2 ? 30 : 60) && past > (held ? Math.min(half + 20, hop * 0.45) : road ? start : 0);
    const through = past > start && past + (speed * speed) / 2.4 > half + 30 + (exact ? 0 : speed * 8); // too fast to stop at this platform (not exact: that was its speed a few seconds ago)
    if (drove || through || past > Math.min(half * 1.6 + 60, hop * 0.5)) { r.clear = leg.stops[mark.i].name; r.stood = null; return true; }
    return false;
  }

  /**
   * Did you really walk away? Steps alone don't count (you may walk to the door), nor does creeping forwards (the train may).
   * Needs GPS to show a walk: with steps in any direction, without them sideways or backwards, or a long one.
   */
  function walkedOff(foot, acc, dir, gpsSpeed, activity, { min: off, along }) {
    if (!foot) return null;
    const last = trail[trail.length - 1], time = (last.t - foot.t) / SEC, way = movement(foot.p, last.p, dir);
    const pace = way.dist / Math.max(1, time);
    if (foot.steps >= foot.n * 0.5) {
      return time >= 10 && foot.n >= 3 && !foot.gap && pace > 0.4 && pace < (activity === "run" ? 5 : 2.4) && way.dist >= (gpsSpeed ? Math.max(20, 15 + acc * 0.35) : 25 + acc * 0.7) ? way : null;
    }
    if (activity === "vehicle" || pace > 2) return null;                          // a train creeping into the station
    const on = foot.along == null ? way.fwd : along - foot.along;                 // metres along the line, also round a corner
    const across = Math.max(Math.min(way.side, off), -on);                   // where the track bends, the train goes sideways too, but stays on it
    return (time >= 15 && across >= Math.max(30, 10 + acc)) || (time >= 75 && way.dist >= 120 + acc && (off > 30 + acc * 0.3 || on < way.dist * 0.5)) ? way : null;
  }

  /** First look (app just opened): which ride is it about? */
  function pickRide(legs, now, here, acc) {
    let last = -1;
    for (let i = 0; i < legs.length; i++) {
      if (isWalk(legs[i])) continue;
      last = i;
      if (ms(legs[i].arr) > now) return i;
      // over by the timetable, but you're still out on its line (late train)
      if (here && now - ms(legs[i].arr) < 40 * MIN) {
        const sh = shapeOf(legs[i]), pr = project(sh, here);
        const left = sh.total - pr.along;
        if (pr.off <= 80 + acc + pr.slack && pr.along > zoneOf(legs[i].mode) && left > zoneOf(legs[i].mode) + acc) return i;
      }
    }
    return last < 0 ? -1 : -2; // -2: everything is over
  }

  function update(legs, s) {
    const now = s.now;
    const accepted = accept(s);
    const last = trail[trail.length - 1];
    const fresh = !!last && now - last.t < 45 * SEC;
    const isNew = accepted && fresh;
    const here = fresh ? last.p : null;
    const acc = Math.min(150, last?.acc ?? 30);
    const speed = speedNow(s, fresh);
    const inVehicle = speed != null && speed > 6.5;
    const steps = s.activity === "walk" || s.activity === "run";
    const onFoot = !inVehicle && (steps || (s.activity == null && speed != null && speed > 0.7 && speed < 2.6));
    // Rail joints feel like steps. In a tunnel nothing contradicts them, so believe them only when your exit is due.
    const joltsOnly = steps && !here && m?.aboard && !(legs[m.li] && now > ms(legs[m.li].arr) - MIN && m.stepSince && now - m.stepSince >= 20 * SEC);
    const movedAs = inVehicle || joltsOnly ? "vehicle" : steps ? (speed > 2.4 ? "run" : s.activity)
      : speed != null && speed > 2.4 ? "run" : speed != null && speed > 0.6 && s.activity !== "still" ? "walk"
      : m?.aboard && m.aboard !== "guess" ? "vehicle" : s.activity === "vehicle" ? "still" : s.activity ?? (speed != null ? "still" : null);

    const out = (state, li, extra = {}) =>
      ({ state, li, sure: false, ask: null, waits: false, clear: null, progress: 0, next: null, stopsLeft: 0, offRoute: false, movedAs, lag: null, doubt: null, ...extra });
    const DONE = () => { finished = true; return out("done", -1, { sure: true, progress: 1 }); };

    // A ride was ended, but you're still rolling towards its exit: take it back.
    if (prev && isNew && now - prev.at < 40 * MIN) {
      const i = legs.findIndex((l) => !isWalk(l) && keyOf(l) === prev.m.key);
      if (i >= 0 && !m?.aboard) {
        const sh = shapeOf(legs[i]), p = project(sh, here, prev.m.along ?? sh.total), r = prev.m;
        const on = p.off <= (isRoadMode(legs[i].mode) ? 40 : 60) + acc + p.slack && p.along < sh.total - 5;
        countHits(r, p, last.t, on && speed > 4 && now - timeAt(sh, p.along) > -4 * MIN);
        if (!on) r.hits = r.hits >= 2 && toSegment(here, sh.line[sh.line.length - 1], sh.line[sh.line.length - 1]).off < 250 ? r.hits : 0;
        const back = p.along - r.hitAlong;
        if (on) r.along = p.along;
        if (r.hits >= (prev.user ? 5 : 2) && back >= (prev.user ? 500 : 80)) {
          m = { ...freshRide(i, r.key), aboard: "sure", wasNear: true, along: p.along, alongT: last.t, fixes: r.fixes };
          prev = null;
          finished = false;
        }
      }
    }
    if (finished) return DONE();

    // the plan may have been refreshed: find our ride again
    if (m && keyOf(legs[m.li]) !== m.key) {
      const i = legs.findIndex((l) => !isWalk(l) && keyOf(l) === m.key);
      if (i < 0) m = prev = null; else m.li = i;
    }
    if (!m) {
      const li = pickRide(legs, now, here, acc);
      if (li < 0) return DONE();
      m = freshRide(li, keyOf(legs[li]));
    }

    // Already riding the *next* one (you changed without the app noticing)?
    const ni = rideAfter(legs, m.li);
    if (ni >= 0 && here && isNew && inVehicle && now > ms(legs[ni].dep) - 30 * SEC) {
      const cur = shapeOf(legs[m.li]), nx = shapeOf(legs[ni]);
      const a = project(cur, here), b = project(nx, here, alongAt(nx, now));
      if (b.off <= 80 + acc + b.slack && b.along > 100 && b.along < nx.total - 50 && (a.off > 300 + acc || cur.total - a.along < 50)) {
        m = freshRide(ni, keyOf(legs[ni]));
        m.wasNear = true;
      }
    }

    const leg = legs[m.li], li = m.li, sh = shapeOf(leg), zone = zoneOf(leg.mode);
    const dep = ms(leg.dep), arr = ms(leg.arr);
    const finishRide = () => {
      prev = { m: { ...m, hits: 0 }, at: now };
      const n = rideAfter(legs, m.li);
      if (n < 0) return DONE();
      m = freshRide(n, keyOf(legs[n]));
      return update(legs, s);
    };

    // ---- where you are compared to the ride's line ----
    const expected = alongAt(sh, now);
    const pr = here ? project(sh, here, m.along ?? expected) : null;
    const corridor = (isRoadMode(leg.mode) ? 60 : 80) + acc + (pr?.slack || 0);
    const onLine = !!pr && pr.off <= corridor;
    const lag = pr ? now - timeAt(sh, pr.along) : 0;                    // how late the vehicle would be if you're on it
    const plausible = now >= dep - 90 * SEC && lag > -4 * MIN && lag < 30 * MIN;
    const toStop = here && leg.fromPos ? metersBetween(here, leg.fromPos) : Infinity;
    const toExit = here && leg.toPos ? metersBetween(here, leg.toPos) : Infinity;
    const alongTrack = here && sh.before ? Math.min(pr.off, toSegment(here, sh.before, sh.line[0]).off) : Infinity;
    const inZone = toStop <= Math.min(zone, 180) + acc || (toStop <= zone + acc && alongTrack <= 60 + acc);
    const vehicleAway = here && sh.line.length ? metersBetween(here, pointAt(sh, expected)) : Infinity;

    // The zone is wide so nobody in the last carriage is told "missed". "At the stop" needs more: near the boarding point,
    // on the platform beside it, or standing still somewhere in the zone (people wait at the far end, too).
    const platform = zone >= 200 ? 100 : 40;
    const atPoint = toStop <= 40 + Math.min(60, acc) || (toStop <= platform + acc && alongTrack <= 25 + acc * 0.5);
    const calm = !steps && !(speed > 0.6) && !inVehicle;
    m.quietSince = calm ? m.quietSince || now : 0;
    if (isNew) {
      if (!inZone) m.there = null;
      else if (atPoint || (calm && (m.fixes === 0 || now - m.quietSince >= 20 * SEC))) m.there ||= here;
      else if (m.there && onFoot && m.foot && last.t - m.foot.t >= 15 * SEC && metersBetween(m.there, here) > 25 + acc * 0.5
        && metersBetween(m.there, leg.fromPos) > platform + acc) m.there = null; // that was only a pause on the way
    }
    const there = m.there || (!here && m.wasNear && calm && now - m.quietSince >= 20 * SEC); // phones that lie still send no new GPS

    if (isNew) {
      m.fixes++;
      if (now < dep + 3 * MIN) m.wasNear = inZone || (m.wasNear && now >= dep);
      // riding along its line, forwards, at a time that fits
      countHits(m, pr, last.t, onLine && inVehicle && plausible);
      if (!onLine) m.hits = 0;
      if (onLine) { m.along = pr.along; m.alongT = last.t; }

      if (onLine && plausible) m.steady = [...m.steady.filter((x) => last.t - x.t <= 2 * MIN && x.t !== last.t), { t: last.t, along: pr.along, steps }];
      else m.steady = [];

      // the walk you're on (a red light or a bad fix doesn't end it)
      const pace = speed != null && speed >= 0.5 && speed <= (s.activity === "walk" ? 2.6 : 4.8) && s.activity !== "vehicle"; // creeping into the station is no walk
      if (pace) {
        m.foot ||= { t: last.t, p: here, along: pr.along, n: 0, steps: 0, gap: 0 };
        m.foot.n++; m.foot.gap = 0;
        if (steps) m.foot.steps++;
      } else if (m.foot && (++m.foot.gap > 2 || speed > 4.8)) m.foot = null;

      if (inVehicle || speed > 2.6) m.stay = null;
      else if (!m.stay || metersBetween(m.stay.p, here) > 80 + acc) m.stay = { p: here, t: last.t };
    }
    m.stepSince = steps && !inVehicle ? m.stepSince || now : 0;
    const ridden = m.hits >= 2 ? pr ? pr.along - m.hitAlong : 0 : 0;

    // ---- are you on it? ----
    if (now < dep && !m.left) { m.missed = null; m.waits = false; }        // it's only late: the new time hasn't come yet
    if (m.waits && (leg.realTime || now > dep + 15 * MIN || (here && !inZone))) { m.waits = false; m.missed = "user"; }
    if (m.missed) {
      const need = m.missed === "user" ? { hits: 5, time: 60 * SEC, lag: (leg.realTime ? 6 : 20) * MIN } : { hits: 3, time: 10 * SEC, lag: 20 * MIN };
      if (m.hits >= need.hits && last.t - m.hitSince >= need.time && ridden > 200 && lag < need.lag) { m.missed = null; m.left = false; m.aboard = "sure"; }
      else return out("missed", li, { sure: true, offRoute: m.left });
    }
    if ((!m.aboard || m.aboard === "guess" || m.aboard === "likely")
      && ((m.hits >= 2 && ridden > 100) || (isNew && steadyRide(m, s.activity, acc)))) m.aboard = "sure";

    if (!m.aboard || m.aboard === "guess") {
      // app opened during the ride: where you are fits where the vehicle should be
      const fits = onLine && !onFoot && now > dep + MIN && pr.along > zone + acc && lag > -3 * MIN && lag < 12 * MIN;
      m.aboard = fits && !m.wasNear ? "guess" : null;
    }
    if (!m.aboard && !here && now > dep + MIN) {
      // no GPS (tunnel, underground, location off)
      const quiet = !steps && s.activity !== "still";
      if (m.wasNear && quiet && (s.activity === "vehicle" || now > dep + 3 * MIN)) m.aboard = "likely";
      if (!everGps && quiet && now > dep + 2 * MIN) m.aboard = "likely"; // location is off: follow the timetable
    }
    if (m.aboard === "likely" && here && m.fixes > 1 && inZone && !inVehicle && now > dep + 2 * MIN) m.aboard = null; // GPS is back: still at the stop

    // ================= riding =================
    if (m.aboard) {
      measure(m, sh, leg, now, isNew && onLine && acc <= 100 && !onFoot && pr.along < sh.total - 5 ? { t: last.t, along: pr.along, v: s.speed != null && s.speed >= 0 ? s.speed : null, acc } : null);
      // how far along: GPS, else carry on from the last known spot at timetable speed
      let along;
      if (onLine) along = pr.along;
      else if (m.along != null) along = Math.max(m.along, alongAt(sh, now - Math.max(0, m.alongT - timeAt(sh, m.along))));
      else along = expected;
      const left = Math.max(0, sh.total - along);
      const passed = isRoadMode(leg.mode) ? 25 : 60;
      const ahead = sh.marks.filter((x) => x.i != null && x.along > along + passed);
      const nextMark = ahead[0] && leg.stops[ahead[0].i];
      const stopsLeft = ahead.length + 1;
      const nearExit = (toExit <= zone + acc || (onLine && left <= zone)) && (!onLine || along > sh.total * 0.5);

      if (isNew && nearExit) { m.reachedExit = true; if (speed != null && speed < 0.8) m.halted = true; }
      const atExit = toExit <= Math.min(zone, 200) + acc;                // surely at the platform, not waiting outside the station
      if (isNew && nearExit && steps && !inVehicle) m.exitSteps++;

      let way = here && !inVehicle ? walkedOff(m.foot, acc, directionAt(sh, along), s.speed != null, s.activity, pr) : null;
      // you walk to the door while the train creeps in: steps, and forwards along the line, but it hasn't stood at the platform yet
      if (way && onLine && nearExit && !m.halted && m.foot.along != null && pr.along - m.foot.along > way.dist * 0.6 && last.t - m.foot.t < 60 * SEC) way = null;
      if (way) {
        if (nearExit) return finishRide();
        if (!onLine && toExit < 2500 && now > arr) return finishRide();
        // between stops it takes more: a train waits, GPS drifts
        if (pr.off > 40 + acc && way.dist > 40 + acc * 1.5 && last.t - m.foot.t >= 25 * SEC && !m.pastExit) { m.left = true; m.missed = "seen"; m.aboard = null; m.hits = 0; return out("missed", li, { sure: true, offRoute: true }); }
      }
      // away from the line and not riding, after the arrival (you put the phone away and got off)
      const offLine = isNew && !onLine && !inVehicle ? (m.awaySince ||= last.t) : onLine || inVehicle ? (m.awaySince = 0) : m.awaySince;
      if (offLine && now > arr + 2 * MIN && last.t - offLine >= (steps ? 20 : 60) * SEC && (m.reachedExit || toExit < 2500 || now > arr + 30 * MIN)) return finishRide();
      // standing at the exit's platform, long enough for any train to have opened its doors
      const waited = m.stay ? now - m.stay.t : 0;
      if (atExit && !inVehicle && speed != null && speed < 1 && waited > 90 * SEC && now > arr + 3 * MIN) return finishRide();
      if (ni >= 0 && atExit && !inVehicle && waited > 40 * SEC && now > arr + 45 * SEC && now > ms(legs[ni].dep) - 2 * MIN) return finishRide();
      // no GPS: the timetable has to do
      if (!here && now > arr + (m.stepSince > arr - MIN && now - m.stepSince >= 20 * SEC ? 30 * SEC : last ? 10 * MIN : 4 * MIN)) return finishRide();

      // carried past your stop – or driving off in something else?
      if (here && inVehicle && toExit > zone + acc + 300 && !(onLine && left > zone + 300)) {
        const way = movement(sh.line[sh.line.length - 1], here, directionAt(sh, sh.total));
        const straightOn = way.fwd > way.dist * 0.6 || onLine;           // within ~53° of the line's direction
        if (m.reachedExit || (now > arr && straightOn && m.aboard !== "guess")) {
          if (!straightOn && (m.exitSteps >= 1 || (m.pastSince && now - m.pastSince > 2 * MIN))) return finishRide();
          m.pastSince ||= now;
          m.pastExit = straightOn;
        }
      }
      if (m.pastSince) {
        if (m.pastExit) return out("onboard", li, { sure: true, progress: 1, stopsLeft: 0, offRoute: true });
        return out("onboard", li, { progress: 1, stopsLeft: 0, offRoute: true, ask: "aboard" });
      }

      // off its line for a while: a detour, the wrong vehicle, or you got off early
      if (isNew) {
        if (pr.off > corridor + 250) { m.offSince ||= last.t; m.offFixes++; } else { m.offSince = 0; m.offFixes = 0; }
      }
      const off = m.offFixes >= 3 && now - m.offSince >= 45 * SEC;
      const leave = () => { m.aboard = null; m.missed = "seen"; m.left = true; m.hits = 0; return out("missed", li, { sure: true, offRoute: true }); };
      if (off && ((!inVehicle && now - m.offSince >= 90 * SEC) || now - m.offSince >= 10 * MIN)) return leave();

      // the phone slept through your stop and GPS now shows you kilometres beyond the end of the ride: never "get off now" by the timetable
      const far = !!here && !onLine && now > arr + MIN && toExit > Math.max(2500, zone + 1000) + acc;
      const beyond = far ? movement(sh.line[sh.line.length - 1], here, directionAt(sh, sh.total)) : null;
      if (far && (sh.total - pr.along < zone + 300 || beyond.fwd > beyond.dist * 0.6)) return out("onboard", li, { progress: 1, stopsLeft: 0, offRoute: true });

      // staying put while the vehicle should be far away: you got off early, or it's stuck. Ask first, decide later.
      let stuck = false;
      if (here && !inVehicle && !nearExit && vehicleAway > Math.min(1500, sh.total * 0.3)) {
        const beside = sh.real && pr.off > 40 + acc + pr.slack;          // too far from the track to be in it
        if (waited > (beside ? 6 : 25) * MIN) return leave();
        stuck = waited > (beside ? 2 : 12) * MIN;
      }
      if (nearExit && !atExit && !inVehicle && now > arr + 4 * MIN && waited > 3 * MIN) stuck = true; // outside the station, or at the far end of the platform

      if (m.stay && stuck) m.stuckAt = m.stay.t;                         // keep asking until you move or answer
      else if (m.stay && m.stuckAt === m.stay.t && !inVehicle) stuck = true;

      const sure = !off && !stuck && !m.doubt && (m.aboard === "sure" || m.aboard === "user");
      const clear = hasLeft(m, sh, leg, along, !!here && onLine, s.speed ?? -1, now);
      const info = {
        clear, sure, far, offRoute: off || far, ask: off || stuck || m.doubt || m.aboard === "likely" ? "aboard" : null,
        lag: m.lag, doubt: m.doubt,
        progress: sh.total ? Math.min(1, Math.max(0, along / sh.total)) : 0,
        next: nextMark ? { name: nextMark.name, time: m.lag ? new Date(ms(nextMark.time) + m.lag * MIN).toISOString() : nextMark.time } : null, stopsLeft,
      };
      // your stop is next, and close
      const close = isRoadMode(leg.mode) ? 350 : 1500;
      const soon = here && onLine ? left <= Math.min(close, sh.total * 0.4) || nearExit && along > sh.total * 0.5
        : now >= arr - MIN && (m.along == null || now - Math.max(0, m.alongT - timeAt(sh, m.along)) >= arr - MIN);
      return out(stopsLeft === 1 && soon && !far && clear !== false ? "alight" : "onboard", li, info);
    }

    // ================= not on it (yet) =================
    if (now < dep) return out(there ? "atStop" : "heading", li, { sure: !!here });

    // It should have left. Is there lasting proof that it's gone and you aren't on it?
    const slack = leg.realTime ? 0 : 2 * MIN;                            // without live data it may well be late
    const gone = vehicleAway > Math.min(1500, sh.total * 0.6) && now > dep + MIN + slack;
    const footOrStill = (!inVehicle && speed != null) || steps || s.activity === "still";
    if (isNew) {
      const riding = onLine && !onFoot && (m.wasNear || (pr.along > zone + acc && lag < 12 * MIN));
      if (!inZone && gone && acc <= 100 && footOrStill && !riding) { m.missSince ||= last.t; m.missFixes++; }
      else { m.missSince = 0; m.missFixes = 0; }
    }
    if (here && !inZone && m.missFixes >= 4 && now - m.missSince >= 90 * SEC) { m.missed = "seen"; return out("missed", li, { sure: true }); }

    const offRoute = inVehicle && !onLine;                               // riding something that isn't on this line
    const near = inZone || (!here && (m.wasNear || !everGps)) || (onLine && pr.along <= zone * 3 && !onFoot);
    return out(near ? "boarding" : "heading", li, { ask: now > dep + 45 * SEC && !m.waits ? "aboard" : null, waits: m.waits, offRoute });
  }

  /**
   * The rider tapped an answer: "aboard" (I'm on it), "missed" (I'm not), "gone" (it left without me) or "off" (I got off).
   * "I'm not on it" at your own exit means you got off there; at the stop it may still come, without live data nobody knows.
   */
  function answer(what, now) {
    if (!m) return;
    if (what === "missed" && m.aboard && (shown === "alight" || m.reachedExit)) what = "off";
    if (what === "missed" && !m.aboard && m.wasNear && shown === "boarding") { m.waits = true; m.hits = 0; return; }
    if (what === "gone") what = "missed";
    if (what === "aboard") {
      m.waits = false;
      Object.assign(m, { aboard: "user", doubt: null, missed: null, left: false, offFixes: 0, offSince: 0, pastExit: false, pastSince: 0, foot: null, awaySince: 0 });
      if (m.stay) m.stay.t = now ?? m.stay.t;
    }
    if (what === "missed") { m.waits = false; m.left = !!m.aboard; m.missed = "user"; m.aboard = null; m.hits = 0; }
    if (what === "off") m.over = now ?? true;
  }

  return {
    /** @param {Array} legs  @param {{pos, accuracy, speed, fixAt, activity, now}} sample */
    update(legs, sample) {
      if (m?.over) {
        const n = rideAfter(legs, m.li);
        prev = { m: { ...m, over: null, hits: 0 }, at: sample.now, user: true };
        if (n < 0) { finished = true; m = null; } else m = freshRide(n, keyOf(legs[n]));
      }
      const r = update(legs, sample);
      shown = r.state;
      return r;
    },
    answer,
    reset,
    /** Plain data to keep in localStorage, and back. */
    serialize: () => ({ m, prev, everGps, finished }),
    restore(saved) {
      reset();
      if (!saved || typeof saved !== "object") return;
      m = saved.m ? { ...freshRide(saved.m.li, saved.m.key), ...saved.m } : null;
      prev = saved.prev ? { ...saved.prev, m: { ...freshRide(saved.prev.m.li, saved.prev.m.key), ...saved.prev.m } } : null;
      everGps = !!saved.everGps;
      finished = !!saved.finished;
    },
  };
}
