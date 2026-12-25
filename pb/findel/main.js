/* Findel: puts the parts together. title -> day start -> day -> report -> airport screen -> next day; the day of the week; practice landings & challenges; flying a landing
 * by hand in the middle of a day. The sim decides, ui shows, render draws; this file only carries messages between them. */
import { createStage } from './render/stage.js';
import { createRig } from './render/camera.js';
import { createShots } from './render/shots.js';
import { createActors } from './render/index.js';
import { createPicker } from './render/pick.js';
import { createGhostView } from './render/ghost.js';
import { createEnv } from './env/index.js';
import { weatherAt, hourAt, FIRST_DAY } from './weather.js';
import { createWorld } from './world/index.js';
import * as models from './models/index.js';
import { createFly } from './fly/index.js';
import { CHALLENGES, CHALLENGE_BY_ID, challengeStart, isUnlocked, evaluateChallenge, bestMedals } from './fly/challenges.js';
import { createGhostRecorder, loadGhost, isBetterGhost } from './fly/ghost.js';
import { createFrame } from './fly/frame.js';
import { createSim } from './sim/index.js';
import * as careers from './sim/career.js';
import { GOALS, GOAL_BY_ID, applyGoals } from './sim/goals.js';
import { STAND_BY_ID } from './airport.js';
import { createUI } from './ui/index.js';
import { reduceDayReport, reduceLanding, mergeGoals } from './ui/logbook-data.js';
import { createAudio } from './audio/index.js';
import { load, store, onCloud, loadSettings, loadLogbook, storeLogbook, loadChallenges, storeChallenges } from './save.js';

const THREE = window.THREE, root = document.documentElement, $ = (id) => document.getElementById(id);
const boot = window.__findelLoad || { set() {}, done() {}, fail() {} };
const later = () => new Promise((r) => setTimeout(r, 0));
const testing = new URLSearchParams(location.search).has('test');
const TUTORIAL = ['land', 'stand', 'service', 'push', 'takeoff'];
const FADE_MS = 360, SCENE_S = 1 / 60;

