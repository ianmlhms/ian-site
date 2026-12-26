// The airport as a pure simulation: no DOM, no three, the same seed and commands always give the same day.
import { createRng, hashSeed } from "./rng.js";
import { createTraffic } from "./traffic.js";
import { makeSchedule, VOLUME, clockAt, eveningClock, DAY_SECONDS, MIN_PER_S } from "./schedule.js";
import { newCareer, kitOf, weekCareer, MAX_TIER } from "./career.js";
import * as P from "./plane.js";
import * as F from "./flight.js";
import { createScore } from "./score.js";
import { createDesk } from "./desk.js";
import { createHands, knownLessons } from "./hands.js";
import { scriptDay } from "./days.js";
import { mixDay, lookAgain } from "./mix.js";
import { createService } from "./service.js";
import { createEvents } from "./events.js";
import { createAutopilot } from "./autopilot.js";
import { pickTheme, buildTheme, calibrateTheme } from "./themes.js";
import { endlessStateOf, pickEndlessTarget, calibrateEndlessTarget } from "./endless.js";
import { weekSpec } from "./weeks.js";

const DT = 1 / 30, MAX_STEPS = 400;
const LEARNING_SLACK = 60, ON_TIME = 9;   // seconds after the planned time that still count as on time (the first days are for learning)
const LEARNING_PACE = 0.5;             // the ground crew hurries on the first days, so that nobody waits around
const LAST_CLIMB = 700;               // metres after the last lift-off until the report card

/**
 * mode 'career' (uses `save`), 'tutorial' (three arrivals, no surprises; day 1 of a career is the same) or 'week' (fixed airport, give weekSeed as `seed`).
 * `weather` only picks event variants (never money/points). `specials`: enable rare visitor types (tier 2+). `autopilot`: true plays by itself (menu background).
 */
