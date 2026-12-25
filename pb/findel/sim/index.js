// The airport as a pure simulation: no DOM, no three, the same seed and commands always give the same day.
import { createRng, hashSeed } from "./rng.js";
import { createTraffic } from "./traffic.js";
import { makeSchedule, VOLUME, clockAt, DAY_SECONDS } from "./schedule.js";
import { newCareer, kitOf, weekCareer, MAX_TIER } from "./career.js";
import * as P from "./plane.js";
import * as F from "./flight.js";
import { createScore } from "./score.js";
import { createStaff } from "./staff.js";
import { createService } from "./service.js";
import { createEvents } from "./events.js";
import { createAutopilot } from "./autopilot.js";
import { pickTheme, buildTheme, calibrateTheme } from "./themes.js";
import { endlessStateOf, pickEndlessTarget, calibrateEndlessTarget } from "./endless.js";
import { weekSpec } from "./weeks.js";

const DT = 1 / 30, MAX_STEPS = 400;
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
    traffic: createTraffic(), planes: [], nextId: 1, runway: { dir: runwayDir, busyBy: null, blocked: false }, queue: [], out: [], theme: null, endless: null, week,
  };
  const state = S.state = {
    t: 0, clock: clockAt(0), money: career.money, dayMoney: 0, points: 0, happy: 1, chain: 0, runway: S.runway, planes: [], vehicles: [], schedule: [], events: [], stats: {}, theme: null, endless: null, week: week ? { id: week.id, index: week.index, seed: week.seed, dir: runwayDir, params: week.params } : null, focus: null, guided, over: false,
  };
  S.emit = (type, c = null, data = null) => S.out.push({ type, ...(c ? { plane: c.id, x: c.x, z: c.z } : null), ...data });
  S.score = createScore(S, career);
  S.staff = createStaff(S);
  S.service = createService(S);

  const earlyDay = mode === "career" && dayNumber < 4 && !guided;
  S.events = createEvents(S, { weather, quiet: guided, gentle: earlyDay });
  if (guided) S.kit.patience *= 2;
  else if (earlyDay) S.kit.patience *= 1.35;
  const pilot = autopilot ? createAutopilot() : null;

  if (!guided && theme !== false) {
    if (typeof theme === "string") S.theme = buildTheme(theme, S.kit, createRng(hashSeed(`${baseSeed}|themePick|${dayNumber}|${theme}`)));
    else if (theme && typeof theme === "object") S.theme = theme;
    else if (week?.theme) {
      S.theme = buildTheme(week.theme, S.kit, createRng(hashSeed(`${baseSeed}|weekTheme|${week.id}`)));
      if (S.theme && week.airline && S.theme.id === "anniversary") {
        S.theme = { ...S.theme, bonus: { ...S.theme.bonus, airline: week.airline }, params: { ...S.theme.params, airline: week.airline }, schedule: { ...S.theme.schedule, airlineBoost: { [week.airline]: 3.5 }, guaranteeAirline: week.airline } };
      }
    } else if (mode === "career" && !earlyDay) S.theme = pickTheme(baseSeed, dayNumber, S.kit, { prevId: career.lastTheme ?? null });
  }

  const weekSchedule = week ? { flights: week.schedule.flights, night: week.schedule.night, ...(week.schedule.nightGap ? { nightGap: week.schedule.nightGap } : null), specials: !!week.specials, theme: { ...(S.theme ?? {}), schedule: { ...(S.theme?.schedule ?? {}), ...week.schedule, extraFlights: 0, extraNight: 0 } } } : null;
  S.rows = makeSchedule(S.rng, S.kit, { ...VOLUME[S.kit.tier], specials: !!specials && !guided, theme: S.theme, ...(weekSchedule ?? null), ...(earlyDay ? { flights: 4 + dayNumber * 2, even: true, minGap: 44 } : null), ...(guided ? { flights: 3, night: 1, nightAt: 120, first: 27, gap: 52, stays: false } : null) });
  if (S.theme) {
    S.theme = calibrateTheme(S.theme, S.rows);
    state.theme = { id: S.theme.id, params: S.theme.params, bonus: S.theme.bonus };
  }
  if (mode === "career" && !guided && S.kit.tier >= MAX_TIER) {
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
      const c = P.spawnArrival(S, row, S.step === 1 ? Math.max(0, S.t - row.arrAt + F.approachTime(row.type)) * 145 : 0);
      row.plane = c.id; row.status = "air";
    }
    for (const c of S.planes) P.stepPlane(S, c, DT);
    S.service.step(DT);
    S.events.step(DT);
    S.staff.step(DT);
    departures();
    for (let i = S.planes.length - 1; i >= 0; i--) {
      if (!S.planes[i].gone) continue;
      S.planes[i].row.status = "gone";
      S.planes.splice(i, 1); state.planes.splice(i, 1);
    }
    S.score.step(DT);
    if (!state.over && S.rows.every(row => row.status === "gone" || row.status === "night" || (row.plane && find(row.plane)?.climbing && find(row.plane).s > LAST_CLIMB))) finish();
  }
  /** Planes that are cleared but had to wait go as soon as the runway and the next landing allow it. */
  function departures() {
    if (!S.queue.length || S.runway.blocked) return;
    const c = S.queue.find(p => P.canGo(S, p));
    if (!c || !(c.forced || P.gapIsSafe(S, c))) return;
    S.queue.splice(S.queue.indexOf(c), 1);
    P.lineUp(S, c);
  }
  function finish() {
    state.over = true;
    S.emit("dayEnd");
  }

  const find = id => S.planes.find(c => c.id === id);
  const no = reason => ({ ok: false, reason }), yes = { ok: true };
  const answer = {
    land(c) { S.score.answered(c); P.clearToLand(S, c); return yes; },
    stand(c) { const [best] = P.standOptions(S, c); return best ? commands.stand({ stand: best }, c) : no("noStand"); },
    service(c) { S.score.answered(c); S.service.start(c); return yes; },
    push(c) { S.score.answered(c); P.requestPush(S, c); return yes; },
    takeoff(c) {
      S.score.answered(c);
      if (P.canGo(S, c)) P.lineUp(S, c);
      else { c.want = null; c.queued = true; S.queue.push(c); }
      return yes;
    },
  };
  const commands = {
    want(cmd, c) {
      if (c.event) return S.events.fix(c.event.id, cmd.choice) ? yes : no("solving");
      if (c.queued) { c.forced = true; return yes; }
      return c.want ? answer[c.want](c) : no("nothing");
    },
    stand(cmd, c) {
      if (c.stand || !["approach", "final", "landing", "rollout", "taxiIn"].includes(c.phase)) return no("notNow");
      if (!P.standOptions(S, c).includes(cmd.stand)) return no("standTaken");
      if (c.want === "stand") S.score.answered(c);
      P.assignStand(S, c, cmd.stand);
      return yes;
    },
    flyStart(cmd, c) {
      if (c.flying || !c.pub.canFly) return no("notNow");
      if (!c.cleared) answer.land(c);
      S.runway.busyBy = c.id; c.flying = true;
      return yes;
    },
    flyEnd(cmd, c) {
      if (!c.flying) return no("notNow");
      c.flying = false; S.runway.busyBy = null;
      return P.flown(S, c, cmd.result ?? { landed: false }) ? yes : no("wentAround");
    },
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

  /** The want that should be answered first: for the tutorial finger and the keyboard. */
  function focus() {
    let best = null, bestLeft = Infinity;
    for (const c of S.planes) {
      if (!c.pub.want) continue;
      const left = c.event ? c.event.left : c.want === "land" ? (c.toGo - F.DECIDE_AT) / Math.max(60, c.v) : c.wantMax - (S.t - c.wantSince);
      if (left < bestLeft) { bestLeft = left; best = c; }
    }
    return best ? { plane: best.id, want: best.pub.want, left: bestLeft } : null;
  }

  let rest = 0;
  function publish(blend) {
    state.t = S.t; state.clock = clockAt(S.t);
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
