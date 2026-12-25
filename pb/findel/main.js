/* Findel: connects sim, world, render, fly, audio and ui.
 * Hand-landing / challenge / ghost flow lives in fly/flow.js; adaptive iPad scaling in render/scaler.js;
 * pin projection, engine audio cleanup and profile application in render/shell-aux.js. */
import { createStage } from './render/stage.js';
import { createRig } from './render/camera.js';
import { createBuildingClearance } from './render/buildings.js';
import { createShots } from './render/shots.js';
import { createShowcase } from './render/showcase.js';
import { createActors } from './render/index.js';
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
import { isNear } from './sim/plane.js';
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
const ACTIVITY = { marshal: 'marshaller', push: 'pushback', takeoff: 'takeoff' };
const STAND_WORDS = 4, LEAD_S = 16, ROLL_OUT = 22;                           // a hand landing in the day: seconds of approach, m/s at which it is over
const CALM_S = 5, CALM_RATE = 3, GUIDED_DAYS = 5, CAMERA_CARD_S = 25;         // nothing to do for a while on the first days: time runs faster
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
  const rig = createRig(THREE, { camera: stage.camera, canvas, groundY: world.groundY, clearance, onTap: tap, onMove() { shots?.cancel(); }, onHome() { shots?.go('overview', 1.4); }, onUse: (kind, amount) => ui.cameraUsed(kind, amount) });
  shots = createShots({ rig });
  const pick = createPicker(THREE, { stage, planes: actors.planes, stands: STAND_BY_ID });
  const showcase = createShowcase(THREE, { scene: stage.scene, models, rig, shots, groundY: world.groundY });
  const fly = createFly({ THREE, scene: stage.scene, world, models, env, audio, lang, quality: stage.quality }); $('shell').appendChild(fly.hud); fly.hud.hidden = true;
  const ui = createUI({ root: $('shell'), lang, audio, on: act });
  ui.setLogbook(logbook, allGoals()); ui.setChallenges(challengeMedals);
  const pinProj = createPinProjector({ pick, actors, ui, describe }), engAudio = createEngineAudio({ audio, stage });
  boot.set(0.78, 'light'); await later();

  // ---- state ----
  let mode = 'title', sim = null, demo = null, kind = 'career', speed = 1, paused = false, chosen = null, signed = null, report = null, hand = null, cameraCard = false, cameraLeft = 0, calm = 0, daySeed = 1, runTicket = null;
  const owned = (c) => careers.kitOf(c || careers.newCareer()).stands, activeCareer = () => (kind === 'week' ? weekDayCareer : career);
  const spot = {};
  let lastSky = '', frozen = false, fading = null, welcome = null;

  function sky(minute, instant = false) {
    if (frozen) return;
    const weather = weatherAt(settings.weather, daySeed, minute), time = hourAt(settings.time, minute), key = `${weather}|${time.toFixed(2)}`;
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
      backToDay(id, { type: 'flyEnd', plane: id, result: result.landed ? result : { skipped: true } }, result.landed ? result.stars : null);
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
    ui.tutorial(null); ui.eventSheet(null); ui.day.reset(); world.standMarks.hide(); setBoard(null);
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
    sim = kind === 'week' ? createSim({ seed: week(), mode: 'week', weather }) : createSim({ save: c, weather, specials });
    cameraCard = tutorial; demo = null; paused = true; actors.clear(); world.setStage(c); shots.owned = owned(c);
    sky(360, true); rig.enabled = false; const p = shots.pose('overview'); rig.jump({ ...p, yaw: p.yaw + 0.35, dist: p.dist * 1.25 });
    ui.screen('daystart', {
      week: kind === 'week', day: kind === 'week' ? week() % 52 + 1 : c.day,
      flights: sim.state.schedule, forecast: { weather: weatherAt(settings.weather, daySeed, 360), time: settings.time },
      newAirline: kind === 'week' ? null : signed,
      theme: sim.state.theme, endless: sim.state.endless, weekInfo: sim.state.week,
    });
    welcome = signed; signed = null;
  }
  function begin() {
    mode = 'day'; paused = false; speed = ui.speed || 1; setBoard(kind === 'week' ? { id: 'findel-week', name: 'Findel' } : null);
    if (window.Arcade) window.Arcade.startRun(); runTicket = {};
    ui.screen('hud', { career: activeCareer() }); ui.hud(sim.state, activeCareer());
    rig.enabled = true; shots.reset(); sim.step(0.034); actors.update(sim.state, 0, 0);
    const first = sim.state.planes.find((p) => p.y > 60); shots.opening(first ? (dist) => follow(first.id, dist, true) : null, cameraCard);
    if (!cameraCard) ui.controls(true);                       // on the first day the camera card waits until the first plane is down
    extraFlow.preload().catch((e) => console.warn('[findel] hand jobs did not load', e.message));
  }
  function finish() {
    clearTimers(); mode = 'report'; shots.cancel(); const r = sim.report(), before = career;
    chosen = null; dropHand(); ui.tutorial(null); ui.eventSheet(null); ui.day.reset(); world.standMarks.hide();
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
  const eventForPlane = (pid) => sim && sim.state.events.find((e) => e.plane === pid && !e.solving);
  function send(cmd) { const r = sim.command(cmd); if (!r.ok) { const known = { noStand: 'noStand', noVehicle: 'noVehicle', busy: 'busy' }; if (known[r.reason]) ui.toast(known[r.reason]); } return r; }
  function openOrFixEvent(ev) {
    if (!ev || ev.solving) return;
    if (ev.choices && ev.choices.length > 1) { const p = ev.plane != null ? plane(ev.plane) : null; ui.eventSheet({ id: ev.id, kind: ev.kind, optional: ev.optional, flight: p ? p.flight : '', choices: ev.choices }); return; }
    send({ type: 'fix', event: ev.id });
  }
  function choose(id) {
    const p = id == null ? null : plane(id), list = p && p.ask?.kind === 'stand' ? sim.standOptions(id) : [];
    chosen = list.length ? { id, list } : null; if (!chosen) { world.standMarks.hide(); return; }
    world.standMarks.show(list, list[0]); const s = STAND_BY_ID[list[0]]; pick.project(s.x, 0, s.z, spot);
    if (spot.behind || spot.sx < 30 || spot.sx > stage.size.w - 30 || spot.sy < 70 || spot.sy > stage.size.h - 40 || stage.camera.position.y > 900) { shots.cancel(); shots.go('overview', 1.5); }
  }
  function takeStand(stand) { if (chosen && send({ type: 'stand', plane: chosen.id, stand }).ok) { audio.play('success'); choose(null); } }
  function wantTap(id) {
    audio.play('tap'); if (typeof id === 'string') { openOrFixEvent(eventById(Number(id.slice(6)))); return; }
    const p = plane(id); if (!p || !p.want) return;
    if (p.want === 'fix') { const ev = eventForPlane(id); if (ev) openOrFixEvent(ev); else send({ type: 'want', plane: id }); return; }
    ui.eventSheet(null); send({ type: 'want', plane: id }); if (chosen && chosen.id === id) choose(null);
  }
  function tap(cx, cy) {
    if (mode !== 'day' || paused || flyFlow.flying) return;
    const box = canvas.getBoundingClientRect(), x = cx - box.left, y = cy - box.top;
    if (chosen) { const stand = pick.stand(x, y, chosen.list); if (stand) { takeStand(stand); return; } }
    const id = pick.plane(x, y); if (id == null) { ui.eventSheet(null); return; }
    const p = plane(id); if (p && p.want) wantTap(id); else { audio.play('tap'); follow(id); }
  }

  // ---- jobs by hand: the day stands still while one runs ----
  const handPreset = (p, job) => {
    const base = { id: 'job', order: 2, type: p.type, airline: p.airline };
    if (job === 'marshal') return { ...base, standId: p.stand, start: 42, sway: 0.6, cruise: 4.2, creep: 1.7, brake: p.size === 'S' ? 2.3 : 2 };
    if (job === 'push') return { ...base, standId: p.stand, boost: 1.5, limit: 40 };
    return { ...base, order: 1, dir: sim.state.runway.dir, difficulty: 'easy', wind: { dir: 0, kt: 2, gust: 0 }, env: null, vrMul: 0.92, climbDeg: 6, gates: 1, centreTol: 7, vrTol: 14 };
  };
  const handFree = () => mode === 'day' && !paused && !flyFlow.flying && !extraFlow.active && !fading;
  function startHand(id) {
    if (!handFree()) return; const p = plane(id); if (!p?.hand) return;
    const job = p.hand; audio.play('tap'); choose(null); ui.eventSheet(null); paused = true;
    if (!ui.day.howto(job, () => enterHand(id, job))) enterHand(id, job);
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
      out.addEventListener('click', () => { audio.play('back'); flyFlow.endFly(); backToDay(id, { type: 'flyEnd', plane: id, result: { skipped: true } }, null); });
      ui.node.appendChild(out); return;
    }
    paused = true;
    fade(() => {
      ui.screen('none'); rig.enabled = false; actors.planes.hidden.add(id);
      actors.update({ ...sim.state, vehicles: sim.state.vehicles.filter((v) => Math.hypot(v.x - p.x, v.z - p.z) > 70) }, 0, 0);
      extraFlow.start(ACTIVITY[job], null, { preset, done: (res) => {
        const done = Boolean(res), stars = !done ? 0 : res.facts?.retry ? 1 : res.stars;   // out of time: the tower finishes the push, one star for trying
        fade(() => backToDay(id, { type: 'handEnd', plane: id, job, result: { stars, done } }, done ? stars : null), { supersede: true });
      } }).catch((e) => { console.warn('[findel] hand job failed', e); ui.toast('jobFail'); backToDay(id, { type: 'handEnd', plane: id, job, result: { stars: 0, done: false } }, null); });
    });
  }
  /** back at the same plane, with what the job paid */
  function backToDay(id, command, stars) {
    const before = hand?.before ?? sim.state.money; dropHand();
    paused = false; ui.screen('hud', { career: activeCareer() }); rig.enabled = true; stage.view = null;
    send(command); sim.step(0.034); heard(sim.events()); actors.update(sim.state, 0, 0);
    if (mode !== 'day') return;
    const p = plane(id); if (p) { rig.goal.yaw = p.h + 0.6; follow(id, 170, true); }
    if (stars != null) ui.day.result(stars, Math.round(sim.state.money - before));
  }

  // ---- what the screen says about the day ----
  const otherCity = (p) => cityName(lang.get(), p.from === HOME_CITY ? p.to : p.from);
  /** fills the words of one sign over a plane */
  function describe(pin, p, state) {
    const code = lang.get(), other = p.ask && p.ask.kind !== 'stand' ? state.planes.find((q) => q.id === p.ask.against) : null;
    pin.words = p.ask?.kind === 'stand' ? translate(code, 'ask.where') : other ? translate(code, 'ask.first', { city: otherCity(p) }) : null;
    pin.sub = other ? translate(code, 'ask.waits', { city: otherCity(other) }) : null;
    pin.skip = state.lesson?.plane === p.id && state.lesson.id === p.hand && HAND_JOBS.includes(p.hand);
  }
  const screenOf = (id, out) => { const a = actors.planes.get(id); if (!a) return null; pick.project(a.x, a.y + 5, a.z, out); return out.behind ? null : out; };
  const one = {}, two = {};
  /** the question between two planes and the words on the free stands, every frame */
  let framed = '';
  const onScreen = (s) => Boolean(s) && !s.behind && s.sx > 90 && s.sx < stage.size.w - 90 && s.sy > 90 && s.sy < stage.size.h - 90;
  /** a question needs both planes in the picture: look between them, far enough back */
  function frameBoth(first, second) {
    const a = actors.planes.get(first), b = actors.planes.get(second); if (!a || !b) return;
    const dist = Math.min(900, Math.max(220, Math.hypot(a.x - b.x, a.z - b.z) * 2));
    rig.follow(`ask:${first}:${second}`, (out) => { out.x = (a.x + b.x) / 2; out.y = 0; out.z = (a.z + b.z) / 2; return true; }, dist, false);
  }
  function drawChoices(state) {
    let pair = null;
    for (const p of state.planes) if (p.ask && p.ask.kind !== 'stand' && p.ask.against != null) { pair = p; break; }
    const a = pair && screenOf(pair.id, one), b = pair && screenOf(pair.ask.against, two);
    const key = pair ? `${pair.id}:${pair.ask.against}` : '';
    if (key !== framed) { framed = key; if (key && !(onScreen(a) && onScreen(b))) frameBoth(pair.id, pair.ask.against); }
    ui.day.between(a && b ? [a.sx, a.sy, b.sx, b.sy] : null, a && b ? translate(lang.get(), `ask.q.${pair.ask.kind}`) : '');
    const asking = state.planes.find((p) => p.ask?.kind === 'stand')?.id ?? null;
    if (asking !== (chosen?.id ?? null)) choose(asking);
    const words = [];
    for (const id of chosen?.list.slice(0, STAND_WORDS) ?? []) {
      const s = STAND_BY_ID[id]; pick.project(s.x, 2, s.z, one); if (one.behind) continue;
      const near = isNear(id);
      words.push({ id, x: one.sx, y: one.sy, title: `${id} · ${translate(lang.get(), near ? 'stand.near' : 'stand.far')}`, sub: translate(lang.get(), near ? 'stand.nearWhy' : 'stand.farWhy') });
    }
    ui.day.stands(words);
  }
  /** what the tower lead talks about, as a box on the screen */
  function lessonBox(lesson) {
    const root = ui.node.getBoundingClientRect(), boxes = [];
    const add = (el) => { const r = el?.getBoundingClientRect(); if (r?.width) boxes.push([r.left - root.left, r.top - root.top, r.right - root.left, r.bottom - root.top]); };
    const pinParts = (id) => { for (const e of ui.node.querySelectorAll(`.fi-pin:not([hidden])[data-id="${id}"] button:not([hidden])`)) add(e); };
    if (lesson.id === 'standNear') for (const e of ui.node.querySelectorAll('.fi-standword:not([hidden])')) add(e);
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
    const name = entry.kind === 'stand' ? translate(code, 'item.stand.pax', { id: step }) : entry.kind === 'airline' ? careers.AIRLINES[step].name : entry.kind === 'tier' ? translate(code, 'item.tier', { n: step }) : translate(code, `item.${base}`);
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
  const follow = (id, dist = Math.min(rig.goal.dist, 190), snap = false) => rig.follow(id, (out) => { const a = actors.planes.get(id); if (!a) return false; out.x = a.x; out.y = a.y; out.z = a.z; return true; }, dist, snap);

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
    else if (action === 'pause') { if (mode !== 'day' || flyFlow.flying || extraFlow.active) return; paused = Boolean(data); if (paused) { shots.cancel(); ui.eventSheet(null); ui.screen('pause', {}); } }
    else if (action === 'speed') speed = data;
    else if (action === 'tapWant') { if (mode === 'day' && !paused && !flyFlow.flying) wantTap(data.id); }
    else if (action === 'tapHand') startHand(data.id);
    else if (action === 'tapSkip') skipHand(data.id);
    else if (action === 'tapStand') { if (mode === 'day' && !paused) takeStand(data.stand); }
    else if (action === 'howtoBack') paused = false;
    else if (action === 'eventChoice') { if (mode === 'day' && !paused && !flyFlow.flying) send({ type: 'fix', event: data.id, choice: data.choice }); }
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
    else if (action === 'camera') { if (mode !== 'day' || paused || flyFlow.flying) return; const w = sim && sim.state.planes.find((p) => p.want); shots.next(w && w.id, (id) => follow(id)); }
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
  function heard(list) {
    for (const e of list) {
      if (mode !== 'day' && mode !== 'report') continue; if (e.type === 'eventEnd' && !e.solved) continue;
      const p = e.plane != null ? plane(e.plane) : null, vars = { ...e, flight: p ? p.flight : e.flight || '', amount: e.amount || 0, n: e.amount || 0 };
      if (TICKED.has(e.type)) { const at = p && mode === 'day' && screenOf(p.id, two); if (at) ui.day.tick(at.sx, at.sy); }
      else if (e.type !== 'money') ui.toast(e.type, vars); if (!(e.type === 'eventStart' && e.optional)) audio.play(e.type, vars); if (e.type === 'dayEnd') finish();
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
    if (live) {
      const guided = kind === 'career' && activeCareer().day <= GUIDED_DAYS;
      const idle = guided && !sim.state.lesson && !sim.state.events.length && !sim.state.planes.some((p) => p.want || p.hand);
      calm = idle ? calm + real : 0;
      const hurry = calm > CALM_S && speed === 1; ui.node.toggleAttribute('data-hurry', hurry);
      dt = real * speed * (hurry ? CALM_RATE : 1); sim.step(dt); heard(sim.events());
      if (mode === 'day' && ui.activeEventId != null && !eventById(ui.activeEventId)) ui.eventSheet(null);
    } else if (isFlying && hand) fly.hud.querySelector('[data-f="skip"]:not([hidden])')?.click();      // no replay inside the day: back to work
    else if (sim && sim.state.over) { for (const p of sim.state.planes) if (p.phase === 'climb') flyOut(p, real); }
    else if (demo && (mode === 'title' || mode === 'practice')) { dt = real; demo.step(dt); demo.events(); if (demo.state.over) demo = createSim({ save: career, day: 2, seed: 78, mode: 'career', autopilot: true }); }
    if ((mode === 'title' || mode === 'practice') && !rig.reducedMotion) rig.goal.yaw += real * 0.012;
    if (!flyFlow.step(real)) rig.update(real);
    showcase.update(real);
    const state = current ? current.state : null; if (state && sim) sky(state.clock);
    if (state) {
      world.life(state);
      if (welcome) { const p = state.planes.find((q) => q.airline === welcome && q.phase === 'taxiIn' && q.speed > 4); if (p && world.salute(p)) welcome = null; }      // a new airline's first plane gets the water arch
    }
    env.update(real, stage.view || stage.camera); actors.update(state, dt, real); world.update(real, env, stage.view || stage.camera);
    if (state && mode === 'day' && !isFlying && !hand) {
      pinProj.update(state, eventForPlane); drawChoices(state);
      if ((hudTick += real) > 0.1) { hudTick = 0; ui.hud(state, activeCareer()); guideDay(state); }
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
