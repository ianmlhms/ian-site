/* Surf Spot: boot, the game loop and the glue between the modules.
 * Modes: "heat" (4 minutes, the two best waves count, board "surf") and "free" (no clock, best wave on board "surf-well").
 * Debug / tests: ?debug=1 keeps the drawing buffer; ?q=low|medium|high forces the graphics level; ?time= / ?weather= presets;
 * window.__surf exposes the state, an autopilot and a few helpers (scripts/flows/surf.mjs). */
import { QUALITY, WAVE, SURF, SCORE } from './config.js';
import { createOcean } from './ocean.js';
import { createEnv } from './env.js';
import { makeNoiseTexture, makeNormalTexture, makeSeabedTexture } from './textures.js';
import { createWaterView, createSeabed } from './water-view.js';
import { createSky } from './sky.js';
import { createCoast } from './coast.js';
import { createClouds } from './clouds.js';
import { createSurfer, dangerAhead } from './surfer.js';
import { createAutopilot } from './autopilot.js';
import { createLineupReturn, peakSpot, PEAK, LINEUP } from './lineup.js';
import { createSurferModel, placeModel } from './surfer-model.js';
import { createBots } from './bots.js';
import { createEffects } from './effects.js';
import { createChaseCam } from './camera.js';
import { createPost } from './post.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createUI, T, labelOf } from './ui.js';
import { dec, num, pick } from './lang.js';
import { createScoring } from './scoring.js';
import { createTutorial, tutorialDone } from './tutorial.js';
import { loadInitialProgress, createPersistence, createReporter } from './save.js';
import { createQualityControl, LEVEL_ORDER, QCTL } from '/pb/gfx-ctl/quality-ctl.js';
import { clamp, wrapAngle, mulberry32 } from './noise.js';

const THREE = window.THREE;
const STEP = 1 / 120;
const AUTO_KEY = 'pb_surf_gfx_auto';

function param(name) {
  try { const v = new URLSearchParams(location.search).get(name); if (v !== null) return v; } catch (error) { /* ignore */ }
  try { if (window.parent !== window) return new URLSearchParams(window.parent.location.search).get(name); } catch (error) { /* cross-origin */ }
  return null;
}
const BEAT_MS = (QCTL.BEAT_PROOF + 1) * 1000 / 60;      // just long enough to prove a 60 Hz display
const FAIL_MS = 3600;            // the guide's sentence after a fall or a missed wave: time to read it
const ALONG_WAVE = -0.15;        // rad: the way along the wave (it peels towards +x), a little down the face
const GUIDE = { startIn: 13, firstWave: 40 };      // m inside the peak he starts with the guide / s until a wave comes on its own (the guide sends it sooner)
const GFX = () => window.ArcadeGfx || null;
const manualPick = () => !param('q') && !!GFX() && GFX().choice() !== 'auto';
function pickQuality() {
  const q = param('q');
  if (q && QUALITY[q]) return q;
  if (manualPick()) return GFX().choice();
  try { const v = localStorage.getItem(AUTO_KEY); if (LEVEL_ORDER.includes(v)) return v; } catch (error) { /* private mode */ }
  return GFX() ? GFX().level() : 'medium';
}