async function start() {
  boot.set(0.12, 'code');
  const response = await fetch('/pb/findel/data/site.json'); if (!response.ok) throw new Error('site.json ' + response.status);
  const site = await response.json(); boot.set(0.24, 'world'); await later();

  // ---- parts ----
  const settings = { ...loadSettings() }, gfx = window.ArcadeGfx, wanted = () => (settings.quality === 'auto' ? (gfx ? gfx.level() : 'medium') : settings.quality);
  const lang = window.SiteLang || { get: () => 'lb', onChange() {} };
  let career = load() || null;
  let logbook = loadLogbook();
  if (career?.goals?.length) logbook = mergeGoals(logbook, career.goals);
  let challengeMedals = loadChallenges();
  const stage = createStage(THREE, { canvas: $('view'), quality: wanted(), fixedQuality: testing }), canvas = $('view');
  const env = createEnv(THREE, { scene: stage.scene, renderer: stage.renderer, quality: stage.quality, time: 19.4, weather: 'sun' });
  const world = createWorld(THREE, { site, quality: stage.quality, stage: career }); stage.scene.add(world.group);
  boot.set(0.4, 'world'); await later(); if (world.ready) await world.ready; boot.set(0.62, 'world'); await later();
  const audio = createAudio(window); audio.set({ sound: settings.sound, music: settings.music });
  const actors = createActors(THREE, { stage, env, world, models, quality: stage.quality }); actors.mirror.add(world.group);
  const ghostView = createGhostView(THREE, { scene: stage.scene, models }); ghostView.setEnabled(settings.ghost === true);
  const rig = createRig(THREE, { camera: stage.camera, canvas, groundY: world.groundY, onTap: tap, onMove() { if (guide) guide.own = true; } }), shots = createShots({ rig }), pick = createPicker(THREE, { stage, planes: actors.planes, stands: STAND_BY_ID });
  const fly = createFly({ THREE, scene: stage.scene, world, models, env, audio, lang, quality: stage.quality }); $('shell').appendChild(fly.hud); fly.hud.hidden = true;
  const ui = createUI({ root: $('shell'), lang, audio, on: act });
  ui.setLogbook(logbook, GOALS); ui.setChallenges(challengeMedals);
  boot.set(0.78, 'light'); await later();

  // ---- the state of the game ----
  let mode = 'title', sim = null, demo = null, kind = 'career', speed = 1, paused = false, chosen = null, asked = null, signed = null, flying = null, report = null, guide = null, daySeed = 1, runTicket = null;
  let challengeRun = null, ghostRec = null, ghostFrame = null, ghostKey = null, lastFlySession = null, ghostSaved = false, landingLogged = false;
  const owned = (c) => careers.kitOf(c || careers.newCareer()).stands;
  const pins = [], pinPool = [], spot = {}, goalTimers = [];

  // ---- weather and light ----
  let lastSky = '', frozen = false;
  function sky(minute, instant = false) {
    if (frozen) return;
    const weather = weatherAt(settings.weather, daySeed, minute), time = hourAt(settings.time, minute), key = `${weather}|${time.toFixed(2)}`;
    if (key === lastSky && !instant) return; lastSky = key; env.set({ weather, time, instant }); audio.ambience(env);
  }
  env.onFlash = () => audio.play('thunder');

  // ---- cover: a short fade hides every change of scene ----
  const cover = $('cover'); let fading = null;
  function fade(work) {
    if (fading) return; cover.classList.add('on');
    fading = setTimeout(() => { fading = null; try { work(); } finally { cover.classList.remove('on'); } }, testing ? 20 : FADE_MS);
  }

  // ---- goals & logbook ----
  function clearGoalTimers() { while (goalTimers.length) clearTimeout(goalTimers.pop()); }
  function announceGoals(ids) {
    ids.forEach((id, i) => {
      const fire = () => ui.toast('goal', { id, amount: GOAL_BY_ID[id]?.reward?.money ?? 0 });
      if (testing || i === 0) fire();
      else goalTimers.push(setTimeout(fire, i * 1400));
    });
  }
  function unlockGoals(dayReport = null) {
    if (!career) return [];
    const cView = { ...career, landings: Math.max(career.landings || 0, logbook.landings.n || 0) };
    const bestStar = Math.max(dayReport?.bestLanding || 0, logbook.landings.best?.stars || 0);
    const rView = dayReport ? { ...dayReport, bestLanding: bestStar } : (bestStar > 0 ? { bestLanding: bestStar } : null);
    const res = applyGoals(cView, rView);
    if (!res.unlocked.length) return [];
    career = { ...career, money: res.career.money, tb: res.career.tb, goals: res.career.goals };
    save();
    logbook = mergeGoals(logbook, res.unlocked);
    storeLogbook(logbook);
    ui.setLogbook(logbook, GOALS);
    announceGoals(res.unlocked);
    return res.unlocked;
  }
  function recordHandLanding(result, type, airline) {
    if (!result) return;
    logbook = reduceLanding(logbook, result, { type, airline });
    storeLogbook(logbook);
    ui.setLogbook(logbook, GOALS);
    unlockGoals(null);
  }

  // ---- title & practice ----
  function startDemo() {
    world.setStage(career); actors.clear();
    demo = createSim({ save: career, day: 2, seed: 77, mode: 'career', autopilot: true });
    for (let i = 0; i < 10; i++) demo.step(10); demo.events();
  }
  function title(instant) {
    const show = () => {
      clearGoalTimers(); endFly(); shots.cancel(); challengeRun = null; frozen = false; mode = 'title'; sim = null; paused = false; chosen = null; guide = null;
      ui.tutorial(null); ui.eventSheet(null); world.standMarks.hide(); setBoard(null);
      startDemo(); daySeed = FIRST_DAY; shots.owned = owned(career); shots.title(); rig.enabled = false; stage.view = null; sky(19.3 * 60, true);
      ui.screen('title', { hasSave: !!career, day: career ? career.day : 1, best: career ? career.best : 0, logbook, goals: GOALS, medals: challengeMedals });
    };
    if (instant) show(); else fade(show);
  }
  function openPractice() {
    endFly(); shots.cancel(); challengeRun = null; frozen = false; mode = 'practice'; sim = null; paused = false; chosen = null; guide = null;
    ui.tutorial(null); ui.eventSheet(null); world.standMarks.hide(); setBoard(null);
    if (!demo) startDemo();
    daySeed = FIRST_DAY; shots.owned = owned(career); shots.title(); rig.enabled = false; stage.view = null; sky(19.3 * 60, true);
    ui.screen('practice', { medals: challengeMedals, ghost: settings.ghost === true });
  }

  // ---- a day ----
  const setBoard = (board) => window.Arcade && window.Arcade.setBoard && window.Arcade.setBoard(board);
  const week = () => careers.weekSeed(Date.now());
  function prepare(next) {
    kind = next; const c = kind === 'week' ? careers.weekCareer() : career, tutorial = kind === 'career' && c.day === 1;
    const specials = kind === 'career' && !tutorial && c.tier >= 2;
    daySeed = tutorial ? FIRST_DAY : kind === 'week' ? week() : (c.seed || 1) + c.day;
    const weather = weatherAt(settings.weather, daySeed, 700);
    sim = kind === 'week' ? createSim({ seed: week(), mode: 'week', weather }) : createSim({ save: c, weather, specials });
    guide = tutorial ? { step: 0, shown: null } : null;
    demo = null; mode = 'daystart'; paused = true; actors.clear(); chosen = null; ui.eventSheet(null); world.setStage(c); shots.owned = owned(c);
    sky(360, true); rig.enabled = false; const p = shots.pose('overview'); rig.jump({ ...p, yaw: p.yaw + 0.35, dist: p.dist * 1.25 });
    ui.screen('daystart', { week: kind === 'week', day: kind === 'week' ? week() % 52 + 1 : c.day, flights: sim.state.schedule, forecast: { weather: weatherAt(settings.weather, daySeed, 360), time: settings.time }, newAirline: kind === 'week' ? null : signed }); signed = null;
  }
  function begin() {
    mode = 'day'; paused = false; speed = ui.speed || 1; setBoard(kind === 'week' ? { id: 'findel-week', name: 'Findel' } : null);
    if (window.Arcade) window.Arcade.startRun(); runTicket = {}; ui.screen('hud', { career }); ui.hud(sim.state, career); rig.enabled = true; shots.reset(); sim.step(0.034); actors.update(sim.state, 0, 0); const first = sim.state.planes.find((p) => p.y > 60); shots.opening(first ? (dist) => follow(first.id, dist, true) : null, !!guide);
  }
  function finish() {
    mode = 'report'; shots.cancel(); const r = sim.report(), before = career; chosen = null; ui.tutorial(null); ui.eventSheet(null); guide = null; world.standMarks.hide();
    if (runTicket && window.Arcade) { window.Arcade.score(Math.round(r.points)); window.Arcade.gameOver(Math.round(r.points)); runTicket = null; }
    const day = kind === 'week' ? week() % 52 + 1 : before.day, record = kind !== 'week' && before.best > 0 && r.points > before.best;
    let newGoals = [];
    if (kind !== 'week') {
      const next = careers.applyReport(before, r); career = next.career;
      logbook = reduceDayReport(logbook, r, { schedule: sim.state.schedule, planes: sim.state.planes, career, goals: career.goals });
      newGoals = unlockGoals(r);
      if (!newGoals.length) { save(); storeLogbook(logbook); ui.setLogbook(logbook, GOALS); }
      for (const id of next.unlocks) ui.toast('unlock', { name: careers.AIRLINES[id].name });
    } else {
      logbook = reduceDayReport(logbook, r, { schedule: sim.state.schedule, planes: sim.state.planes });
      storeLogbook(logbook); ui.setLogbook(logbook, GOALS);
    }
    report = r; audio.play('dayEnd'); shots.go('overview', 3); ui.screen('report', { report: r, day, record, career, week: kind === 'week', goals: newGoals });
  }
  function save() { const s = store(career); if (!s.ok) { console.warn('[findel] save failed', s.reason); ui.toast('saveFail'); } }
  function airport() { if (kind === 'week' || !career) return title(); mode = 'airport'; rig.enabled = false; shots.owned = owned(career); shots.go('overview', 1.6); ui.screen('airport', { career, day: career.day, logbook, goals: GOALS }); }

  // ---- what the player taps ----
  const plane = (id) => sim && sim.state.planes.find((p) => p.id === id);
  const eventById = (id) => sim && sim.state.events.find((e) => e.id === id && !e.solving);
  const eventForPlane = (pid) => sim && sim.state.events.find((e) => e.plane === pid && !e.solving);
  function send(cmd) { const r = sim.command(cmd); if (!r.ok) { const known = { noStand: 'noStand', noVehicle: 'noVehicle', busy: 'busy' }; if (known[r.reason]) ui.toast(known[r.reason]); } return r; }
  function openOrFixEvent(ev) {
    if (!ev || ev.solving) return;
    if (ev.choices && ev.choices.length > 1) {
      const p = ev.plane != null ? plane(ev.plane) : null;
      ui.eventSheet({ id: ev.id, kind: ev.kind, optional: ev.optional, flight: p ? p.flight : '', choices: ev.choices });
      return;
    }
    send({ type: 'fix', event: ev.id });
  }
  function choose(id) {
    const p = id == null ? null : plane(id), list = p && p.want === 'stand' ? sim.standOptions(id) : []; if (p && !list.length) { ui.toast('noStand'); return; }
    chosen = p ? { id, list } : null; if (!chosen) { world.standMarks.hide(); return; }
    world.standMarks.show(list, list[0]);
    const s = STAND_BY_ID[list[0]]; pick.project(s.x, 0, s.z, spot); if (spot.behind || spot.sx < 30 || spot.sx > stage.size.w - 30 || spot.sy < 70 || spot.sy > stage.size.h - 40 || stage.camera.position.y > 900) { shots.cancel(); shots.go('overview', 1.5); }
  }
  /** a stand was chosen; on the first day the camera then watches this plane until the player takes the camera */
  function parkedOn(id) { choose(null); if (guide && !guide.own) follow(id, 210); }
  function wantTap(id) {
    audio.play('tap');
    if (typeof id === 'string') { openOrFixEvent(eventById(Number(id.slice(6)))); return; }      // world event without a plane
    const p = plane(id); if (!p || !p.want) return;
    if (p.want === 'fix') { const ev = eventForPlane(id); if (ev) openOrFixEvent(ev); else send({ type: 'want', plane: id }); return; }
    ui.eventSheet(null);
    if (p.want === 'stand') { if (chosen && chosen.id === id) { send({ type: 'want', plane: id }); parkedOn(id); } else choose(id); return; }
    send({ type: 'want', plane: id }); if (chosen && chosen.id === id) choose(null);
    if (p.want === 'land') asked = id;
  }
  function tap(cx, cy) {
    if (mode !== 'day' || paused || flying) return; const box = canvas.getBoundingClientRect(), x = cx - box.left, y = cy - box.top;
    if (chosen) { const stand = pick.stand(x, y, chosen.list); if (stand) { const r = send({ type: 'stand', plane: chosen.id, stand }); if (r.ok) { audio.play('success'); parkedOn(chosen.id); } return; } }
    const id = pick.plane(x, y); if (id == null) { choose(null); ui.eventSheet(null); return; }
    const p = plane(id); if (p && p.want) wantTap(id); else { audio.play('tap'); follow(id); }
  }
  const follow = (id, dist = Math.min(rig.goal.dist, 190), snap = false) => rig.follow(id, (out) => { const a = actors.planes.get(id); if (!a) return false; out.x = a.x; out.y = a.y; out.z = a.z; return true; }, dist, snap);

  // ---- landing by hand, challenges & ghost ----
  function readGhost(key) {
    if (!key) return null;
    try { return loadGhost(localStorage.getItem(key)); } catch { return null; }
  }
  function writeGhost(key, track) {
    if (!key || !track) return;
    try { localStorage.setItem(key, track.serialize()); } catch {}
  }
  function startFly(options, id) {
    shots.cancel(); ui.eventSheet(null);
    const isPractice = id == null, chId = challengeRun ? challengeRun.ch.id : null;
    flying = { id, practice: isPractice, type: options.type || 'narrow', airline: options.airline || 'gutland', dir: options.dir || '24', challenge: chId };
    ghostKey = isPractice ? (chId ? `findel_ghost_v1:ch:${chId}` : `findel_ghost_v1:free:${flying.type}:${flying.dir}`) : null;
    ghostRec = isPractice ? createGhostRecorder({ type: flying.type, dir: flying.dir, challenge: chId }) : null;
    ghostFrame = isPractice ? createFrame(flying.dir) : null;
    lastFlySession = null; ghostSaved = false; landingLogged = false; ghostView.hide();
    rig.enabled = false; choose(null); ui.wantIcons([]);
    fade(() => { ui.screen('none'); ui.tutorial(null); if (id != null) actors.planes.hidden.add(id); else { demo = null; actors.clear(); } fly.hud.hidden = false; fly.start({ wind: { dir: env.windDir, kt: env.windKt }, ...options }); stage.view = fly.camera; });
  }
  function endFly() {
    if (!flying) return;
    if (flying.id != null) actors.planes.hidden.delete(flying.id);
    flying = null; ghostRec = null; ghostFrame = null; ghostKey = null; lastFlySession = null; ghostView.hide();
    fly.abort(); fly.hud.hidden = true; stage.view = null; audio.ambience(env);
  }
  function startChallenge(id) {
    const ch = CHALLENGE_BY_ID[id];
    if (!ch || !isUnlocked(ch, challengeMedals)) return;
    mode = 'challenge';
    challengeRun = { ch, leg: 0, results: [], prevBest: challengeMedals[ch.id] || 0 };
    frozen = true; env.set({ ...ch.env, instant: true }); audio.ambience(env);
    const opts = challengeStart(ch, 0); opts.practice = false;
    startFly(opts, null);
  }
  fly.onDone((result) => {
    if (!flying) return;
    const { id, practice, type, airline } = flying;
    if (!landingLogged) { landingLogged = true; recordHandLanding(result, type, airline); }
    if (challengeRun) {
      const { ch, results, prevBest } = challengeRun;
      results.push(result);
      if (result.landed && result.stars >= 1 && results.length < ch.runs) {
        challengeRun.leg++;
        const nextOpts = challengeStart(ch, challengeRun.leg); nextOpts.practice = false;
        ui.toast('challengeLeg', { a: results.length + 1, b: ch.runs });
        lastFlySession = null; ghostSaved = false; landingLogged = false;
        fly.start(nextOpts);
        return;
      }
      const ev = evaluateChallenge(ch, ch.runs > 1 ? results : result);
      if (ev.passed) { challengeMedals = bestMedals(challengeMedals, ch.id, ev.medals); storeChallenges(challengeMedals); ui.setChallenges(challengeMedals); }
      const next = CHALLENGES.find((c) => c.order === ch.order + 1);
      const nextChallenge = next && isUnlocked(next, challengeMedals) ? next : null;
      const newBest = ev.medals > prevBest;
      challengeRun = null;
      fade(() => {
        endFly(); frozen = false; mode = 'practice';
        if (!demo) startDemo();
        daySeed = FIRST_DAY; shots.owned = owned(career); shots.title(); rig.enabled = false; sky(19.3 * 60, true);
        ui.screen('challengeResult', { challenge: ch, evaluation: ev, result, results, medals: challengeMedals, newBest, nextChallenge });
      });
      return;
    }
    fade(() => {
      endFly();
      if (practice) { openPractice(); return; }
      sim.command({ type: 'flyEnd', plane: id, result }); ui.screen('hud', { career }); rig.enabled = true;
      sim.step(0.034); heard(sim.events()); actors.update(sim.state, 0, 0);
      if (plane(id)) { rig.goal.yaw = plane(id).h + 0.6; follow(id, 170, true); }
    });
  });

  // ---- messages from the ui ----
  function act(action, data) {
    if (action === 'play') {
      if (data.mode === 'career') { if (!career) { career = careers.newCareer(); } fade(() => prepare('career')); }
      else if (data.mode === 'new') { career = { ...careers.newCareer(), tb: career ? career.tb : 0 }; save(); fade(() => prepare('career')); }
      else if (data.mode === 'day') { if (mode === 'daystart') begin(); }
      else if (data.mode === 'menu') title();
      else if (data.mode === 'airport') airport();
    } else if (action === 'week') fade(() => prepare('week'));
    else if (action === 'nextDay') fade(() => prepare('career'));
    else if (action === 'practice') { mode = 'practice'; challengeRun = null; startFly({ type: data.type, airline: 'gutland', dir: '24', difficulty: data.difficulty, view: data.view, practice: true }, null); }
    else if (action === 'challenge') startChallenge(data.id);
    else if (action === 'challengeBack') openPractice();
    else if (action === 'ghost') { settings.ghost = Boolean(data); ghostView.setEnabled(settings.ghost); }
    else if (action === 'pause') { if (mode !== 'day') return; paused = data; if (data) { ui.eventSheet(null); ui.screen('pause', {}); } }
    else if (action === 'speed') speed = data;
    else if (action === 'tapWant') { if (mode === 'day' && !paused) wantTap(data.id); }
    else if (action === 'eventChoice') { if (mode === 'day' && !paused) send({ type: 'fix', event: data.id, choice: data.choice }); }
    else if (action === 'tapFly') { const p = plane(data.id); if (p && mode === 'day' && send({ type: 'flyStart', plane: p.id }).ok) startFly({ type: p.type, airline: p.airline, dir: sim.state.runway.dir, difficulty: 'easy', view: 'cockpit' }, p.id); }
    else if (action === 'buy') { const id = careers.CATALOG_BY_ID[data.id] ? data.id : `airline:${data.id}`, next = careers.buy(career, id), effect = careers.CATALOG_BY_ID[id]?.effect; if (next === career) { ui.toast('no'); return; } career = next; if (!unlockGoals(null).length) save(); if (effect.airline) signed = effect.airline; world.setStage(career); shots.owned = owned(career); ui.screen('airport', { career, day: career.day, logbook, goals: GOALS }); const s = STAND_BY_ID[effect.stand]; if (s) rig.flyTo({ x: s.x, z: s.z, dist: 190 }, 1.6); }
    else if (action === 'settings') Object.assign(settings, data);
    else if (action === 'weather' || action === 'time') { settings[action] = data; sky(sim ? sim.state.clock : 19.3 * 60); }
    else if (action === 'quality') { settings.quality = data; stage.setQuality(wanted()); }
    else if (action === 'camera') { const w = sim && sim.state.planes.find((p) => p.want); shots.next(w && w.id, (id) => follow(id)); }
  }
  onCloud((c) => {
    logbook = loadLogbook(); if (c?.goals?.length) logbook = mergeGoals(logbook, c.goals);
    challengeMedals = loadChallenges(); ui.setLogbook(logbook, GOALS); ui.setChallenges(challengeMedals);
    if (mode === 'title') { career = c; title(true); }
  });
  if (window.Arcade && window.Arcade.onRestart) window.Arcade.onRestart(() => { if (mode === 'day' || mode === 'report') fade(() => { endFly(); prepare(kind); }); else title(); });
  stage.listeners.quality = (q) => { env.quality(q); world.quality(q); actors.setQuality(q); };
  stage.listeners.lost = () => { $('lost').hidden = false; $('lost').textContent = lang.get() === 'en' ? 'One moment, the picture is coming back …' : 'E Moment, d’Bild kënnt zréck …'; };
  stage.listeners.restored = () => { $('lost').hidden = true; env.prepare(() => null); };

  // ---- every picture ----
  function wants(state) {
    pins.length = 0;
    for (const p of state.planes) {
      if (!p.want && !p.canFly) continue; const a = actors.planes.get(p.id); if (!a) continue;
      const pin = pinPool[pins.length] || (pinPool[pins.length] = {}); pick.project(a.x, a.y + 7, a.z, spot);
      const ev = p.want === 'fix' ? eventForPlane(p.id) : null;
      pin.id = p.id; pin.sx = spot.sx; pin.sy = spot.sy; pin.behind = spot.behind; pin.want = p.want; pin.patience = p.patience; pin.canFly = p.canFly;
      pin.eventKind = ev ? ev.kind : null; pin.optional = ev ? !!ev.optional : false;
      pins.push(pin);
    }
    for (const e of state.events) {
      if (e.plane != null || e.solving) continue; const pin = pinPool[pins.length] || (pinPool[pins.length] = {});
      const py = e.place === 'terrace' ? 12 : e.place === 'terminal' ? 10 : 3;
      pick.project(e.x, py, e.z, spot);
      pin.id = `event:${e.id}`; pin.sx = spot.sx; pin.sy = spot.sy; pin.behind = spot.behind; pin.want = 'fix'; pin.patience = e.left / e.total; pin.canFly = false;
      pin.eventKind = e.kind; pin.optional = !!e.optional;
      pins.push(pin);
    }
    ui.wantIcons(pins);
  }
  function heard(list) {
    for (const e of list) {
      if (mode !== 'day' && mode !== 'report') continue;
      if (e.type === 'eventEnd' && !e.solved) continue;
      const p = e.plane != null ? plane(e.plane) : null, vars = { ...e, flight: p ? p.flight : e.flight || '', amount: e.amount || 0, n: e.amount || 0 };
      if (e.type !== 'money') ui.toast(e.type, vars);
      if (!(e.type === 'eventStart' && e.optional)) audio.play(e.type, vars);
      if (e.type === 'dayEnd') finish();
    }
  }
  function lesson() {
    if (!guide || guide.step >= TUTORIAL.length) return; const want = sim.state.focus, idx = want ? TUTORIAL.indexOf(want.want) : -1;
    if (idx > guide.step) guide.step = idx; if (idx >= 0 && guide.shown !== want.want) { guide.shown = want.want; ui.tutorial(want.want); } else if (idx < 0 && guide.shown) { guide.shown = null; ui.tutorial(null); }
    if (sim.state.stats.departed > 0 && guide.step >= 4) { guide.step = TUTORIAL.length; ui.tutorial('done'); setTimeout(() => ui.tutorial(null), 5000); }
  }
  /** the day ends while the last plane still climbs, and the sim stops there: it flies on in the picture until it is out of sight */
  function flyOut(p, dt) { const flat = p.speed * dt * Math.cos(p.pitch); p.x += Math.cos(p.h) * flat; p.z += Math.sin(p.h) * flat; p.y += p.speed * dt * Math.sin(p.pitch); if (p.y > 1500) { p.phase = 'gone'; p.engines = 0; } }
  let hudTick = 0;
  stage.onFrame = (real) => {
    const live = mode === 'day' && !paused && !flying, current = sim || demo; let dt = 0;
    if (live) {
      dt = real * speed; sim.step(dt); heard(sim.events());
      if (mode === 'day') {
        lesson();
        if (ui.activeEventId != null && !eventById(ui.activeEventId)) ui.eventSheet(null);
        if (chosen) { const p = plane(chosen.id); if (!p || p.want !== 'stand') choose(null); }
        if (asked != null) { const p = plane(asked); if (!p || p.want === 'stand') { if (p) choose(asked); asked = null; } }
      }
    }
    else if (sim && sim.state.over) for (const p of sim.state.planes) if (p.phase === 'climb') flyOut(p, real);
    else if (demo && (mode === 'title' || mode === 'practice')) { dt = real; demo.step(dt); demo.events(); if (demo.state.over) demo = createSim({ save: career, day: 2, seed: 78, mode: 'career', autopilot: true }); }
    if (mode === 'title' || mode === 'practice') { rig.goal.yaw += real * 0.012; }
    if (flying && fly.stage !== 'off') {
      fly.update(real);
      const ss = fly.session;
      if (ss) {
        if (ss !== lastFlySession) {
          lastFlySession = ss; ghostSaved = false; landingLogged = false;
          if (ghostRec && ghostFrame) {
            ghostRec.reset({ type: flying.type, dir: flying.dir, challenge: flying.challenge });
            const prev = readGhost(ghostKey);
            ghostView.prepare(prev && prev.dir === flying.dir ? prev : null, ghostFrame);
          }
        }
        if (fly.stage === 'fly') {
          if (ghostRec) ghostRec.push(ss.time, ss.body);
          ghostView.update(ss.time, Boolean(ghostRec));
        } else {
          ghostView.hide();
          if (!ghostSaved && ss.phase === 'stopped') {
            ghostSaved = true;
            const res = ss.result();
            if (ghostRec) {
              ghostRec.push(ss.time, ss.body, true);
              const prev = readGhost(ghostKey);
              if (isBetterGhost(res, prev)) { const track = ghostRec.finish(res); if (track) writeGhost(ghostKey, track); }
            }
            if (!landingLogged) { landingLogged = true; recordHandLanding(res, flying.type, flying.airline); }
          } else if (!landingLogged && ss.phase === 'gone') {
            landingLogged = true;
            recordHandLanding(ss.result(), flying.type, flying.airline);
          }
        }
      }
    } else rig.update(real);
    const state = current ? current.state : null; if (state && sim) sky(state.clock);
    env.update(real, stage.view || stage.camera); actors.update(state, dt, real); world.update(real, env, stage.view || stage.camera);
    if (state && mode === 'day' && !flying) { wants(state); if ((hudTick += real) > 0.1) { hudTick = 0; ui.hud(state, career); } } else if (pins.length) { pins.length = 0; ui.wantIcons(pins); }
    if (!flying) sounds(state);
  };
  function sounds(state) {
    const c = stage.camera.position; audio.listener(c.x, c.z, c.y); if (!state) return;
    for (const p of state.planes) if (p.engines > 0.03 && (sim || demo)) audio.engine(p.id, { type: p.type === 'prop' || p.type === 'oldie' || p.type === 'heli' ? 'prop' : 'jet', power: p.engines, x: p.x, z: p.z });
  }

  // ---- go ----
  title(true); await env.prepare(later); boot.set(0.92, 'light');
  stage.frame(SCENE_S); await later(); stage.frame(SCENE_S); boot.set(1, 'light'); stage.start();
  root.dataset.findelReady = '1'; boot.done();
  if (testing) window.__findel = { stage, env, world, rig, ui, actors, fly, pick, shots, get sim() { return sim; }, get career() { return career; }, get logbook() { return logbook; }, get challenges() { return challengeMedals; }, get mode() { return mode; }, get flying() { return flying; }, settings, sky, standById: STAND_BY_ID,
    /** for the picture tests: one light, one weather, the clock may run on */
    freeze(time, weather) { frozen = true; env.set({ time, weather, instant: true }); for (let i = 0; i < 40; i++) env.update(0.05, stage.camera); },
    rich() { career = { ...career, money: 50000 }; airport(); } };
}

start().catch((error) => { console.error('[findel] start failed', error); root.dataset.bootError = error.message; boot.fail(error.message); });
