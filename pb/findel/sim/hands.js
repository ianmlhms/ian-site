// "Do it yourself": at five moments a plane offers it, one offer at a time. Also the one-sentence lessons of the first days.
import { TYPES } from "./types.js";
import { STEP, sample } from "./track.js";
import * as F from "./flight.js";

export const HAND_JOBS = ["fly", "marshal", "push", "takeoff", "fuel"];
export const LESSONS = ["fly", "marshal", "runwayOrder", "push", "takeoff", "chain", "vehicle", "standNear", "event", "airline", "fuel"];
const TAUGHT_BY_DAY = [0, 5, 6, 7, 8];       // how many of LESSONS are behind somebody who finished this day
const EVERY = 18, ANY_BUT_LAST = 6, ANY = 12;
const WINDOW = 20, PATIENT = 1.5;       // seconds an offer stands, longer while it is being explained
const PER_DAY = 6, PER_KIND = 2;    // generated days: a job takes about half a minute of real time, a day stays under six minutes
const SPACING = 75;                  // the n-th offer not before n times this, so that they last until the evening
export const FLY_TO = 1000;            // metres before the runway where the landing is the airport's again
const BOTCH_WAIT = 8;                  // seconds the tug or the pilot needs before the second try
const LESSON_TIME = 12, GIVE_UP = 180;
const FUEL_FROM_DAY = 2, FUEL_QUIET = 8;   // the truck fills a stretch in which nothing else was offered

/** Lessons this career knows. A save without any counts the lessons of the days it has behind it (day > 5: all of them). */
export function knownLessons(career, day = career.day) {
  if (career.lessons?.length) return career.lessons;
  return day > 5 ? LESSONS : LESSONS.slice(0, TAUGHT_BY_DAY[Math.max(0, day - 1)]);
}

export function createHands(S, known) {
  const seen = new Set(known), given = [];
  let cur = null, nextAt = 0, last = null, before = null, lessonLeft = 0, offeredAt = 0, offers = 0;
  const kinds = {};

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
    // What is over the limit is simply not offered: the airport does it, nothing is counted.
    // The hand-written days are short enough as they are.
    if (cur || (!S.script && (offers >= PER_DAY || (kinds[job] ?? 0) >= PER_KIND || S.t < offers * SPACING))) return false;
    if (!seen.has(job)) return !S.state.lesson;
    const wait = S.t - nextAt;
    return wait >= ANY || (wait >= 0 && job !== last && (wait >= ANY_BUT_LAST || job !== before));
  }
  function offer(c, job) {
    const patient = teach(job, c.id);
    cur = { c, job, taken: false, patient, from: job === "fly" ? c.toGo : S.t, until: job === "fly" ? Infinity : S.t + WINDOW * (patient ? PATIENT : 1) * Math.max(1, S.kit.patience) };
    S.score.chance();
    c.hand = job; S.beat = offeredAt = S.t;
    offers++; kinds[job] = (kinds[job] ?? 0) + 1;
    if (job === "fuel") S.service.holdFuel(c);
    nextAt = S.t + EVERY; before = last; last = job;
    return true;
  }
  /** The offer is over without a result: the airport goes on by itself. `neglect`: the player let it pass. */
  function drop(neglect = false) {
    if (!cur) return;
    const { c, job } = cur;
    if (neglect) S.score.neglected(c); else S.score.unchance();
    c.hand = null; c.passed[job] = true; c.holdAt = null;
    if (job === "fuel") S.service.releaseFuel(c);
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
    fuel(c) { S.service.fuelled(c); },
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
    if (result?.done !== true) { drop(true); return true; }
    cur = null;
    c.passed[job] = true;
    const botched = !(Math.round(Number(result.stars)) >= 1);
    if (botched && job === "fuel") S.service.releaseFuel(c, BOTCH_WAIT);      // the airport's truck does it, a little later
    else if (botched && job !== "marshal") {                      // the airport tries again, a little later
      if (job === "takeoff" && S.runway.busyBy === c.id) S.runway.busyBy = null;
      c.retryAt = S.t + BOTCH_WAIT; c.trouble = job === "push" ? "tugAgain" : "abort";
    } else {
      if (botched) c.trouble = "crooked";                    // the stairs need longer, see service.js
      FINISH[job](c);
    }
    S.score.hand(c, result.stars);
    return true;
  }

  return {
    due, offer, drop,
    /** May the fuel truck be offered now (the plane's own need is the service's business)? */
    fuelDue: () => S.day >= FUEL_FROM_DAY && (kinds.fuel ?? 0) < PER_KIND && S.t - offeredAt >= FUEL_QUIET && due("fuel"), start, take, end, teach, learnt, given,
    /** How long this plane's offer still stands, 1 to 0. */
    left: c => cur?.c !== c || cur.taken ? 0 : Math.max(0, Math.min(1, cur.job === "fly" ? (c.toGo - FLY_TO) / (cur.from - FLY_TO) : (cur.until - S.t) / (cur.until - cur.from))),
    knows: id => seen.has(id),
    get cur() { return cur; },
    /** The fly offer ends with flyEnd. */
    flown(c) { if (cur?.c === c) { cur = null; c.hand = null; c.passed.fly = true; } },
    step(dt) {
      if (S.state.lesson && (lessonLeft -= dt) <= 0) S.state.lesson = null;
      if (!cur) return;
      if (cur.c.gone || (cur.c.event && !cur.taken)) drop();      // a job in hand is finished
      else if (S.t >= cur.until) drop(!cur.taken);
    },
  };
}