async function boot() {
  const loader = window.__surfLoad || { set() {}, done() {}, fail() {} };
  const debug = param('debug') === '1';
  let progress = loadInitialProgress();
  let qualityId = pickQuality();
  let q = QUALITY[qualityId];
  const qctl = createQualityControl({ level: qualityId, manual: manualPick() });

  loader.set(0.12, pick('Ozean gëtt gemoolt …', 'Painting the ocean …'));
  const shell = document.getElementById('shell');
  const canvas = document.getElementById('surfCanvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.post, powerPreference: 'high-performance', preserveDrawingBuffer: debug });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9bbcd0, 0.0007);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 2500);

  const urlTime = param('time'), urlWeather = param('weather');
  const env = createEnv({ time: urlTime || progress.set.time, weather: urlWeather || progress.set.weather });
  await new Promise((r) => setTimeout(r, 0));
  const noise = makeNoiseTexture(256), normal = makeNormalTexture(256);
  loader.set(0.35, pick('Riff gëtt gebaut …', 'Building the reef …'));
  await new Promise((r) => setTimeout(r, 0));
  const sea = makeSeabedTexture(qualityId === 'low' ? 256 : 384);
  env.uniforms.uCloudTex.value = noise;
  loader.set(0.6, pick('Wellen ginn opgebaut …', 'Building up the waves …'));
  await new Promise((r) => setTimeout(r, 0));

  const ocean = createOcean({ seed: Number(param('seed')) || (Date.now() & 0xffff) || 7 });
  ocean.prime(14);
  const textures = { noise, normal, seabed: sea.tex };
  let water = createWaterView({ scene, ocean, env, quality: q, textures });
  createSeabed({ scene, env, quality: q, textures });
  const clouds = createClouds({ renderer, env, size: q.skyMap, steps: q.skySteps, strips: q.skyStrips });
  const sky = createSky({ scene, env });
  createCoast({ scene, env, quality: q });
  const sunLight = new THREE.DirectionalLight(0xffffff, 1); scene.add(sunLight); scene.add(sunLight.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x226666, 1); scene.add(hemi);
  const effects = createEffects({ renderer, scene, env, ocean, quality: q });

  // ---- the player, the others
  const events = [];
  const player = createSurfer({ ocean, onEvent: (type, data) => events.push({ type, data }) });
  const model = createSurferModel({ scene, coarse: q.coarse });
  const bots = createBots({ scene, ocean, effects, onDropIn: () => ui.toast(T.dropIn), count: 2, coarse: q.coarse * 1.5 });
  const chase = createChaseCam(camera, ocean);
  let post = q.post ? createPost(renderer) : null;
  const audio = createAudio();
  const reporter = createReporter();
  const rnd = mulberry32(5);

  // ---- game state
  const game = { phase: 'menu', mode: 'free', heatLeft: 0, waves: [], riding: false, waveNo: 0, paused: false, fade: 0, lastStatus: '', bestThisSession: 0, rideStartX: 0 };
  let override = null;
  const { ap, input: autopilotRaw } = createAutopilot({ ocean, peak: PEAK });
  const lineup = createLineupReturn();
  const stats = { takeoffs: 0, wipes: 0, lands: 0, moves: [], scores: [], lastWave: 0, log: [] };

  const scoring = createScoring({
    onMove: (m) => { ui.popMove(m.name, m.shown ?? m.pts); audio.chime(1); stats.moves.push(m.name); tutorial.event('move', m); },
    onBank: (b) => { audio.bank(); ui.toast(`+${num(b.pts)} (×${dec(b.mult)})`); },
    onLost: (l) => { game.lostChain = l.pts; },
    onTubeBank: (b) => { audio.bank(); ui.toast(`Tube ${T.tubeSafe} +${num(b.pts)}`); },
  });

  const input = createInput({ root: shell, onAction: (a) => action(a) });
  const ui = createUI({ root: shell, onAction: (a, data) => action(a, data) });

  const persistence = createPersistence({ getState: () => progress, onState: (p) => { progress = p; } });
  // the first-time guide: on the first game (not in tests with ?tut=0), again from the menu ("Wéi spillen?")
  const tutorial = createTutorial({ root: shell, input, onFinish: () => { progress = { ...progress, tut: 1 }; persistence.schedule(); } });

  function action(a, data) {
    if (a === 'menu') { if (ui.isHelpOpen()) { closeHelp(); return; } if (ui.isResultOpen()) return; if (!ui.menu.hidden) { if (game.phase === 'play') resume(); return; } openMenu(); return; }
    if (a === 'resume') { if (game.phase === 'play') resume(); return; }
    if (a === 'start') { startGame(data); return; }
    if (a === 'help') { if (ui.isHelpOpen()) { closeHelp(); return; } openHelp(); return; }
    if (a === 'tutorial') { tutorial.start(); startGame('free'); return; }
    if (a === 'helpClose') { closeHelp(); return; }
    if (a === 'time') { const id = env.cycleTime(); ui.toast(`${T.time}: ${env.uniforms && labelOf('time', id)}`); saveSettings(); return; }
    if (a === 'weather') { const id = env.cycleWeather(); ui.toast(`${T.weather}: ${labelOf('weather', id)}`); saveSettings(); return; }
    if (a === 'sound') { const m = !audio.isMuted(); audio.setMuted(m); try { localStorage.setItem('pb_muted', m ? '1' : '0'); } catch (error) { /* private */ } ui.toast(m ? `${T.sound}: ${T.off}` : `${T.sound}: ${T.on}`); return; }
    if (a === 'peak') { if (game.phase === 'play' && !game.paused) toPeak(); return; }
    if (a === 'confirm') { if (ui.isResultOpen()) action('again'); return; }
    if (a === 'again') { ui.hideResult(); startGame(game.mode); return; }
    if (a === 'resultMenu') { ui.hideResult(); game.phase = 'menu'; openMenu(); return; }
    if (a === 'setting') {
      const { key, value } = data;
      if (key === 'time') { env.setTime(value); saveSettings(); }
      else if (key === 'weather') { env.setWeather(value); saveSettings(); }
      else if (key === 'gfx') { if (GFX()) GFX().set(value); }
      else if (key === 'sound') { audio.setMuted(value === 'off'); try { localStorage.setItem('pb_muted', value === 'off' ? '1' : '0'); } catch (error) { /* private */ } }
    }
  }
    function saveSettings() { progress = { ...progress, set: { time: env.choice.time, weather: env.choice.weather } }; persistence.schedule(); }

  function openMenu() {
    game.paused = game.phase === 'play';
    ui.openMenu({ started: game.phase === 'play', choice: env.choice, gfx: GFX() ? GFX().choice() : 'auto', muted: audio.isMuted(), bestHeat: progress.heat, bestWave: progress.wave });
    input.setEnabled(false);
    document.body.classList.add('menuopen');
  }
  // the help: over the menu it is just a card; opened during a ride (H) it pauses the game like the menu does
  let helpPaused = false;
  function openHelp() {
    ui.openHelp();
    if (game.phase === 'play' && !game.paused) { helpPaused = true; game.paused = true; input.setEnabled(false); }
  }
  function closeHelp() {
    ui.closeHelp();
    if (helpPaused) { helpPaused = false; if (ui.menu.hidden) { game.paused = false; input.setEnabled(true); canvas.focus({ preventScroll: true }); } }
  }
  function resume() { ui.closeMenu(); game.paused = false; input.setEnabled(true); document.body.classList.remove('menuopen'); canvas.focus({ preventScroll: true }); }

  function startGame(mode) {
    game.mode = mode === 'heat' ? 'heat' : 'free';
    game.phase = 'play'; game.paused = false;
    game.waves = []; game.waveNo = 0; game.riding = false; game.bestThisSession = 0;
    game.heatLeft = game.mode === 'heat' ? SCORE.heatSeconds : 0;
    ui.closeMenu(); ui.hideResult(); hideCard(); ui.closeHelp(); helpPaused = false;
    input.setEnabled(true); document.body.classList.remove('menuopen');
    lineup.cancel(); events.length = 0; game.lostChain = 0; game.freeze = false;
    if (!tutorial.active && param('tut') !== '0' && !tutorialDone(progress)) tutorial.start();
    ocean.prime(tutorial.active ? GUIDE.firstWave : 13);                       // a calm start: no broken wave passes the start in the first seconds
    player.place(PEAK.x - 6 + rnd() * 4, PEAK.z - (tutorial.active ? GUIDE.startIn : 22), Math.PI / 2);
    effects.clearWake();
    if (game.mode === 'heat') reporter.heatStart(); else reporter.freeStart();
    chase.snap(camTarget());
    qctl.settle(5000);
    canvas.focus({ preventScroll: true });
    audio.start();
    ui.setMode(game.mode);
  }
  function toPeak() {
    const s = player.s;
    if (s.mode === 'ride' || s.mode === 'air') return;
    if (game.riding) finishWave(false);
    game.fade = 1;
    const [x, z, phi] = peakSpot(ocean, PEAK, rnd);
    player.place(x, z, tutorial.facesBeach ? -phi : phi);
    lineup.cancel();
    effects.clearWake();
    chase.snap(camTarget());
    hideCard();
  }
  /** how far from the peak a ride must end before he is taken back to it (the guide: from 12 m, it sends a wave every 7 s) */
  const lineupDist = () => (tutorial.active ? LINEUP.tutorialDist : LINEUP.autoDist);
  function heatTotal() { return game.waves.slice().sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0); }
  function finishWave(clean) {
    if (!game.riding) return;
    game.riding = false;
    game.lostChain = 0;
    const points = scoring.end(clean);
    lineup.rideEnded();
    game.waveNo++;
    if (game.mode === 'heat') game.waves.push(points);
    const record = points > progress.wave;
    game.bestThisSession = Math.max(game.bestThisSession, points);
    progress = { ...progress, wave: Math.max(progress.wave, points), waves: progress.waves + 1, tube: Math.max(progress.tube, Math.round(scoring.st.tubeMax * 1000)), airs: progress.airs + scoring.st.airs };
    persistence.schedule();
    stats.scores.push(points); stats.lastWave = points;
    reporter.wave(points, game.mode === 'heat' ? heatTotal() : null);
    if (tutorial.active) return;
    card = { n: game.waveNo, points, lost: game.lostChain, heat: game.mode === 'heat' ? heatTotal() : null, best: Math.max(progress.wave, points), record: record && points > 0 };
    if (player.s.mode !== 'wipe') showCard();                // (after a fall: when he comes up)
  }
  let card = null;
  function showCard() { if (card) ui.showWaveCard(card); card = null; }
  function hideCard() { card = null; ui.hideWaveCard(); }
  function endHeat() {
    const total = heatTotal();
    const record = total > progress.heat;
    progress = { ...progress, heat: Math.max(progress.heat, total), heats: progress.heats + 1 };
    persistence.push();
    reporter.heatEnd(total);
    game.phase = 'result';
    input.setEnabled(false);
    hideCard();
    ui.showResult({ waves: game.waves, total, record: record && total > 0 });
  }

  // ---- events from the physics
  function handleEvents() {
    while (events.length) {
      const { type, data } = events.shift();
      const s = player.s;
      tutorial.event(type, data);
      if (type !== 'mode') { stats.log.push(`${ocean.time.toFixed(2)} ${type} ${JSON.stringify(data)} m=${s.mode} x=${s.x.toFixed(1)} z=${s.z.toFixed(1)} y=${s.y.toFixed(2)} vy=${s.vy.toFixed(1)} b=${s.b.toFixed(2)} p=${s.p.toFixed(1)} gap=${s.gap.toFixed(1)} spin=${(s.spin || 0).toFixed(2)}`); if (stats.log.length > 60) stats.log.shift(); }
      if (type === 'takeoff') {
        game.riding = true; stats.takeoffs++; game.rideStartX = s.x;
        scoring.start(s.waveId, { late: data.late });
        hideCard();
        if (!tutorial.active) ui.bannerShow(data.early ? T.early.replace('!', '') + '…' : T.rideIt, false, 900);      // (the guide's card says it)
        audio.splash(0.8); effects.burst(s.x, s.y, s.z, 10, 0.6);
      } else if (type === 'wipe') {
        stats.wipes++;
        const txt = { early: T.early, late: T.late, lip: T.lip, whitewater: T.whitewater, land: T.landCrash, pushed: T.pushed, foam: T.foam }[data.reason] || T.wipeout;
        audio.wipe(); effects.burst(s.x, s.y + 0.4, s.z, 46, 1.4);
        if (game.riding) finishWave(false); else { lineup.rideEnded(); game.lostChain = 0; }      // (lying down there is no chain: the last ride's loss came up again)
        // a wipeout loses the open chain: say so (the wave card shows the points that were lost)
        const lostTxt = game.lostChain > 0 ? ` ${T.chainLost} (−${num(game.lostChain)})` : '';
        const fail = tutorial.active && tutorial.failText(data.reason);
        if (fail) ui.bannerShow(fail, true, FAIL_MS);
        else ui.bannerShow(data.reason === 'pushed' ? T.pushed : `${T.wipeout} ${txt}${lostTxt}`, true, lostTxt ? 2600 : 1900);
      } else if (type === 'pushed' && data.soft) {
        lineup.rideEnded();
        ui.bannerShow((tutorial.active && tutorial.failText('pushed')) || T.pushed, true, tutorial.active ? FAIL_MS : 1400); audio.splash(0.6); effects.splash(s.x, s.y, s.z, 6);
      } else if (type === 'rideEnd') {
        const fail = tutorial.active && tutorial.failText(data.reason);
        if (fail) ui.bannerShow(fail, true, FAIL_MS);
        else ui.bannerShow({ over: T.kickout, slow: T.slow, shallow: T.shallow }[data.reason] || T.over, false, 1200);
        finishWave(true);
      } else if (type === 'land') {
        stats.lands++;
        scoring.landing(data);
        effects.burst(s.x, s.y, s.z, data.quality === 'clean' ? 26 : 16, 1);
        audio.splash(1);
      } else if (type === 'duck') { audio.duck(); effects.bubbles(s.x, s.y - 0.5, s.z, 16); }
      else if (type === 'surface') { effects.splash(s.x, s.y, s.z, 4); showCard(); }
      else if (type === 'launch') { audio.carve(0.6); }
      else if (type === 'reentry') { audio.carve(0.9); effects.plume(s.x, s.y, s.z, Math.cos(s.phi), Math.sin(s.phi), Math.sign(s.steerRate) || 1, 1, s.speed); effects.burst(s.x, s.y, s.z, 14, 0.9); }   // off the lip
      else if (type === 'flip') { audio.carve(0.45); }
      else if (type === 'revert') { /* the board turns back round */ }
    }
  }

  // ---- the autopilot (flows, screenshots): autopilot.js
  const autopilotInput = (dt) => autopilotRaw(player.s, dt);
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };

  function camTarget() {
    const s = player.s;
    return { x: s.x, y: s.y, z: s.z, vx: s.vx, vz: s.vz, phi: s.phi, mode: s.mode, speed: s.speed || 0, rise: s.rise, inTube: s.inTube || (s.mode === 'paddle' && s.gap < 4.4 && s.b > 0.85) };      // (also lying under the lip)
  }

  // ---- graphics level
  function applyQuality(id) {
    if (!QUALITY[id] || id === qualityId) return;
    qualityId = id; q = QUALITY[id];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    water.dispose();
    water = createWaterView({ scene, ocean, env, quality: q, textures });
    if (q.post && !post) post = createPost(renderer);
    if (!q.post && post) { post.dispose(); post = null; }
    resize();
    document.documentElement.dataset.surfQuality = id;
  }
  if (GFX()) GFX().onChange((level) => {
    if (param('q')) return;
    const choice = GFX().choice();
    if (choice === 'auto') { qctl.setMode(false, qualityId); return; }
    applyQuality(choice); qctl.setMode(true, choice);
  });
  function qualityFrame(ms) {
    if (param('q')) return;
    const ev = qctl.frame(ms, { limited: true, atTop: true });
    if (!ev || ev.type === 'hint' || manualPick()) return;
    applyQuality(ev.level); qctl.setLevel(ev.level);
    try { localStorage.setItem(AUTO_KEY, ev.level); } catch (error) { /* private */ }
    ui.toast(`${labelOf('gfx', 'title')}: ${labelOf('gfx', ev.level)}`);
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (post) post.resize();
  }
  window.addEventListener('resize', resize);
  resize();

  /** The board's track and the sheet of water off its rail: the rail in the wave always peels up a little, in a turn the outer one throws a fan. */
  function feedWater(x, y, z, phi, steerRate, speed, t) {
    const dx = Math.cos(phi), dz = Math.sin(phi), k = Math.abs(steerRate) * speed / 22, isTurning = k > 0.3;
    effects.track.add(x, z + y, t, Math.min(1, k));
    effects.fan.feed(x, y, z, dx, dz, isTurning ? Math.sign(steerRate) : Math.sign(dx) || 1, isTurning ? Math.min(1, 0.25 + 0.7 * k) : clamp(speed / 40, 0.1, 0.3), speed, t);
    return k;
  }

  // ---- the loop
  let last = performance.now(), acc = 0, attractT = 0, under = 0, paddleTick = 0, carveCool = 0, plumeCool = 0;
  const perf = { frames: 0, ms: 0, worst: 0 };
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = now - last; last = now;
    let dt = Math.min(0.05, raw / 1000);
    if (document.hidden) return;
    const playing = game.phase === 'play' && !game.paused;
    const inp = input.read(ap.on && playing ? autopilotInput(dt) : override);
    if ((playing || game.phase === 'menu' || game.phase === 'result') && !game.freeze) {
      acc += dt;
      if (!playing) for (; acc >= STEP; acc -= STEP) { ocean.step(STEP); bots.step(STEP, player.s); }
      else {
        let first = true, n = 0;
        while (acc >= STEP && n < 8) {
          ocean.step(STEP);          // with the rider, step by step: a wave that jumps 0.3 m a frame on a slow device throws him off its top
          player.s.assist = tutorial.assist;
          player.step(STEP, first ? inp : { ...inp, jumpPressed: false, downPressed: false });
          bots.step(STEP, player.s);
          first = false; acc -= STEP; n++;
          handleEvents();
          if (game.riding) scoring.frame(player.s, STEP, Math.max(1.5, smp.h || 3));
        }
        if (n >= 8) acc = 0;
        if (tutorial.active) {
          const s0 = player.s, peakDist = Math.hypot(PEAK.x - s0.x, PEAK.z - s0.z);
          // the next wave to reach him: its crest is not past him yet
          const near = ocean.waves.reduce((best, w) => (w.zc > s0.z - 3 && (!best || w.zc < best.zc) ? w : best), null);
          let nearCurl = false;
          if (s0.waveId) { const w0 = ocean.waves.find((x) => x.id === s0.waveId); nearCurl = !!w0 && Math.abs(ocean.peelX(w0) - s0.x) < 12; }
          const r = tutorial.frame(dt, {
            s: s0, inp, peakDist, tubeT: scoring.st.tubeT, nearCurl, waveId: near ? near.id : 0, waveIn: near ? (near.zc - s0.z) / WAVE.speed : 99,
            danger: s0.mode === 'paddle' && !!dangerAhead(ocean, s0.x, s0.z, 8, tmpState), liftIn: peakDist > lineupDist() ? lineup.left : -1,
          });
          if (r) ocean.holdBreak(r.holdZ);
          if (r && r.wantWave) ocean.scheduleNext(r.wantWave + s0.z / WAVE.speed);
          if (r && r.lift) toPeak();
          if (r && r.miss) ui.bannerShow(tutorial.failText(r.miss), true, FAIL_MS);
        } else ocean.holdBreak(Infinity);
        if (lineup.frame(dt, { s: player.s, riding: game.riding, peakDist: Math.hypot(PEAK.x - player.s.x, PEAK.z - player.s.z), autoDist: lineupDist() }) === 'go') toPeak();
        if (game.mode === 'heat') {
          if (!tutorial.active) game.heatLeft -= dt;
          if (game.heatLeft <= 0 && !game.riding && player.s.mode !== 'air') endHeat();
        }
      }
    }
    env.update(dt);
    env.uniforms.uTime.value = ocean.time;
    const s = player.s;
    ocean.sample(s.x, s.z, s.y + 0.3, smp);
    // the camera
    let focus = 6;
    if (game.phase === 'menu' && !debugView.on) {
      attractT += dt;
      const w = ocean.waves.find((x) => x.P > 10 && x.P < WAVE.endX - 40) || ocean.waves.find((x) => x.zc < 60 && x.zc > -60);
      if (w) {
        const px = ocean.peelX(w);
        const a = attractT * 0.08;
        camera.position.set(px + 22 + Math.cos(a) * 8, 3.2 + Math.sin(a * 0.7), w.zc - 16 + Math.sin(a) * 4);
        camera.lookAt(px - 4, 1.6, w.zc - 1);
      }
      if (Math.abs(camera.fov - 58) > 0.01) { camera.fov = 58; camera.updateProjectionMatrix(); }
      focus = 20;
    } else if (debugView.on) {
      const w = ocean.waves.find((x) => x.id === debugView.wave) || ocean.waves.find((x) => x.P > 5 && x.P < 200) || ocean.waves[0];
      const px = ocean.peelX(w) + debugView.dx;
      camera.position.set(px + debugView.pos[0], debugView.pos[1], w.zc + debugView.pos[2]);
      camera.lookAt(px + debugView.look[0], debugView.look[1], w.zc + debugView.look[2]);
      focus = debugView.focus;
    } else {
      focus = chase.update(dt, camTarget()).focus;
    }
    // under water?
    const isUnder = ocean.inWater(camera.position.x, camera.position.y + 0.05, camera.position.z);
    under = isUnder ? Math.max(under, 0.51) : Math.min(under, 0.5);       // the shaders switch sides at 0.5: in the same frame as the camera, only the blur and the light shafts ease in
    under += ((isUnder ? 1 : 0) - under) * Math.min(1, dt * 12);
    env.uniforms.uUnder.value = under;
    env.applyLights({ sunLight, hemi, scene });
    if (under > 0.5) { scene.fog.color.setRGB(0.012, 0.17, 0.16); scene.fog.density = 0.07; hemi.color.setRGB(0.12, 0.6, 0.55).multiplyScalar(Math.max(0.15 + env.sunColor.g * 0.3, 0.4)); }
    sunLight.position.copy(camera.position).addScaledVector(env.sunDir, 60);
    sunLight.target.position.copy(camera.position);
    // the player's model, effects
    placeModel(model, s, ocean.time);
    model.setVisible(game.phase !== 'menu' || debugView.on);
    if (game.phase === 'play') {
      if (s.mode === 'ride') {
        const dx = Math.cos(s.phi), dz = Math.sin(s.phi);
        const k = feedWater(s.x, s.y, s.z, s.phi, s.steerRate, s.speed, ocean.time);
        carveCool -= dt;
        if (k > 0.35 && carveCool <= 0) { effects.carve(s.x, s.y, s.z, dx, dz, Math.sign(s.steerRate), Math.min(1, k), s.speed); carveCool = 0.016; if (k > 0.8 && rnd() < 0.08) audio.carve(Math.min(1, k)); }
        plumeCool -= dt;
        if (k > 0.55 && plumeCool <= 0) { effects.plume(s.x, s.y, s.z, dx, dz, Math.sign(s.steerRate), Math.min(1, (k - 0.4) * 1.4), s.speed); plumeCool = 0.045; }
      } else if (s.mode === 'paddle' && s.paddling > 0.3) {
        paddleTick += dt * 5.2 * 2 / Math.PI;
        if (paddleTick > 1) { paddleTick -= 1; const side = rnd() < 0.5 ? -1 : 1; effects.splash(s.x + Math.cos(s.phi) * 0.3 - Math.sin(s.phi) * 0.4 * side, s.y, s.z + Math.sin(s.phi) * 0.3 + Math.cos(s.phi) * 0.4 * side, 3); audio.paddle(); }
      } else if (s.mode === 'wipe' || s.mode === 'duck') { if (rnd() < dt * 18) effects.bubbles(s.x, s.y, s.z, 2); }
    }
    bots.draw(dt, ocean.time, camera);
    focusPos.set(s.x, s.y + 0.9, s.z);
    effects.update(dt, ocean.time, camera, { lip: q.particles > 600 ? 1.6 : 0.8, viewH: renderer.domElement.height, viewW: renderer.domElement.width, focus: game.phase === 'play' && (s.mode === 'ride' || s.mode === 'air') ? focusPos : null });
    const sunL = env.sunDir;
    water.setShadow(s.x - sunL.x / Math.max(0.3, sunL.y) * (s.y - smp.y + 0.9), s.z - sunL.z / Math.max(0.3, sunL.y) * (s.y - smp.y + 0.9), s.mode === 'paddle' ? 1.2 : 1.0, game.phase === 'play' && s.mode !== 'wipe' ? 0.38 : 0);
    water.setBoard(s.x, s.mode === 'air' ? smp.y : s.y, s.z, Math.cos(s.phi), -(s.nx * Math.cos(s.phi) + s.nz * Math.sin(s.phi)) / Math.max(0.2, s.ny), Math.sin(s.phi), game.phase !== 'play' ? 0 : s.mode === 'ride' ? clamp(s.speed / 9, 0.3, 1) : s.mode === 'paddle' ? 0.3 : 0);
    const heroId = s.waveId || (ocean.nextArrival() ? ocean.nextArrival().wave.id : 0);
    water.update(camera.position.x, camera.position.z, heroId, ocean.time);
    sky.update(camera); clouds.update(dt);
    // audio
    let breakNear = 0;
    for (const w of ocean.waves) { if (w.P <= 0) continue; const d = Math.hypot(ocean.peelX(w) - camera.position.x, w.zc - camera.position.z); breakNear = Math.max(breakNear, clamp(1 - d / 90, 0, 1)); }
    audio.update({ speed: s.speed || 0, riding: s.mode === 'ride', air: s.mode === 'air', breakNear, underwater: under > 0.5, whitewater: smp.b > 1.6 ? 1 : 0 });
    // draw
    const t0 = performance.now();
    const motion = s.mode === 'ride' || s.mode === 'air' ? clamp((s.speed - 9) / 100, 0, 0.022) : 0;     // a hint of speed, not a smear (longer, and its five samples tore every drop into a hatched box)
    if (post) post.render(scene, camera, { focus, motion, under }); else renderer.render(scene, camera);
    perf.frames++; perf.ms = perf.ms * 0.95 + raw * 0.05; perf.worst = Math.max(perf.worst * 0.995, raw);
    if (playing && !ui.isMenuOpen()) qualityFrame(raw); else qctl.idleFrame(raw);
    void t0;
    updateHud(dt);
  }

  let hudT = 0;
  function updateHud(dt) {
    hudT += dt;
    const s = player.s;
    ui.setMode(game.phase === 'play' ? s.mode : 'menu');
    if (game.phase !== 'play') return;
    input.setLabels({ up: T.touchUp[s.mode] || T.touchUp.paddle, down: T.touchDown[s.mode] || T.touchDown.paddle, jump: T.touchJump[s.mode] || T.touchJump.paddle });
    // riding: the points that are safe (banked chains + metres); the open chain is shown apart (+n ×m): a wipeout loses it
    if (game.riding) { ui.setPoints(scoring.total(), true); ui.setChain(scoring.st.chain, scoring.mult(), scoring.pending()); }
    else { ui.setPoints(game.mode === 'heat' ? heatTotal() : game.bestThisSession, false); ui.setChain([], 1); }
    ui.setHeat(game.mode === 'heat' ? `${T.heatTotal} · ${game.waves.length ? game.waves.length + (game.waves.length === 1 ? ' ' + T.waveOne : ' ' + T.waveMany) : '–'}` : T.free);
    ui.setClock(game.mode === 'heat' ? game.heatLeft : null);
    if (hudT < 0.08) return;
    hudT = 0;
    // status and the way to the peak
    const nxt = ocean.nextArrival();
    if (s.mode === 'paddle' || s.mode === 'duck') {
      const dx = PEAK.x - s.x, dz = PEAK.z - s.z, d = Math.hypot(dx, dz);
      const camYaw = Math.atan2(camera.getWorldDirection(tmpV).z, tmpV.x);
      const ang = wrapAngle(Math.atan2(dz, dx) - camYaw);
      if (tutorial.active) { showGuideNav(camYaw, ang, d); ui.setStatus(''); return; }      // (one instruction at a time: the guide's card has it)
      ui.setNav(d > 6 ? ang : null, d, T.peak);
      // whitewater / a pitching lip about to reach him: duck dive now (a press up to ~1.4 s early works: the duck lasts while it passes)
      const danger = s.mode === 'paddle' && dangerAhead(ocean, s.x, s.z, 8, tmpState);
      const back = lineup.left;
      if (s.caught && !(danger && s.b > 0.95)) ui.setStatus(T.popup, 'go');      // (under the lip it is too late for that)
      else if (danger) ui.setStatus(T.duckNow, 'warn');
      else if (back >= 0 && d > lineupDist()) ui.setStatus(`${T.back} · ${Math.ceil(back)} s`, 'info');
      else if (nxt && nxt.in < 3.4 && nxt.in > -2 && d < 30) ui.setStatus(Math.sin(s.phi) > -0.6 ? T.turn : T.paddle, 'go');
      else if (d <= 30 && nxt && nxt.in < 14) ui.setStatus(`${T.coming} · ${Math.round(Math.max(0, nxt.wave.zc - s.z))} m`, 'info');
      else if (d <= 14 && nxt) ui.setStatus(`${T.wait} · ${T.next.replace('{s}', Math.max(0, Math.ceil(nxt.in)))}`);
      else ui.setStatus('');
    } else {
      if (tutorial.active) showGuideNav(s.phi); else ui.setNav(null);
      // in the tube: the time, what is already banked (safe from a wipeout), a warning when the foam ball is close behind him
      const ti = scoring.tubeInfo(), sec = (v) => dec(v);
      // the foam ball: warned early enough for a human (time to contact at the current closing speed, or close in metres)
      const foamGap = s.foamD - s.pocket;
      const foamNear = s.inTube && s.foamD < 50 && (foamGap < SURF.foamWarnD || (s.foamClose > 0.3 && foamGap / s.foamClose < SURF.foamWarnT));
      const extra = (ti.bankT > 0 ? ` · ${Math.round(ti.bankT)} s ${T.tubeSafe}` : '') + (foamNear && !tutorial.active ? ` · ${T.faster}` : '');
      ui.setStatus(s.inTube ? `${T.tube} ${sec(ti.t)} s${extra}` : '', s.inTube ? (foamNear ? 'tube warn' : 'tube') : '');
    }
  }
  /** The arrow of the guide points where its card says: the peak (with the metres), the beach, along the wave, or nowhere. ahead = what
   * is straight up on the arrow: the way the camera looks; riding, the nose of the board (arrow to the right = steer to the right). */
  function showGuideNav(ahead, peakAngle = 0, metres = 0) {
    const { nav } = tutorial;
    if (nav === 'peak') ui.setNav(peakAngle, metres, T.peak);
    else if (nav === 'beach') ui.setNav(wrapAngle(-Math.PI / 2 - ahead), null, T.beach);
    else if (nav === 'along') ui.setNav(wrapAngle(ALONG_WAVE - ahead), null, T.along);
    else ui.setNav(null);
  }
  const focusPos = new THREE.Vector3();
  const tmpV = new THREE.Vector3(), tmpState = { b: 0, hf: 1, h: 0, e: 0 };

  // ---- debug / tests
  const debugView = { on: false, pos: [-6, 2.6, -4], look: [14, 1.4, -1], dx: 8, focus: 12, wave: 0 };
  window.__surf = {
    version: 'v1', tutorial, lineup, ocean, player, env, camera, renderer, scene, water: () => water, effects, bots, scoring, game, stats, ap, perf, debugView, progress: () => progress,
    get quality() { return qualityId; },
    setInput(o) { override = o; },
    start: (mode) => startGame(mode),
    openMenu, toPeak,
    /** put the player at the take-off spot with a wave arriving in `sec` seconds */
    setupTakeoff(sec = 3) { player.place(PEAK.x, PEAK.z - 2, -Math.PI / 2); ocean.scheduleNext(sec, true); chase.snap(camTarget()); },
    gfx: () => ({ level: qualityId, ...qctl.stats() }),
    /** Screenshot helper: put the player on the breaking wave (off = metres ahead of the peel point, frac = height on the face) and freeze time. */
    pose({ p = null, off = 8, frac = 0.5, phi = -0.35, speed = 10, mode = 'ride', crouch = 0, lean = 0, air = 0, spin = 0, grab = 0, steer = 0, minP = 40, freeze = true } = {}) {
      if (game.phase !== 'play') startGame('free');
      game.freeze = false;
      const cands = ocean.waves.filter((x) => x.P > minP && x.P < WAVE.endX - 60);
      const near = (list) => list.slice().sort((a, b) => Math.abs(a.zc - player.s.z) - Math.abs(b.zc - player.s.z))[0];
      const w = near(cands) || near(ocean.waves.filter((x) => x.P > 5));
      if (!w) return 'no wave';
      const x = ocean.peelX(w) + off;
      let lo = 0.1 * w.L, hi = 4.2 * w.L;
      ocean.sample(x, w.zc - lo, 20, smp); const top = smp.y;
      for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; ocean.sample(x, w.zc - mid, 20, smp); if (smp.y > top * frac) lo = mid; else hi = mid; }
      player.place(x, w.zc - (p !== null ? p * w.L : (lo + hi) / 2), phi);
      if (mode !== 'paddle') { player.forceRide(phi, speed); if (!game.riding) { game.riding = true; scoring.start(w.id); } }      // a pose on the wave is a ride (it scores)
      const st = player.s;
      // the face under the lip, not the back of the lip that hangs over it
      if (p !== null) { ocean.sample(st.x, st.z, 0.6, smp); st.y = smp.y; } else { ocean.sample(st.x, st.z, top * frac + 0.4, smp); st.y = smp.y; }
      st.crouch = crouch; st.lean = lean; st.stand = 1;
      if (mode === 'air') { st.mode = 'air'; st.y += air; st.spin = spin; st.grab = grab; st.airT = 0.4; }
      ocean.sample(st.x, st.z, st.y + 0.3, smp); st.inTube = smp.gap < 4.4; st.gap = smp.gap; st.b = smp.b;
      events.length = 0;
      chase.snap(camTarget());
      // what the board has done to the water in the seconds before
      effects.clearWake(); st.steerRate = steer;
      if (mode === 'ride') {
        const path = [], dt = 0.025;
        for (let t = 0, px = st.x, pz = st.z; t < 3; t += dt) {
          const h = phi - steer * Math.min(t, 0.8) * 0.6;
          path.unshift({ px, pz, h, t: ocean.time - t }); px -= Math.cos(h) * speed * dt; pz -= Math.sin(h) * speed * dt;
        }
        for (const o of path) feedWater(o.px, st.y, o.pz, o.h, o.t > ocean.time - 0.8 ? steer : 0, speed, o.t);
      }
      game.freeze = freeze;
      return { b: smp.b, gap: smp.gap, x, z: st.z, y: st.y, h: smp.h };
    },
    unfreeze() { game.freeze = false; },
    /** 0..1: how far the chase camera has moved into the tube. */
    tubeCam: () => chase.tubeK,
    /** Test hook: is there a clear view from the camera to the rider right now (no water / lip in between)? */
    camClear: () => chase.clearView(camera.position.x, camera.position.y, camera.position.z, camTarget(), false),
    /** the chase camera: how far it has swung round towards the beach for a clear view (0..1.3 rad) */
    camSwing: () => chase.swing,
    /** Test hook: cost of the water and the spray at the current view. CPU: the water grid rebuild and the particle / spray update;
     * GPU: a full render minus a render with the water and the particles hidden (each render is waited for with a 1 px readback). */
    bench(n = 40) {
      const gl = renderer.getContext(), px = new Uint8Array(4);
      const draw = () => { clouds.update(1 / 60); if (post) post.render(scene, camera, { focus: 6 }); else renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      const heroId = player.s.waveId || 0;
      let t0 = performance.now();
      for (let i = 0; i < n; i++) water.update(camera.position.x, camera.position.z, heroId, ocean.time);
      const cpuWater = (performance.now() - t0) / n;
      t0 = performance.now();
      for (let i = 0; i < n; i++) effects.update(1 / 60, ocean.time, camera, { lip: q.particles > 600 ? 1.6 : 0.8, viewH: renderer.domElement.height, viewW: renderer.domElement.width });
      const cpuFx = (performance.now() - t0) / n;
      draw(); draw();
      t0 = performance.now();
      for (let i = 0; i < n; i++) draw();
      const gpuAll = (performance.now() - t0) / n;
      const hide = [water.mesh, water.far, ...effects.meshes];
      hide.forEach((m) => { m.visible = false; });
      draw();
      t0 = performance.now();
      for (let i = 0; i < n; i++) draw();
      const gpuRest = (performance.now() - t0) / n;
      hide.forEach((m) => { m.visible = true; });
      const r2 = (v) => Math.round(v * 100) / 100;
      return { level: qualityId, px: [renderer.domElement.width, renderer.domElement.height], particles: effects.alive, rows: water.info.rows, cpuWater: r2(cpuWater), cpuFx: r2(cpuFx), gpuAll: r2(gpuAll), gpuWaterFx: r2(Math.max(0, gpuAll - gpuRest)) };
    },
    /** Test hook (flows): send a finished wave of `points` through the normal board reporting. */
    reportForTest(points) { reporter.wave(points, game.mode === 'heat' ? points : null); },
  };
  canvas.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }));
  // touch controls: on touch-first devices, and as soon as someone touches the screen
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (coarse || ((navigator.maxTouchPoints || 0) > 0 && !(window.matchMedia && window.matchMedia('(pointer: fine)').matches))) document.body.classList.add('touch');
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.add('touch'); }, { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden && game.phase === 'play' && !game.paused) openMenu(); });

  loader.set(0.8, pick('Himmel gëtt gemoolt …', 'Painting the sky …'));
  await clouds.paintAll(() => new Promise((r) => setTimeout(r, 0)));
  loader.set(0.95, pick('Lass …', 'Go …'));
  // first frames behind the loading screen (compiles the shaders)
  water.update(0, 40, 0, 0);
  renderer.compile(scene, camera);
  if (!param('autostart')) openMenu();
  loader.done();
  await learnBeat();
  document.documentElement.dataset.surfReady = '1';
  document.documentElement.dataset.surfQuality = qualityId;
  if (param('autostart')) startGame(param('autostart'));
  requestAnimationFrame((t) => { last = t; frame(t); });

  /** The display's own beat, from frames in which nothing is drawn, while the loading screen fades out. Without it a tablet that needs 33 ms for
   *  every frame from the first one on looks like a 30 fps display, and "Automatesch" leaves it on a level that is too slow. */
  async function learnBeat() {
    const next = () => new Promise((r) => requestAnimationFrame(r));
    let was = await next();
    for (const start = was; was - start < BEAT_MS;) { const t = await next(); qctl.idleFrame(t - was); was = t; }
  }
}

boot().catch((error) => {
  console.error('[surf] boot failed', error);
  document.documentElement.dataset.bootError = String(error && error.message || error);
  if (window.__surfLoad) window.__surfLoad.fail(pick('Feeler beim Starten: ', 'Error while starting: ') + (error && error.message || error));
});
