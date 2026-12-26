/* Findel: connects sim, world, render, fly, audio and ui.
 * Hand-landing / challenge / ghost flow lives in fly/flow.js; adaptive iPad scaling in render/scaler.js;
 * pin projection, engine audio cleanup and profile application in render/shell-aux.js. */
import { createStage } from './render/stage.js';
import { createRig, AIRPORT } from './render/camera.js';
import { createBuildingClearance } from './render/buildings.js';
import { createShots } from './render/shots.js';
import { createShowcase } from './render/showcase.js';
import { createActors } from './render/index.js';
import { EVENT_ICON } from './ui/pins.js';
import { createPicker } from './render/pick.js';
import { createGhostView } from './render/ghost.js';
import { createExtraFlow } from './render/extra-flow.js';
import { applyQualityProfile, createPinProjector, createEngineAudio, createGoalTracker, flyOut } from './render/shell-aux.js';
import { createEnv } from './env/index.js';
import { weatherAt, hourAt, careerSeed, FIRST_DAY } from './weather.js';
import { createWorld } from './world/index.js';
import * as models from './models/index.js';
import { createFly } from './fly/index.js';
import { createFlyFlow } from './fly/flow.js';
import { createSim } from './sim/index.js';
import * as careers from './sim/career.js';
import { GOALS } from './sim/goals.js';
import { ENDLESS_GOALS, buyProject } from './sim/endless.js';
import { STAND_BY_ID } from './airport.js';
import { introOf } from './sim/guide.js';
import { isNear, RUN_TIME } from './sim/plane.js';
import { DECIDE_AT } from './sim/flight.js';
import { lookAhead, somethingToDo } from './skip.js';
import { HAND_JOBS } from './sim/hands.js';
import { cityName, translate } from './i18n/index.js';
import { createUI } from './ui/index.js';
import { moneyText } from './ui/dom.js';
import { reduceDayReport, mergeGoals } from './ui/logbook-data.js';
import { createAudio } from './audio/index.js';
import { load, store, onCloud, loadSettings, loadLogbook, storeLogbook, loadChallenges, storeChallenges } from './save.js';

const THREE = window.THREE, root = document.documentElement, $ = (id) => document.getElementById(id);
const boot = window.__findelLoad || { set() {}, done() {}, fail() {} };
const later = () => new Promise((r) => setTimeout(r, 0));
const testing = new URLSearchParams(location.search).has('test');
const FADE_MS = 360, SCENE_S = 1 / 60;
const HOME_CITY = 'Lëtzebuerg';
const TICKED = new Set(['landed', 'parked', 'serviceDone', 'departed']);      // the airport did it: a tick at the plane, no message
const ACTIVITY = { marshal: 'marshaller', push: 'pushback', takeoff: 'takeoff', fuel: 'fuel' };
const STAND_CHOICES = 4, LEAD_S = 16, ROLL_OUT = 22;                           // a hand landing in the day: seconds of approach, m/s at which it is over
const CAMERA_CARD_S = 25;
const CAM = { hold: 6, opening: 4.5, keep: 6, look: 200, bus: 150 };        // the player's own view lasts this long after the last touch
const SKIP = { after: 2, before: 1, rate: 8, most: 40, share: 4, ramp: 0.8, lesson: 3 };     // a wait is skipped: seconds, seconds, times, times, seconds …
const VEHICLE_ICONS = ['bags', 'fuel', 'stairs', 'bus', 'catering'], LESSON_ON_CARD = ['runwayOrder', 'vehicle', 'standNear', 'event'];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