export function createSim({ save = null, day = null, seed = null, mode = "career", autopilot = false, dir = undefined, weather = "sun", specials = false, theme = undefined } = {}) {
  const career = mode === "week" ? weekCareer() : save ?? newCareer(), dayNumber = mode === "week" ? 1 : day ?? career.day;
  const guided = mode === "tutorial" || (mode === "career" && dayNumber === 1);
  const baseSeed = seed ?? career.seed;
  const week = mode === "week" ? weekSpec(baseSeed) : null;
  const runwayDir = dir ?? week?.dir ?? "24";
  const S = {
    mode, day: dayNumber, dir: runwayDir, t: 0, step: 0, rng: createRng(hashSeed(`${baseSeed}|${dayNumber}|${mode}`)), kit: kitOf(career),
    traffic: createTraffic(), planes: [], nextId: 1, runway: { dir: runwayDir, busyBy: null, blocked: false }, out: [], theme: null, endless: null, week, pushes: 0, clockRate: undefined,
  };
  const state = S.state = {
    t: 0, clock: clockAt(0), minPerS: MIN_PER_S, money: career.money, dayMoney: 0, points: 0, happy: 1, chain: 0, runway: S.runway, planes: [], vehicles: [], schedule: [], events: [], stats: {}, theme: null, endless: null, lesson: null, week: week ? { id: week.id, index: week.index, seed: week.seed, dir: runwayDir, params: week.params } : null, focus: null, guided, over: false,
  };
  S.beat = 0;                               // last time something happened that the player saw
  S.emit = (type, c = null, data = null) => {
    if (type !== "money" && type !== "late") S.beat = S.t;
    S.out.push({ type, ...(c ? { plane: c.id, x: c.x, z: c.z } : null), ...data });
  };
  const script = mode === "week" ? null : scriptDay(mode === "tutorial" ? 1 : dayNumber, S.kit);
  if (script) state.minPerS = S.clockRate = script.rate;
  S.slack = script ? LEARNING_SLACK : ON_TIME;
  if (script?.tugs) S.kit.vehicles.tug = script.tugs;
  if (script) { S.kit.speed += LEARNING_PACE; S.kit.drive += LEARNING_PACE; S.kit.boarding = 1 / S.kit.speed; }
  S.script = !!script;
  S.score = createScore(S, career);
  S.service = createService(S);
  S.hands = createHands(S, mode === "week" ? knownLessons(career) : mode === "tutorial" ? [] : knownLessons(career, dayNumber));
  S.startPush = c => P.startPush(S, c);
  // Day three of a career is the first snow: a picture for the screen (and the matching variants of events), no rules.
  state.weatherHint = mode === "career" && dayNumber === 3 ? "snow" : null;
  S.events = createEvents(S, { weather: state.weatherHint ?? weather, quiet: !!script && (guided || mode === "tutorial"), gentle: !!script });
  S.desk = createDesk(S);
  const pilot = autopilot ? createAutopilot() : null;

  if (!script && theme !== false) {
    if (typeof theme === "string") S.theme = buildTheme(theme, S.kit, createRng(hashSeed(`${baseSeed}|themePick|${dayNumber}|${theme}`)));
    else if (theme && typeof theme === "object") S.theme = theme;
    else if (week?.theme) {
      S.theme = buildTheme(week.theme, S.kit, createRng(hashSeed(`${baseSeed}|weekTheme|${week.id}`)));
      if (S.theme && week.airline && S.theme.id === "anniversary") {
        S.theme = { ...S.theme, bonus: { ...S.theme.bonus, airline: week.airline }, params: { ...S.theme.params, airline: week.airline }, schedule: { ...S.theme.schedule, airlineBoost: { [week.airline]: 3.5 }, guaranteeAirline: week.airline } };
      }
    } else if (mode === "career") S.theme = pickTheme(baseSeed, dayNumber, S.kit, { prevId: career.lastTheme ?? null });
  }

  const earlyGuest = mode === "career" && dayNumber >= 5 && S.kit.tier === 1;      // a helicopter or a jet drops in before the airport has grown
  const weekSchedule = week ? { flights: week.schedule.flights, night: week.schedule.night, ...(week.schedule.nightGap ? { nightGap: week.schedule.nightGap } : null), specials: !!week.specials, theme: { ...(S.theme ?? {}), schedule: { ...(S.theme?.schedule ?? {}), ...week.schedule, extraFlights: 0, extraNight: 0 } } } : null;
  S.rows = script?.rows ?? makeSchedule(S.rng, S.kit, { ...VOLUME[S.kit.tier], specials: !!specials || earlyGuest, early: earlyGuest, theme: S.theme, ...(weekSchedule ?? null) });
  if (!script) mixDay(createRng(hashSeed(`${baseSeed}|mix|${dayNumber}|${mode}`)), S.kit, S.rows, { guests: mode === "career", theme: S.theme });
  if (S.theme) {
    S.theme = calibrateTheme(S.theme, S.rows);
    state.theme = { id: S.theme.id, params: S.theme.params, bonus: S.theme.bonus };
  }
  if (mode === "career" && !script && S.kit.tier >= MAX_TIER) {
    const es = endlessStateOf(career);
    S.endless = calibrateEndlessTarget(pickEndlessTarget(baseSeed, dayNumber, es.level, S.kit), S.rows);
    state.endless = S.endless ? { level: S.endless.level, kind: S.endless.kind, target: S.endless.target, money: S.endless.money, points: S.endless.points, params: S.endless.params } : null;
  }
  state.schedule = S.rows;
  for (const row of S.rows) if (row.arrAt === null) { const c = P.spawnParked(S, row); row.plane = c.id; c.parkedAt = 0; S.service.finish(c); }

  function fixedStep() {
    S.step++; S.t = S.step * DT;
    for (const row of S.rows) {
      if (row.plane || S.t < row.arrAt - F.approachTime(row.type) || !P.canSpawn(S)) continue;
      lookAgain(S, row);
      const c = P.spawnArrival(S, row, S.step === 1 ? Math.max(0, S.t - row.arrAt + F.approachTime(row.type)) * 145 : 0);
      row.plane = c.id; row.status = "air";
    }
    for (const c of S.planes) P.stepPlane(S, c, DT);
    S.service.step(DT);
    S.events.step(DT);
    S.hands.step(DT);
    S.desk.step();
    for (let i = S.planes.length - 1; i >= 0; i--) {
      if (!S.planes[i].gone) continue;
      S.planes[i].row.status = "gone";
      S.planes.splice(i, 1); state.planes.splice(i, 1);
    }
    S.score.step(DT);
    if (!state.over && S.rows.every(row => row.status === "gone" || row.status === "night" || (row.plane && find(row.plane)?.climbing && find(row.plane).s > LAST_CLIMB))) finish();
  }
  function finish() {
    state.over = true;
    S.emit("dayEnd");
  }

  const find = id => S.planes.find(c => c.id === id);
  const no = reason => ({ ok: false, reason }), yes = { ok: true };
  const commands = {
    want(cmd, c) {
      if (c.event) return S.events.fix(c.event.id, cmd.choice) ? yes : no("solving");
      if (!c.ask) return no("nothing");
      S.score.answered(c);
      return S.desk.answer(c) ? yes : no("noStand");
    },
    stand(cmd, c) {
      if (c.stand || !["approach", "final", "landing", "rollout", "taxiIn"].includes(c.phase)) return no("notNow");
      if (!P.standOptions(S, c).includes(cmd.stand)) return no("standTaken");
      if (c.ask?.kind === "stand") { S.score.answered(c); S.hands.learnt("standNear"); c.ask = null; c.want = null; }
      P.assignStand(S, c, cmd.stand);
      return yes;
    },
    flyStart(cmd, c) {
      if (c.flying || c.hand !== "fly") return no("notNow");
      P.clearToLand(S, c);
      S.hands.take(c);
      S.runway.busyBy = c.id; c.flying = true;
      return yes;
    },
    flyEnd(cmd, c) {
      if (!c.flying) return no("notNow");
      c.flying = false; S.runway.busyBy = null;
      S.hands.flown(c);
      if (cmd.result?.skipped) return yes;                       // left to the airport: it lands the plane as if nobody had asked
      return P.flown(S, c, cmd.result ?? { landed: false }) ? yes : no("wentAround");
    },
    handStart: (cmd, c) => S.hands.start(c, cmd.job) ? yes : no("notNow"),
    handEnd: (cmd, c) => S.hands.end(c, cmd.job, cmd.result) ? yes : no("notNow"),
  };

  function command(cmd) {
    if (!cmd || typeof cmd !== "object") return no("unknown");
    if (state.over && cmd.type !== "endDay") return no("over");
    if (cmd.type === "endDay") { if (!state.over) finish(); return yes; }
    if (cmd.type === "fix") return S.events.fix(cmd.event, cmd.choice) ? yes : no("nothing");
    if (!Object.hasOwn(commands, cmd.type)) return no("unknown");
    const c = find(cmd.plane);
    return c ? commands[cmd.type](cmd, c) : no("noPlane");
  }

  /** The question that should be answered first: for the finger and the keyboard. */
  function focus() {
    let best = null, bestLeft = Infinity;
    for (const c of S.planes) {
      if (!c.pub.want) continue;
      const left = c.event ? c.event.left : c.askUntil - S.t;
      if (left < bestLeft) { bestLeft = left; best = c; }
    }
    return best ? { plane: best.id, want: best.pub.want, left: bestLeft } : null;
  }

  let rest = 0;
  function publish(blend) {
    state.t = S.t; state.clock = mode === "week" ? clockAt(S.t) : eveningClock(clockAt(S.t, S.clockRate));
    for (const c of S.planes) P.publish(S, c, blend);
    S.service.publish(blend);
    state.focus = focus();
  }
  publish(1);
  const sim = {
    state,
    step(dt) {
      if (!(dt > 0) || state.over) return;
      rest += dt;
      for (let n = 0; rest >= DT && n < MAX_STEPS; n++) { rest -= DT; if (pilot && S.step % 10 === 0) { publish(1); pilot(sim); } fixedStep(); if (state.over) break; }
      if (rest > DT) rest = 0;
      publish(rest / DT);
    },
    command,
    events() { const list = S.out; S.out = []; return list; },
    /** Free stands this plane may take, best first (for the highlight). */
    standOptions: id => { const c = find(id); return c && !c.stand ? P.standOptions(S, c) : []; },
    report: () => S.score.report(),
    inner: S,
  };
  return sim;
}
export { DAY_SECONDS };
