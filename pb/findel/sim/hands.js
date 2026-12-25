// "Do it yourself": at four moments a plane offers it, one offer at a time. Also the one-sentence lessons of the first days.
import { TYPES } from "./types.js";
import { STEP, sample } from "./track.js";
import * as F from "./flight.js";

export const HAND_JOBS = ["fly", "marshal", "push", "takeoff"];
export const LESSONS = ["fly", "marshal", "runwayOrder", "push", "takeoff", "chain", "vehicle", "standNear", "event", "airline"];
const TAUGHT_BY_DAY = [0, 5, 6, 7, 8];       // how many of LESSONS are behind somebody who finished this day
const EVERY = 40, ANY_BUT_LAST = 12, ANY = 30;
const WINDOW = { marshal: 8, push: 8, takeoff: 6 }, PATIENT = 2.5;   // seconds the airport waits for the player
const LESSON_TIME = 12, GIVE_UP = 180;

/** Lessons this career knows. A save without any counts the lessons of the days it has behind it (day > 5: all of them). */
export function knownLessons(career, day = career.day) {
  if (career.lessons?.length) return career.lessons;
  return day > 5 ? LESSONS : LESSONS.slice(0, TAUGHT_BY_DAY[Math.max(0, day - 1)]);
}

export function createHands(S, known) {
  const seen = new Set(known), given = [];
  let cur = null, nextAt = 0, last = null, before = null, lessonLeft = 0;

  /** Shows one lesson sentence, if it is new and no other one is on screen. */
  function teach(id, plane = null) {
    if (seen.has(id) || S.state.lesson) return false;
    seen.add(id); given.push(id);
    S.state.lesson = { id, plane };
    lessonLeft = LESSON_TIME;
    return true;
  }
  const learnt = id => { if (S.state.lesson?.id === id) S.state.lesson = null; };

  /** May a plane offer this job now? Kinds take turns; a job nobody has explained yet may always come. */
  function due(job) {
    if (cur) return false;
    if (!seen.has(job)) return !S.state.lesson;
    const wait = S.t - nextAt;
    return wait >= ANY || (wait >= 0 && job !== last && (wait >= ANY_BUT_LAST || job !== before));
  }
  function offer(c, job) {
    const patient = teach(job, c.id);
    cur = { c, job, taken: false, patient, until: job === "fly" ? Infinity : S.t + WINDOW[job] * (patient ? PATIENT : 1) * S.kit.patience };
    c.hand = job; S.beat = S.t;
    nextAt = S.t + EVERY; before = last; last = job;
    return true;
  }
  /** The offer is over without a result: the airport goes on by itself. */
  function drop() {
    if (!cur) return;
    const { c, job } = cur;
    c.hand = null; c.passed[job] = true; c.holdAt = null;
    if (job === "takeoff" && cur.taken && S.runway.busyBy === c.id) S.runway.busyBy = null;
    learnt(job);
    cur = null;
  }

  function start(c, job) {
    if (!cur || cur.c !== c || cur.job !== job || cur.taken || job === "fly") return false;
    if (job === "takeoff") {
      if (S.runway.busyBy !== null || S.runway.blocked) return false;
      S.runway.busyBy = c.id;
    }
    cur.taken = true; cur.until = S.t + GIVE_UP; c.hand = null;
    learnt(job);
    if (job === "takeoff") S.desk.handTakeoff(c);
    return true;
  }
  /** Flying by hand is started by flyStart. */
  function take(c) {
    cur.taken = true; cur.until = S.t + GIVE_UP; c.hand = null;
    learnt("fly");
  }

  const jumped = c => Object.assign(c.prev, { x: c.x, y: c.y, z: c.z, h: c.h, pitch: c.pitch, roll: c.roll });
  const FINISH = {
    marshal(c) {
      c.holdAt = null; c.s = c.track.length; c.v = 0; c.acc = 0; c.blendX = c.blendZ = c.blendH = 0;
      c.mover.s = c.s; c.mover.v = 0;
      sample(c.track, c.s, c);
      jumped(c);
    },
    push(c) {
      S.startPush(c);
      c.blendX = c.blendZ = c.blendH = 0;
      c.s = c.pushEnd * STEP; c.v = 0; c.wait = 0; c.mover.s = c.s;
      sample(c.track, c.s, c);
      jumped(c);
      S.service.dropTug(c);
    },
    takeoff(c) {
      S.traffic.remove(c.mover); c.mover = null;
      Object.assign(c, { x: F.xOf(S.dir, 1200), y: 0, z: 0, h: S.dir === "24" ? Math.PI : 0, roll: 0, pitch: 0.14, v: TYPES[c.type].rot * 1.2, acc: 0, flaps: 0.4 });
      F.startClimb(c, S.dir, c.row.turn ??= S.rng.pick([-1, 1]) * S.rng.range(0.3, 1.5));
      c.s = 600;
      sample(c.track, c.s, c);
      c.phase = "climb";
      jumped(c);
      S.score.departed(c);
      S.emit("departed", c);
    },
  };
  function end(c, job, result) {
    if (!cur || cur.c !== c || cur.job !== job || !cur.taken || job === "fly") return false;
    if (result?.done !== true) { drop(); return true; }
    cur = null;
    c.passed[job] = true;
    FINISH[job](c);
    S.score.hand(c, result.stars);
    return true;
  }

  return {
    due, offer, drop, start, take, end, teach, learnt, given,
    knows: id => seen.has(id),
    get cur() { return cur; },
    /** The fly offer ends with flyEnd. */
    flown(c) { if (cur?.c === c) { cur = null; c.hand = null; c.passed.fly = true; } },
    step(dt) {
      if (S.state.lesson && (lessonLeft -= dt) <= 0) S.state.lesson = null;
      if (cur && (S.t >= cur.until || cur.c.gone || cur.c.event)) drop();
    },
  };
}