async function start() {
  boot.set(0.12, 'code');
  const response = await fetch('/pb/findel/data/site.json'); if (!response.ok) throw new Error('site.json ' + response.status);
  const site = await response.json(); boot.set(0.24, 'world'); await later();

  // ---- parts ----
  const settings = { ...loadSettings() }, gfx = window.ArcadeGfx;
  const autoBase = () => (gfx ? gfx.level() : 'medium');
  const wanted = () => (settings.quality === 'auto' ? autoBase() : settings.quality);
  const lang = window.SiteLang || { get: () => 'lb', onChange() {} };
  let career = load() || null, weekDayCareer = null;
  let logbook = loadLogbook();
  if (career?.goals?.length || career?.endless?.goals?.length) {
    logbook = mergeGoals(logbook, [...(career.goals ?? []), ...(career.endless?.goals ?? [])]);
  }
  let challengeMedals = loadChallenges();
  const allGoals = () => (career?.tier >= careers.MAX_TIER || career?.endless?.goals?.length ? [...GOALS, ...ENDLESS_GOALS] : GOALS);

  const canvas = $('view');
  const stage = createStage(THREE, { canvas, quality: wanted(), qualityChoice: settings.quality, fixedQuality: testing });
  stage.loading = true;
  const env = createEnv(THREE, { scene: stage.scene, renderer: stage.renderer, quality: stage.quality, time: 19.4, weather: 'sun' });
  const world = createWorld(THREE, { site, quality: stage.quality, stage: career }); stage.scene.add(world.group);
  boot.set(0.4, 'world'); await later(); if (world.ready) await world.ready; boot.set(0.62, 'world'); await later();
  const audio = createAudio(window); audio.set({ sound: settings.sound, music: settings.music });
  const actors = createActors(THREE, { stage, env, world, models, quality: stage.quality }); actors.mirror.add(world.group);
  const ghostView = createGhostView(THREE, { scene: stage.scene, models, groundY: world.groundY }); ghostView.setEnabled(settings.ghost === true);
  let shots = null;
  const clearance = createBuildingClearance(site, world.groundY);
  const rig = createRig(THREE, { camera: stage.camera, canvas, groundY: world.groundY, clearance, onTap: tap, onMove() { shots?.cancel(); hold = CAM.hold; auto = null; moved = true; }, onHome() { pinned = false; peeking = null; back(); shots?.go('overview', 1.4); }, onLost() { if (mode === 'day') back(); },
    onUse: (kind, amount) => ui.cameraUsed(kind, amount) });
  shots = createShots({ rig });
  const pick = createPicker(THREE, { stage, planes: actors.planes, stands: STAND_BY_ID });
  const showcase = createShowcase(THREE, { scene: stage.scene, models, rig, shots, groundY: world.groundY });
  const fly = createFly({ THREE, scene: stage.scene, world, models, env, audio, lang, quality: stage.quality }); $('shell').appendChild(fly.hud); fly.hud.hidden = true;
  const ui = createUI({ root: $('shell'), lang, audio, on: act });
  ui.setLogbook(logbook, allGoals()); ui.setChallenges(challengeMedals);
  const pinProj = createPinProjector({ pick, actors, ui, describe }), engAudio = createEngineAudio({ audio, stage });
  boot.set(0.78, 'light'); await later();

  // ---- state ----
  let mode = 'title', sim = null, demo = null, kind = 'career', speed = 1, paused = false, chosen = null, signed = null, report = null, hand = null, cameraCard = false, cameraLeft = 0, daySeed = 1, runTicket = null;
  const owned = (c) => careers.kitOf(c || careers.newCareer()).stands, activeCareer = () => (kind === 'week' ? weekDayCareer : career);
  const spot = {};
  let makeSim = null, log = [];
  const troubled = new Set();
  const paidFor = new Map();                                      // event id -> what solving it brought                                   // how today was started and what the player did: for the look-ahead
  let auto = null, moved = false, pinned = false, shown = null;       // the camera: who steers, did the player, his overview, what the director looks at
  let calm = 0, hold = 0, ramp = 0, look = null, ahead = null, forced = false, lessonFor = 0, lessonId = null, cutAt = 0, asked = '', hovered = null;
  let lastSky = '', frozen = false, fading = null, welcome = null;

  /** a weather the player chose wins; on random the day may bring its own (the first snow) */
  const weatherChoice = () => (settings.weather && settings.weather !== 'random' ? settings.weather : sim?.state.weatherHint ?? 'random');
  function sky(minute, instant = false) {
    if (frozen) return;
    const weather = weatherAt(weatherChoice(), daySeed, minute), time = hourAt(settings.time, minute), key = `${weather}|${time.toFixed(2)}`;
    if (key === lastSky && !instant) return; lastSky = key; env.set({ weather, time, instant }); audio.ambience(env);
  }
  env.onFlash = () => audio.play('thunder');

  const cover = $('cover');
  function fade(work, { supersede = false } = {}) {
    if (fading) { if (!supersede) return false; clearTimeout(fading); fading = null; }
    cover.classList.add('on');
    fading = setTimeout(() => { fading = null; try { work(); } finally { cover.classList.remove('on'); } }, testing ? 20 : FADE_MS);
    return true;
  }
  function save() { const s = store(career); if (!s.ok) { console.warn('[findel] save failed', s.reason); ui.toast('saveFail'); } }
  const goalTracker = createGoalTracker({
    ui, goals: GOALS, testing,
    getCareer: () => career, setCareer: (c) => { career = c; },
    getLogbook: () => logbook, setLogbook: (l) => { logbook = l; },
    saveCareer: save, storeLogbook,
  });
  function clearTimers() { goalTracker.clearTimers(); }
  function dropHand() { $('shell').removeAttribute('data-handjob'); hand?.button?.remove(); if (hand) actors.planes.hidden.delete(hand.id); hand = null; }

  // ---- hand-landing, challenge, ghost & replay flow ----
  const flyFlow = createFlyFlow({
    THREE, fly, ghostView, stage, actors, rig, shots, env, audio, ui, world, models, host: $('shell'), lang, fade,
    onFreeze(v) { frozen = v; if (!v) lastSky = ''; },
    onRecordLanding: goalTracker.recordLanding,
    onStopEngines: engAudio.stopAll,
    onChallengeStart(ch) { clearTimers(); mode = 'challenge'; demo = null; frozen = true; env.set({ ...ch.env, instant: true }); audio.ambience(env); },
    onSaveMedals(id, medals, mergeFn) { challengeMedals = mergeFn(challengeMedals, id, medals); storeChallenges(challengeMedals); ui.setChallenges(challengeMedals); return challengeMedals; },
    onChallengeDone({ ch, ev, result, results, newBest, nextChallenge }) {
      mode = 'practice'; if (!demo) startDemo();
      daySeed = FIRST_DAY; shots.owned = owned(career); shots.title(); rig.enabled = false; sky(19.3 * 60, true);
      ui.screen('challengeResult', { challenge: ch, evaluation: ev, result, results, medals: challengeMedals, newBest, nextChallenge });
      goalTracker.flush();
    },
    onPracticeDone() { openPractice(); goalTracker.flush(); },
    onDayFlyDone(id, result) {
      if (!sim || mode !== 'day') return;
      // a go-around or leaving costs nothing: the airport lands it
      backToDay(id, { type: 'flyEnd', plane: id, result: result.landed ? result : { skipped: true } }, (result.landed && result.stars) || null);
      if (!result.landed) ui.toast('helped');
      goalTracker.flush();
    },
  });

  // ---- extra activities flow ----
  const extraFlow = createExtraFlow({
    THREE, stage, world, models, env, audio, ui, host: $('shell'), lang,
    getCareer: () => career,
    setCareer: (c) => { career = c; },
    saveCareer: save,
    getLastRecording: () => flyFlow.lastLandingRecording,
    onFreeze(v) { frozen = v; if (!v) lastSky = ''; },
    onEnter() {
      clearTimers(); flyFlow.endFly(); shots.cancel(); engAudio.stopAll();
      mode = 'extra'; sim = null; demo = null; paused = true; chosen = null; runTicket = null;
      actors.clear(); world.standMarks.hide(); setBoard(null); rig.enabled = false;
    },
    onExit({ screen = 'practice', openTab = 'activities' } = {}) {
      mode = 'practice'; if (!demo) startDemo();
      daySeed = FIRST_DAY; world.setStage(career); shots.owned = owned(career); shots.title();
      rig.enabled = false; stage.view = null; sky(19.3 * 60, true);
      if (screen === 'practice') {
        ui.screen('practice', { tab: openTab, tier: career?.tier ?? 1, extras: career?.extras ?? {}, medals: challengeMedals, ghost: settings.ghost === true });
      }
    },
  });

  // ---- screens & day lifecycle ----
  function startDemo() {
    world.setStage(career); actors.clear(); engAudio.stopAll();
    demo = createSim({ save: career, day: 2, seed: 77, mode: 'career', autopilot: true });
    for (let i = 0; i < 10; i++) demo.step(10); demo.events();
  }
  function resetScene(nextMode) {
    clearTimers(); flyFlow.endFly(); extraFlow.cancel(); shots.cancel(); engAudio.stopAll();
    mode = nextMode; sim = null; showcase.clear(); paused = false; chosen = null; runTicket = null; dropHand();
    ui.tutorial(null); ui.day.reset(); world.standMarks.hide(); setBoard(null);
  }
  function title(instant) {
    const show = () => {
      resetScene('title'); startDemo(); daySeed = FIRST_DAY; shots.owned = owned(career); shots.title(); rig.enabled = false; stage.view = null; sky(19.3 * 60, true);
      ui.screen('title', { hasSave: !!career, day: career ? career.day : 1, best: career ? career.best : 0, logbook, goals: allGoals(), medals: challengeMedals });
    };
    if (instant) show(); else fade(show, { supersede: true });
  }
  function openPractice(tab = 'landings') {
    resetScene('practice'); if (!demo) startDemo(); daySeed = FIRST_DAY; shots.owned = owned(career); shots.title(); rig.enabled = false; stage.view = null; sky(19.3 * 60, true);
    ui.screen('practice', { tab, tier: career?.tier ?? 1, extras: career?.extras ?? {}, medals: challengeMedals, ghost: settings.ghost === true });
  }
  const setBoard = (board) => window.Arcade && window.Arcade.setBoard && window.Arcade.setBoard(board);
  const week = () => careers.weekSeed(Date.now());
  function prepare(next) {
    resetScene('daystart'); kind = next; weekDayCareer = kind === 'week' ? careers.weekCareer() : null;
    const c = activeCareer(), tutorial = kind === 'career' && c.day === 1, specials = kind === 'career' && !tutorial && c.tier >= 2;
    daySeed = tutorial ? FIRST_DAY : kind === 'week' ? week() : careerSeed(c.seed, c.day);
    const weather = weatherAt(settings.weather, daySeed, 700);
    const seed = week();
    makeSim = kind === 'week' ? () => createSim({ seed, mode: 'week', weather }) : () => createSim({ save: c, weather, specials });
    sim = makeSim(); log = [];
    const command = sim.command, steps = sim; sim.command = (cmd) => { log.push([steps.inner.step, cmd]); return command(cmd); };
    troubled.clear(); auto = shown = null; moved = pinned = false; asked = offered = ''; peeking = null; hovered = null; calm = ramp = 0; hold = CAM.opening; look = ahead = null; forced = false;
    cameraCard = tutorial; demo = null; paused = true; actors.clear(); world.setStage(c); shots.owned = owned(c);
    sky(360, true); rig.enabled = false; const p = shots.pose('overview'); rig.jump({ ...p, yaw: p.yaw + 0.35, dist: p.dist * 1.25 });
    ui.screen('daystart', {
      week: kind === 'week', day: kind === 'week' ? week() % 52 + 1 : c.day,
      flights: sim.state.schedule, forecast: { weather: weatherAt(weatherChoice(), daySeed, 360), time: settings.time },
      newAirline: kind === 'week' ? null : signed,
      theme: sim.state.theme, endless: sim.state.endless, weekInfo: sim.state.week,
    });
    welcome = signed; signed = null;
  }
  function begin() {
    mode = 'day'; paused = false; speed = ui.speed || 1; setBoard(kind === 'week' ? { id: 'findel-week', name: 'Findel', format: 'findel' } : null);
    if (window.Arcade) window.Arcade.startRun(); runTicket = {};
    ui.screen('hud', { career: activeCareer() }); ui.hud(sim.state, activeCareer());
    rig.enabled = true; sim.step(0.034); actors.update(sim.state, 0, 0);
    const first = sim.state.planes.find((p) => p.y > 60); shots.opening(first ? (dist) => follow(first.id, dist, true) : null);
    if (!cameraCard) ui.controls(true);                       // on the first day the camera card waits until the first plane is down
    extraFlow.preload().catch((e) => console.warn('[findel] hand jobs did not load', e.message));
  }
  function finish() {
    clearTimers(); mode = 'report'; shots.cancel(); const r = sim.report(), before = career;
    chosen = null; dropHand(); ui.tutorial(null); ui.day.reset(); world.standMarks.hide();
    if (runTicket && window.Arcade) { window.Arcade.score(Math.round(r.points)); window.Arcade.gameOver(Math.round(r.points)); runTicket = null; }
    const day = kind === 'week' ? week() % 52 + 1 : before.day, record = kind !== 'week' && before.best > 0 && r.points > before.best;
    let newGoals = [], contractRewards = [];
    if (kind !== 'week') {
      const next = careers.applyReport(before, r); career = next.career; contractRewards = next.contractRewards ?? [];
      logbook = reduceDayReport(logbook, r, { schedule: sim.state.schedule, planes: sim.state.planes, career, goals: [...(career.goals ?? []), ...(career.endless?.goals ?? [])] });
      newGoals = goalTracker.unlock(r);
      // "Best day" is the same number as "earned today" on the report: goals and wishes included.
      const earned = career.money - before.money;
      logbook = { ...logbook, rec: { ...logbook.rec, money: Math.max(logbook.rec.money, Math.round(earned)) } };
      if (!newGoals.length) save();
      storeLogbook(logbook); ui.setLogbook(logbook, allGoals());
      for (const id of next.unlocks) ui.toast('unlock', { name: careers.AIRLINES[id].name });
    } else { logbook = reduceDayReport(logbook, r, { schedule: sim.state.schedule, planes: sim.state.planes }); storeLogbook(logbook); ui.setLogbook(logbook, allGoals()); }
    report = r; audio.play('dayEnd'); shots.go('overview', 3);
    ui.screen('report', { report: r, day, record, career, week: kind === 'week', goals: newGoals, contractRewards });
  }
  function airport() { if (kind === 'week' || !career) return title(); clearTimers(); mode = 'airport'; sim = null; demo = null; actors.clear(); engAudio.stopAll(); rig.enabled = false; shots.owned = owned(career); shots.go('overview', 1.6); ui.screen('airport', { career, day: career.day, logbook, goals: allGoals() }); }

  // ---- player taps & UI actions ----
  const plane = (id) => sim && sim.state.planes.find((p) => p.id === id);
  const eventById = (id) => sim && sim.state.events.find((e) => e.id === id && !e.solving);
  function send(cmd) { const r = sim.command(cmd); if (!r.ok) { const known = { noStand: 'noStand', noVehicle: 'noVehicle', busy: 'busy' }; if (known[r.reason]) ui.toast(known[r.reason]); } else if (cmd.type === 'fix') { const list = sim.events(); paidFor.set(cmd.event, list.reduce((n, e) => n + (e.type === 'money' ? e.amount || 0 : 0), 0)); heard(list, translate(lang.get(), `event.${sim.state.events.find((e) => e.id === cmd.event)?.kind}.title`)); } return r; }
  function choose(id) {
    const p = id == null ? null : plane(id), list = p && p.ask?.kind === 'stand' ? sim.standOptions(id) : [];
    chosen = list.length ? { id, list } : null; if (!chosen) { world.standMarks.hide(); return; }
    world.standMarks.show(list.slice(0, STAND_CHOICES), list[0]);
  }
  function takeStand(stand) { if (chosen && send({ type: 'stand', plane: chosen.id, stand }).ok) { audio.play('success'); choose(null); } }
  function wantTap(id) {
    const p = plane(id); if (!p || !p.want || p.want === 'fix') return;      // what happened is answered on the card
    audio.play('tap'); send({ type: 'want', plane: id }); if (chosen && chosen.id === id) choose(null);
  }
  function tap(cx, cy) {
    if (mode !== 'day' || paused || flyFlow.flying) return;
    const box = canvas.getBoundingClientRect(), x = cx - box.left, y = cy - box.top;
    if (chosen) { const stand = pick.stand(x, y, chosen.list); if (stand) { takeStand(stand); return; } }
    const bus = busAt(x, y); if (bus) { audio.play('tap'); peekBus(bus); return; }      // a bus stands close to its plane: the finger on it means the bus
    const id = pick.plane(x, y); if (id == null) return;
    const p = plane(id); if (p && p.want && p.want !== 'fix') wantTap(id); else if (p) { audio.play('tap'); peekAt(p); }
  }

  // ---- jobs by hand: the day stands still while one runs ----
  const handPreset = (p, job) => {
    const base = { id: 'job', order: 2, type: p.type, airline: p.airline };
    if (job === 'marshal') return { ...base, standId: p.stand, start: 42, sway: 0.6, cruise: 4.2, creep: 1.7, brake: p.size === 'S' ? 2.3 : 2 };
    if (job === 'push') return { ...base, standId: p.stand, boost: 1.5, limit: 40 };
    if (job === 'fuel') return { ...base, standId: p.stand };
    return { ...base, order: 1, boost: 1.6, dir: sim.state.runway.dir, difficulty: 'easy', wind: { dir: 0, kt: 2, gust: 0 }, env: null, vrMul: 0.92, climbDeg: 6, gates: 1, centreTol: 7, vrTol: 14 };
  };
  /** a job by hand draws its own tug and truck: the airport's vehicles at that plane stay out of the picture */
  const handsOff = (state) => {
    const p = hand && hand.job !== 'fly' && plane(hand.id);
    return p ? { ...state, vehicles: state.vehicles.filter((v) => Math.hypot(v.x - p.x, v.z - p.z) > 70) } : state;
  };
  const handFree = () => mode === 'day' && !paused && !flyFlow.flying && !extraFlow.active && !fading;
  function startHand(id, again = false) {
    if (!handFree()) return; const p = plane(id); if (!p?.hand) return;
    const job = p.hand; audio.play('tap'); choose(null); paused = true;
    if (!ui.day.howto(job, () => enterHand(id, job), again)) enterHand(id, job);
  }
  function skipHand(id) {
    if (!handFree()) return; const p = plane(id); if (!p?.hand) return; audio.play('tap');
    if (p.hand === 'fly') { if (send({ type: 'flyStart', plane: id }).ok) send({ type: 'flyEnd', plane: id, result: { skipped: true } }); }
    else if (send({ type: 'handStart', plane: id, job: p.hand }).ok) send({ type: 'handEnd', plane: id, job: p.hand, result: { stars: 0, done: false } });
  }
  function enterHand(id, job) {
    paused = false; const p = plane(id); if (!p || p.hand !== job) return;
    const preset = job === 'fly' ? null : handPreset(p, job), before = sim.state.money;
    if (!send(job === 'fly' ? { type: 'flyStart', plane: id } : { type: 'handStart', plane: id, job }).ok) return;
    hand = { id, job, before, button: null }; ui.day.clear(); ui.controls(false); shots.cancel();
    $('shell').toggleAttribute('data-handjob', true);
    if (job === 'fly') {
      if (!flyFlow.startFly({ type: p.type, airline: p.airline, dir: sim.state.runway.dir, difficulty: 'easy', view: 'chase', lead: LEAD_S, stopAt: ROLL_OUT }, id)) { send({ type: 'flyEnd', plane: id, result: { skipped: true } }); hand = null; return; }
      const out = hand.button = document.createElement('button'); out.type = 'button'; out.className = 'fi-b fi-job-out'; out.textContent = `← ${translate(lang.get(), 'hand.leave')}`;
      out.addEventListener('click', () => { audio.play('back'); flyFlow.endFly(); backToDay(id, { type: 'flyEnd', plane: id, result: { skipped: true } }, null); ui.toast('helped'); });
      ui.node.appendChild(out); return;
    }
    paused = true;
    fade(() => {
      ui.screen('none'); rig.enabled = false; actors.planes.hidden.add(id);
      actors.update(handsOff(sim.state), 0, 0);
      extraFlow.start(ACTIVITY[job], null, { preset, done: (res) => {
        const done = Boolean(res), stars = !done || res.facts?.retry ? 0 : res.stars;   // out of time: the airport tries again, nothing earned
        fade(() => { backToDay(id, { type: 'handEnd', plane: id, job, result: { stars, done } }, done ? stars : null); if (!stars) ui.toast('helped'); }, { supersede: true });
      } }).catch((e) => { console.warn('[findel] hand job failed', e); ui.toast('jobFail'); backToDay(id, { type: 'handEnd', plane: id, job, result: { stars: 0, done: false } }, null); });
    });
  }
  /** back at the same plane, with what the job paid */
  function backToDay(id, command, stars) {
    const before = hand?.before ?? sim.state.money; dropHand();
    paused = false; ui.screen('hud', { career: activeCareer() }); rig.enabled = true; stage.view = null;
    send(command); sim.step(0.034); heard(sim.events(), command.job ? translate(lang.get(), `gain.${command.job}`) : translate(lang.get(), 'gain.fly')); actors.update(sim.state, 0, 0);
    if (mode !== 'day') return;
    back();
    const paid = Math.round(sim.state.money - before);
    if (stars != null && (stars || paid < 0)) ui.day.result(stars, paid);      // botched costs, and says so
  }

  // ---- what the screen says about the day ----
  const otherCity = (p) => cityName(lang.get(), p.from === HOME_CITY ? p.to : p.from);
  /** what one sign over a plane needs beyond the sim's fields */
  function describe(pin, p, state) {
    pin.skip = HAND_JOBS.includes(p.hand);      // every offer can be passed on at once
    pin.again = Boolean(p.hand) && ui.day.knows(p.hand);
  }

  // ---- the camera: the airport, never the fields ----
  const inAirport = (g) => g.x >= AIRPORT.x[0] && g.x <= AIRPORT.x[1] && g.z >= AIRPORT.z[0] && g.z <= AIRPORT.z[1];
  /** the director takes over again in the next frame */
  function back() { auto = shown = null; moved = false; rig.unfollow(); }
  const viewName = () => (peeking ? 'plane' : pinned ? 'overview' : moved ? 'mine' : 'auto');
  /** the button: whatever is on, one tap gives Auto; from Auto it gives the overview, which stays */
  function cameraButton() {
    shots.cancel(); hold = 0;
    if (viewName() !== 'auto') { pinned = false; peeking = null; back(); return; }
    pinned = true; auto = shown = null; rig.unfollow(); shots.go('overview', 1.2);
  }
  const MOVING = new Set(['landing', 'rollout', 'takeoff', 'pushback', 'lineup']);
  const airborne = (a) => a.y > 15 || !inAirport(a);
  /** how much there is to see: a plane that asks, one that moves, a bus with people, one being served, any; far out last */
  function worth(state, key) {
    if (typeof key === 'string') { const v = state.vehicles.find((q) => `bus:${q.id}` === key); return v && v.pax > 0 && inAirport(v) ? 4 : 0; }
    const p = state.planes.find((q) => q.id === key), a = p && actors.planes.get(key); if (!a || p.phase === 'climb') return 0;
    if (p.hand || (p.want && p.want !== 'fix')) return 6;
    if (airborne(a)) return 1;
    return MOVING.has(p.phase) || p.speed > 1 ? 5 : p.service ? 3 : 2;
  }
  /** Auto: always one plane or bus at a size you can read */
  function direct(state) {
    if (peeking && (rig.following !== peeking.id || (offered && hold <= 0))) endPeek();      // a job waits: back to it after a look
    ui.day.peek(peeking?.who ?? null);
    if (peeking || pinned || model || hold > 0 || rig.busy || rig.flying) return;
    let best = null, rank = 0;
    for (const key of [...state.planes.map((p) => p.id), ...state.vehicles.filter((v) => v.kind === 'bus').map((v) => `bus:${v.id}`)]) { const w = worth(state, key); if (w > rank) { rank = w; best = key; } }
    const now = shown != null && rig.following === shown ? worth(state, shown) : 0, since = (performance.now() - cutAt) / 1000;
    if (best == null) { if (auto !== 'rest') { auto = 'rest'; shown = null; shots.go('overview', 1.4); } return; }
    // stay on the picture unless something clearly better turns up, or it is dull and has been on for a while
    if (now && !(rank > now && (since > 2 || rank === 6)) && !(now < 4 && rank >= now && best !== shown && since > CAM.keep)) return;
    shots.cancel(); auto = 'action'; shown = best; cutAt = performance.now(); moved = false;
    if (typeof best === 'string') { followBus(state.vehicles.find((v) => `bus:${v.id}` === best).id, CAM.bus); return; }
    const far = airborne(actors.planes.get(best));      // start with it in the picture, not on the way to it
    follow(best, CAM.look, far, far);
  }

  // ---- the decision card ----
  const one = {}, badgeList = [];
  const screenOf = (id, out) => { const a = actors.planes.get(id); if (!a) return null; pick.project(a.x, a.y + 5, a.z, out); return out.behind ? null : out; };
  const secondsToDecide = (id) => { const c = sim.inner.planes.find((q) => q.id === id); return c ? Math.max(0, (c.toGo - DECIDE_AT) / Math.max(60, c.v)) : 0; };
  /** the question that is open, as the card shows it; null = none */
  const minutesLeft = (p) => Math.max(5, Math.round(p.etaS * sim.state.minPerS / 5) * 5);
  function askModel(state) {
    const code = lang.get(), say = (key, vars) => translate(code, key, vars);
    if (chosen) {
      const p = plane(chosen.id); if (p?.ask?.kind !== 'stand') return null;
      return {
        key: `stand:${p.id}:${chosen.list.join()}`, kind: 'stand', planes: [p], question: say('ask.q.stand', { city: otherCity(p) }), time: p.patience,
        options: chosen.list.slice(0, STAND_CHOICES).map((id) => ({ id, tile: id, icon: 'stand', title: say(isNear(id) ? 'stand.near' : 'stand.far'), line: say(isNear(id) ? 'stand.nearWhy' : 'stand.farWhy') })),
      };
    }
    let first = null, second = null;
    for (const p of state.planes) if (p.ask && p.ask.kind !== 'stand' && p.ask.against != null) { first = p; break; }
    if (first) second = plane(first.ask.against);
    if (!second) return eventModel(state, say);
    if (first.want === 'land') [first, second] = [second, first];                  // the one on the ground stands left
    const kind = first.ask.kind, vehicle = first.ask.vehicle, name = vehicle ? say(`item.${vehicle}`) : '';
    const line = (p, other) => {
      if (kind === 'vehicle') return p.late ? say('ask.late') : say('ask.leavesIn', { n: minutesLeft(p) });
      if (p.want === 'land') return say('ask.waitsAbout', { city: otherCity(other), n: Math.max(10, Math.round((secondsToDecide(p.id) + 12) / 5) * 5) });
      return say(secondsToDecide(other.id) < RUN_TIME[p.size] + 2 ? 'ask.around' : 'ask.noWait', { city: otherCity(other) });
    };
    const option = (p, other) => ({ id: String(p.id), airline: p.airline, type: p.type, title: otherCity(p), icon: kind === 'vehicle' ? (VEHICLE_ICONS.includes(vehicle) ? vehicle : 'vehicle') : p.want === 'land' ? 'land' : 'takeoff', line: line(p, other) });
    return { key: `${kind}:${first.id}:${second.id}`, kind, planes: [first, second], question: say(`ask.q.${kind}`, { vehicle: name }), time: first.patience, options: [option(first, second), option(second, first)] };
  }
  /** something happened: both choices with what they cost and bring */
  function eventModel(state, say) {
    const e = state.events.find((q) => !q.solving && q.options?.length > 1); if (!e) return null;
    const line = (o) => [say('choice.time', { n: Math.max(1, Math.round(o.seconds)) }), o.money > 0 ? say('choice.earn', { money: moneyText(o.money) }) : o.money < 0 ? say('choice.cost', { money: moneyText(-o.money) }) : say('choice.free'),
      o.happy >= 0.04 ? say('choice.happy') : o.happy < 0 ? say('choice.unhappy') : null].filter(Boolean).join(' · ');
    return { key: `event:${e.id}`, kind: 'event', event: e, planes: [], question: say(`event.${e.kind}.title`), text: say(`event.${e.kind}.text`), time: e.left / e.total,
      options: e.options.map((o) => ({ id: o.id, icon: EVENT_ICON[e.kind] ?? 'fix', title: say(`event.${e.kind}.${o.id}`), line: line(o) })) };
  }
  /** look at what the question is about; never at the middle between a plane far out and one on the ground */
  function lookAt(model) {
    shots.cancel(); auto = 'ask';
    const [a, b] = model.planes;
    if (model.kind === 'event') {
      const { event: e } = model, job = sim.state.planes.find((p) => p.hand);
      if (job) { const at = actors.planes.get(job.id), far = Boolean(at) && airborne(at); follow(job.id, CAM.look, far, far); }      // the card says it all, the job has to be seen
      else if (e.plane != null) follow(e.plane, 190); else rig.follow(`ev:${e.id}`, (out) => { out.x = e.x; out.y = 0; out.z = e.z; return true; }, 220, false);
    } else if (model.kind === 'runway') follow(a.id, 210);                   // the departure waits at the end of the runway
    else if (model.kind === 'vehicle') {
      const pa = actors.planes.get(a.id), pb = actors.planes.get(b.id);
      if (pa && pb) rig.flyTo(rig.frame([pa, pb], { margin: 0.75, top: 0.6, bottom: 0.1 }), 1.2);
    } else rig.flyTo(rig.frame(model.options.map((o) => STAND_BY_ID[o.id]), { margin: 0.75, top: 0.6, bottom: 0.05 }), 1.2);
  }
  let model = null;
  function drawChoices(state, slow) {
    const asking = state.planes.find((p) => p.ask?.kind === 'stand')?.id ?? null;
    if (asking !== (chosen?.id ?? null)) choose(asking);
    if (slow || !model !== !(chosen || state.planes.some((p) => p.ask) || state.events.some((e) => !e.solving))) { model = askModel(state); ui.day.ask(model); }
    const key = model?.key ?? '';
    if (key !== asked) { const had = asked; asked = key; hovered = null; if (model) { peeking = null; moved = pinned = false; lookAt(model); } else if (had && auto === 'ask') back(); }
    badgeList.length = 0;
    if (model?.kind !== 'event') model?.options.forEach((o, i) => {
      const at = model.kind === 'stand' ? (pick.project(STAND_BY_ID[o.id].x, 2, STAND_BY_ID[o.id].z, one), one.behind ? null : one) : screenOf(Number(o.id), one);
      if (at && at.sx > 24 && at.sx < stage.size.w - 24 && at.sy > 70 && at.sy < stage.size.h - 24 && ui.free(at.sx, at.sy)) {
        let x = at.sx; while (badgeList.some((b) => b && Math.abs(b.x - x) < 42 && Math.abs(b.y - at.sy) < 42)) x += 42;      // stands side by side: no disc hides another
        badgeList[i] = { id: o.id, x, y: at.sy, on: hovered === o.id };
      }
    });
    ui.day.badges(badgeList);
  }
  function hover(id) {
    hovered = id;
    if (chosen) world.standMarks.show(chosen.list.slice(0, STAND_CHOICES), id ?? chosen.list[0]);
  }
  /** what the answer meant: said right after it */
  function verdict(kind, first, other) {
    const vars = { city: otherCity(first), other: otherCity(other) };
    if (kind === 'vehicle') { const gap = minutesLeft(other) - minutesLeft(first); return [gap > 0 || (first.late && !other.late) ? 'firstRight' : gap < 0 ? 'firstWrong' : 'firstEven', vars]; }
    if (other.want === 'land') return [secondsToDecide(other.id) < RUN_TIME[first.size] + 2 ? 'runwayAround' : 'runwayRight', vars];
    return ['runwayEven', vars];
  }
  function pickAnswer(id) {
    if (model?.kind === 'event') { if (send({ type: 'fix', event: model.event.id, choice: id }).ok) audio.play('tap'); }
    else if (chosen) takeStand(id);
    else {
      const first = plane(Number(id)), other = model?.planes.find((p) => String(p.id) !== String(id));
      const said = first && other && verdict(model.kind, first, other);
      wantTap(Number(id)); if (said) ui.toast(...said);
    }
  }

  // ---- nothing to do: time runs, the camera shows the airport ----
  function stopSkip() { calm = 0; look = ahead = null; forced = false; ramp = 0; ui.day.skip(null); return 1; }
  /** how much faster than the player's own speed the day runs in this frame */
  function skipRate(state, real) {
    if (state.lesson?.id !== lessonId) { lessonId = state.lesson?.id ?? null; lessonFor = 0; } else lessonFor += real;
    if (somethingToDo(state) || (state.lesson && lessonFor < SKIP.lesson) || ui.day.asking || chosen || rig.busy || hold > 0) return stopSkip();
    calm += real;
    if (calm < SKIP.after) return 1;
    if (!settings.skip && !forced) { ui.day.skip(translate(lang.get(), 'skip.now'), true); return 1; }
    if (!ahead) {
      look ??= lookAhead(makeSim, log, sim.inner.step);
      const r = look.next(); if (!r.done) return 1;
      look = null; ahead = { ...r.value, total: (r.value.step - sim.inner.step) / 30 };
    }
    const left = (ahead.step - sim.inner.step) / 30 - SKIP.before;
    if (left <= 0) { if (!ahead.found) ahead = null; else { ramp = 0; ui.day.skip(null); } return 1; }
    ramp = Math.min(1, ramp + real / SKIP.ramp);
    const most = clamp(ahead.total / SKIP.share, SKIP.rate, SKIP.most), rate = Math.min(1 + (most - 1) * ramp * ramp * (3 - 2 * ramp), 1 + left * 1.5);
    ui.day.skip(translate(lang.get(), 'skip.on'), false);
    return rate;
  }
  // ---- tapping a flight, a plane or a bus: go and see; an offer by hand: the camera goes there ----
  let peeking = null, offered = '';
  function peekAt(p) {
    shots.cancel(); auto = shown = null; moved = pinned = false; hold = CAM.hold;
    peeking = { id: p.id, who: `${p.flight} · ${otherCity(p)}` }; const a = actors.planes.get(p.id); follow(p.id, CAM.look, Boolean(a) && airborne(a), true);
  }
  function peekBus(v) {
    shots.cancel(); auto = shown = null; moved = pinned = false; hold = CAM.hold;
    peeking = { id: `bus:${v.id}`, who: translate(lang.get(), 'item.bus') }; followBus(v.id, 150);
  }
  function endPeek() { peeking = null; hold = 0; back(); }
  function tapFlight(flight) {
    const p = sim.state.planes.find((q) => q.flight === flight);
    if (p) peekAt(p); else ui.toast('notHere', { flight });
  }
  /** the bus under the finger, if any: as big as it looks, at least a finger tip */
  function busAt(x, y) {
    let best = null, near = Infinity;
    for (const v of sim.state.vehicles) {
      if (v.kind !== 'bus') continue;
      pick.project(v.x, 2, v.z, spot); if (spot.behind) continue;
      const sx = spot.sx, sy = spot.sy, d = Math.hypot(sx - x, sy - y); pick.project(v.x + 7, 2, v.z + 7, spot);      // about half a bus, on screen
      if (d < Math.max(24, Math.hypot(spot.sx - sx, spot.sy - sy)) && d < near) { near = d; best = v; }
    }
    return best;
  }
  /** an offer passed or ran out: nothing to wait for any more */
  function watchOffer(state) {
    const p = state.planes.find((q) => q.hand), key = p ? `${p.id}:${p.hand}` : '';
    if (key === offered) return;
    if (offered && !p) { calm = SKIP.after; hold = 0; }
    offered = key; if (!p) return;
    if (peeking) endPeek();
    if (model?.kind === 'event') lookAt(model);
  }

  /** what the tower lead talks about, as a box on the screen */
  function lessonBox(lesson) {
    const root = ui.node.getBoundingClientRect(), boxes = [];
    const add = (el) => { const r = el?.getBoundingClientRect(); if (r?.width) boxes.push([r.left - root.left, r.top - root.top, r.right - root.left, r.bottom - root.top]); };
    const pinParts = (id) => { for (const e of ui.node.querySelectorAll(`.fi-pin:not([hidden])[data-id="${id}"] button:not([hidden])`)) add(e); };
    if (LESSON_ON_CARD.includes(lesson.id)) add(ui.node.querySelector('.fi-ask'));
    else if (lesson.id === 'chain') add(ui.node.querySelector('.fi-chain'));
    else if (lesson.plane != null) pinParts(lesson.plane);
    else pinParts(`event:${sim.state.events[0]?.id}`);
    if (!boxes.length && lesson.plane != null) { const a = screenOf(lesson.plane, one); if (a) boxes.push([a.sx - 40, a.sy - 40, a.sx + 40, a.sy + 40]); }
    if (!boxes.length) return null;
    return { left: Math.min(...boxes.map((b) => b[0])), top: Math.min(...boxes.map((b) => b[1])), right: Math.max(...boxes.map((b) => b[2])), bottom: Math.max(...boxes.map((b) => b[3])) };
  }
  /** "Tankcamion: 2 100 € vun 4 500 €": what the money of today is for */
  function goalText(money) {
    if (kind === 'week' || !career) return null;
    const open = (e) => !career.owned.includes(e.id) && [null, 'money'].includes(careers.blockedBy(career, e.id));
    const entry = careers.CATALOG_BY_ID[introOf({ ...career, day: career.day + 1 }).buyFirst] ?? careers.CATALOG.filter(open).sort((a, b) => a.price - b.price)[0];
    if (!entry) return null;
    const code = lang.get(), [base, step] = entry.id.split(':');
    const name = entry.kind === 'stand' ? translate(code, 'item.stand.pax', { id: step }) : entry.kind === 'airline' ? translate(code, 'goalLine.contract', { name: careers.AIRLINES[step].name }) : entry.kind === 'tier' ? translate(code, 'item.tier', { n: step }) : translate(code, `item.${base}`);
    return translate(code, money >= entry.price ? 'goalLine.enough' : 'goalLine', { name, money: moneyText(money), price: moneyText(entry.price) });
  }
  function guideDay(state) {
    const lesson = ui.day.asking ? null : state.lesson;
    ui.day.guide(lesson?.id ?? null, lesson ? lessonBox(lesson) : null, stage.size.w, stage.size.h);
    if (cameraCard && !state.lesson && state.stats.landed > 0) { cameraCard = false; cameraLeft = CAMERA_CARD_S; ui.controls(true); }
    else if (cameraLeft > 0 && (cameraLeft -= 0.1) <= 0) ui.controls(false);
    ui.node.toggleAttribute('data-telling', Boolean(state.lesson) || ui.day.asking);        // never two cards at once
    ui.day.goal(goalText(Math.round(state.money)));
  }
  const follow = (id, dist = Math.min(rig.goal.dist, 190), snap = false, keep = snap) => rig.follow(id, (out) => { const a = actors.planes.get(id); if (!a) return false; out.x = a.x; out.y = a.y; out.z = a.z; return true; }, dist, snap, keep);
  const followBus = (bus, dist) => rig.follow(`bus:${bus}`, (out) => { const v = sim?.state.vehicles.find((q) => q.id === bus); if (!v) return false; out.x = v.x; out.y = 0; out.z = v.z; return true; }, dist, false);

  function act(action, data) {
    if (action === 'play') {
      if (data.mode === 'career') { if (!career) career = careers.newCareer(); fade(() => prepare('career')); }
      else if (data.mode === 'new') { if (fading) return; career = { ...careers.newCareer(), tb: career ? career.tb : 0 }; save(); fade(() => prepare('career')); }
      else if (data.mode === 'day') { if (mode === 'daystart' && !fading) begin(); }
      else if (data.mode === 'menu') title();
      else if (data.mode === 'airport') airport();
    } else if (action === 'week') fade(() => prepare('week'));
    else if (action === 'nextDay') { if (!career) career = careers.newCareer(); fade(() => prepare('career')); }
    else if (action === 'practice') { if (flyFlow.flying || extraFlow.active || fading) return; mode = 'practice'; demo = null; flyFlow.startFly({ type: data.type, airline: 'gutland', dir: '24', difficulty: data.difficulty, view: data.view, practice: true }, null); }
    else if (action === 'extraPreload') extraFlow.preload();
    else if (action === 'extraStart') { if (flyFlow.flying || extraFlow.active || fading) return; extraFlow.start(data.id, data.preset); }
    else if (action === 'extraBack') openPractice('activities');
    else if (action === 'challenge') { if (flyFlow.flying || extraFlow.active || fading) return; flyFlow.startChallenge(data.id, challengeMedals); }
    else if (action === 'challengeBack') openPractice();
    else if (action === 'ghost') { settings.ghost = Boolean(data); ghostView.setEnabled(settings.ghost); }
    else if (action === 'pause') { if (mode !== 'day' || flyFlow.flying || extraFlow.active) return; paused = Boolean(data); if (paused) { shots.cancel(); ui.screen('pause', { skip: settings.skip }); } }
    else if (action === 'speed') speed = data;
    else if (action === 'tapWant') { if (mode === 'day' && !paused && !flyFlow.flying) wantTap(data.id); }
    else if (action === 'tapHand') startHand(data.id);
    else if (action === 'tapSkip') skipHand(data.id);
    else if (action === 'tapHow') startHand(data.id, true);
    else if (action === 'tapFlight') { if (mode === 'day' && !paused && !flyFlow.flying) tapFlight(data.flight); }
    else if (action === 'peekBack') endPeek();
    else if (action === 'askPick') { if (mode === 'day' && !paused && !flyFlow.flying) pickAnswer(data.id); }
    else if (action === 'askHover') { if (mode === 'day') hover(data.id); }
    else if (action === 'skipNow') { forced = true; calm = SKIP.after; hold = 0; }
    else if (action === 'howtoBack') paused = false;
    else if (action === 'buy') {
      if (!career) return; const id = careers.CATALOG_BY_ID[data.id] ? data.id : `airline:${data.id}`, next = careers.buy(career, id), effect = careers.CATALOG_BY_ID[id]?.effect;
      if (next === career) { ui.toast('no'); return; }
      const paid = career.money - next.money; career = next;
      const gained = goalTracker.unlock(null); if (!gained.length) save(); if (effect.airline) signed = effect.airline;
      world.setStage(career); shots.owned = owned(career); ui.screen('airport', { career, day: career.day, logbook, goals: allGoals(), reveal: id, paid, gained });
      showcase.show(id, owned(career));
    } else if (action === 'buyProject') {
      if (!career) return; const next = buyProject(career, data.id);
      if (next === career) { ui.toast('no'); return; }
      career = next; if (!goalTracker.unlock(null).length) save();
      world.setStage(career); ui.screen('airport', { career, day: career.day, logbook, goals: allGoals() });
    } else if (action === 'settings') Object.assign(settings, data);
    else if (action === 'weather' || action === 'time') { settings[action] = data; sky(sim ? sim.state.clock : 19.3 * 60); }
    else if (action === 'quality') { settings.quality = data; stage.setQualityChoice(data, autoBase()); }
    else if (action === 'camera') { if (mode === 'day' && !paused && !flyFlow.flying) cameraButton(); }
  }

  // ---- quality profile & external listeners ----
  const applyProfile = (p) => applyQualityProfile(p, { stage, env, world, actors, fly });
  stage.listeners.quality = (q) => { env.quality(q); world.quality(q); actors.setQuality(q); fly.setQuality(q); applyProfile(stage.profile); };
  stage.listeners.profile = applyProfile;
  const lostText = () => (lang.get() === 'en' ? 'One moment, the picture is coming back …' : 'E Moment, d’Bild kënnt zréck …');
  stage.listeners.lost = () => { $('lost').hidden = false; $('lost').textContent = lostText(); };
  stage.listeners.restored = () => { $('lost').hidden = true; env.prepare(() => null); };
  lang.onChange?.(() => { if (!$('lost').hidden) $('lost').textContent = lostText(); });
  onCloud((c) => {
    logbook = loadLogbook(); if (c?.goals?.length || c?.endless?.goals?.length) logbook = mergeGoals(logbook, [...(c.goals ?? []), ...(c.endless?.goals ?? [])]);
    challengeMedals = loadChallenges(); ui.setLogbook(logbook, allGoals()); ui.setChallenges(challengeMedals);
    if (mode === 'title') { career = c; title(true); } else if (mode === 'practice' && !career && !flyFlow.flying && !extraFlow.active) career = c;
  });
  if (window.Arcade && window.Arcade.onRestart) window.Arcade.onRestart(() => { if (mode === 'day' || mode === 'report') fade(() => { flyFlow.endFly(); extraFlow.cancel(); prepare(kind); }, { supersede: true }); else title(); });

  // ---- frame loop ----
  let hurrying = false; const two = {};
  const ARRIVING = ['approach', 'final', 'landing', 'rollout', 'taxiIn'];
  /** why = what this money is for when a job or an event paid it; a flight's own fee says which half it is */
  function heard(list, why) {
    for (const e of list) {
      if (mode !== 'day' && mode !== 'report') continue; if (e.type === 'eventEnd' && !e.solved) continue;
      const p = e.plane != null ? plane(e.plane) : null, vars = { ...e, flight: p ? p.flight : e.flight || '', amount: e.amount || 0, n: e.amount || 0 };
      if (TICKED.has(e.type)) { const at = p && !p.hand && mode === 'day' && screenOf(p.id, two); if (at && ui.free(at.sx, at.sy)) ui.day.tick(at.sx, at.sy); }
      else if (e.type === 'eventEnd') { const paid = paidFor.get(e.event) || 0; ui.toast(paid > 0 ? 'eventDone' : 'eventDone0', { title: translate(lang.get(), `event.${e.kind}.title`), amount: paid }); }
      else if (e.type === 'money') ui.moneyWhy(why ?? (p ? translate(lang.get(), ARRIVING.includes(p.phase) ? 'gain.landing' : 'gain.departure') : ''));
      else if (e.type !== 'eventStart' && !(e.type === 'chain' && activeCareer()?.day === 1)) ui.toast(e.type, vars);      // eventStart has no toast: the card says what happened
      if (!(e.type === 'eventStart' && e.optional) && !(hurrying && TICKED.has(e.type))) audio.play(e.type, vars); if (e.type === 'dayEnd') finish();
    }
  }
  let hudTick = 0;
  stage.isPlaying = () => !fading && ((mode === 'day' && !paused && !flyFlow.flying && !extraFlow.active) || Boolean(flyFlow.flying && fly.stage === 'fly') || Boolean(extraFlow.active && !extraFlow.state().paused));
  stage.onFrame = (rawReal) => {
    const real = clamp(Number.isFinite(rawReal) ? rawReal : 0, 0, 0.1);
    if (extraFlow.active) {
      extraFlow.step(real);
      env.update(real, stage.view || stage.camera);
      world.update(real, env, stage.view || stage.camera);
      pinProj.clear();
      return;
    }
    const isFlying = Boolean(flyFlow.flying), live = mode === 'day' && !paused && !isFlying, current = sim || demo; let dt = 0;
    hold = Math.max(0, hold - real);
    if (live) {
      const rate = skipRate(sim.state, real); hurrying = rate > 2;
      dt = real * Math.max(speed, rate); sim.step(dt); heard(sim.events());
    } else if (isFlying && hand) fly.hud.querySelector('[data-f="skip"]:not([hidden])')?.click();      // no replay inside the day: back to work
    else if (sim && sim.state.over) { for (const p of sim.state.planes) if (p.phase === 'climb') flyOut(p, real); }
    else if (demo && (mode === 'title' || mode === 'practice')) { dt = real; demo.step(dt); demo.events(); if (demo.state.over) demo = createSim({ save: career, day: 2, seed: 78, mode: 'career', autopilot: true }); }
    if ((mode === 'title' || mode === 'practice') && !rig.reducedMotion) rig.goal.yaw += real * 0.012;
    if (hand?.button && fly.stage !== 'fly') hand.button.hidden = true;
    if (!flyFlow.step(real)) rig.update(real);
    showcase.update(real);
    const state = current ? current.state : null; if (state && sim) sky(state.clock);
    if (state) {
      world.life(state);
      if (welcome) { const p = state.planes.find((q) => q.airline === welcome && q.phase === 'taxiIn' && q.speed > 4); if (p && world.salute(p)) welcome = null; }      // a new airline's first plane gets the water arch
    }
    env.update(real, stage.view || stage.camera); actors.update(handsOff(state), dt, real); world.update(real, env, stage.view || stage.camera);
    if (state && mode === 'day' && !isFlying && !hand) {
      const slow = (hudTick += real) > 0.1;
      pinProj.update(state); drawChoices(state, slow); watchOffer(state); direct(state);
      if (slow) { for (const p of state.planes) if (p.trouble && !troubled.has(p.id + p.trouble)) { troubled.add(p.id + p.trouble); ui.toast(p.trouble); }
        hudTick = 0; ui.hud(state, activeCareer()); ui.view(translate(lang.get(), `view.${viewName()}`)); guideDay(state); }
    } else pinProj.clear();
    if (!isFlying) engAudio.update(state, sim || demo);
  };

  // ---- go ----
  title(true); applyProfile(stage.profile); await env.prepare(later); boot.set(0.92, 'light');
  stage.frame(SCENE_S); await later(); stage.frame(SCENE_S); boot.set(1, 'light');
  stage.loading = false; stage.start(); root.dataset.findelReady = '1'; boot.done();
  if (testing) window.__findel = {
    stage, env, world, rig, ui, actors, fly, pick, shots,
    get sim() { return sim; }, get career() { return career; }, get logbook() { return logbook; },
    get challenges() { return challengeMedals; }, get mode() { return mode; }, get flying() { return flyFlow.flying; },
    settings, sky, standById: STAND_BY_ID,
    /** why time is or is not being skipped (for the flows) */
    get skip() { return { calm: +calm.toFixed(1), hold: +hold.toFixed(1), busy: rig.busy, lesson: sim?.state.lesson?.id ?? null, ahead: ahead && Math.round((ahead.step - sim.inner.step) / 30), todo: sim ? somethingToDo(sim.state) : null }; },
    /** for the picture tests: one light, one weather, the clock may run on */
    freeze(time, weather) { frozen = true; env.set({ time, weather, instant: true }); for (let i = 0; i < 40; i++) env.update(0.05, stage.camera); },
    rich() { career = { ...career, money: 50000 }; airport(); },
    extras: {
      start: (id, preset) => extraFlow.start(id, preset),
      state: () => extraFlow.state(),
      finish: () => extraFlow.finish(),
      leave: () => extraFlow.leave(),
      /** for the bot test: the running sim (read only) and where a ground point is on the screen */
      sim: () => extraFlow.sim,
      project(x, y, z) { const v = new THREE.Vector3(x, y, z).project(stage.view), r = stage.renderer.domElement.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; },
    },
  };
}

start().catch((error) => { console.error('[findel] start failed', error); root.dataset.bootError = error.message; boot.fail(error.message); });
