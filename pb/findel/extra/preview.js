/* Standalone preview harness for every Findel extra activity, in the style of fly/preview.js. */
import { ACTIVITIES, ACTIVITY_BY_ID, makeExtraT } from './index.js';
import { createStubWorld } from '../fly/stubs.js';
import { createEnv } from '../env/index.js';
import * as models from '../models/index.js';
import { createAudio } from '../audio/index.js';

const THREE = window.THREE;
const q = new URLSearchParams(location.search);
const quality = q.get('q') || 'medium';
const app = document.getElementById('app');
const pickBar = document.getElementById('pick');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('shoot') });
app.appendChild(renderer.domElement);
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, innerWidth / Math.max(1, innerHeight), 1, 25000);
const env = createEnv(THREE, { scene, renderer, quality, time: +(q.get('time') || 10), weather: q.get('weather') || 'sun' });

let world = null;
if (q.get('world') !== 'stub') {
  try {
    const { createWorld } = await import('../world/index.js');
    const site = await (await fetch('../data/site.json')).json();
    world = createWorld(THREE, { site, quality, stage: null });
    await world.ready;
  } catch (error) {
    console.warn('[extra preview] real world not ready, using stub:', error.message);
    world = null;
  }
}
world = world || createStubWorld(THREE);
scene.add(world.group);

const audio = createAudio(window);
addEventListener('pointerdown', () => audio.unlock(), { once: true });

let lang = q.get('lang') === 'en' ? 'en' : 'lb';
let currentId = ACTIVITY_BY_ID[q.get('activity')] ? q.get('activity') : ACTIVITIES[0].id;
let currentPreset = Number(q.get('preset') || 0);
let seed = +(q.get('seed') || 5);
let active = null;

const actSel = document.createElement('select');
const preSel = document.createElement('select');
const langBtn = document.createElement('button');
const restartBtn = document.createElement('button');

function fillPicker() {
  const t = makeExtraT(lang);
  actSel.innerHTML = '';
  for (const a of ACTIVITIES) {
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${t(a.titleKey)} (T${a.unlockTier})`;
    opt.selected = a.id === currentId;
    actSel.appendChild(opt);
  }
  const entry = ACTIVITY_BY_ID[currentId];
  preSel.innerHTML = '';
  preSel.hidden = !entry.presets.length;
  entry.presets.forEach((p, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = p.titleKey ? t(p.titleKey) : p.id;
    opt.selected = idx === currentPreset;
    preSel.appendChild(opt);
  });
  langBtn.textContent = lang.toUpperCase();
  restartBtn.textContent = t('extra.retry');
}

function launch() {
  if (active) { active.dispose(); active = null; }
  const entry = ACTIVITY_BY_ID[currentId];
  const t = makeExtraT(lang);
  const presetObj = entry.presets[currentPreset];
  if (entry.id === 'takeoff' && presetObj?.env) {
    env.set({ time: presetObj.env.time, weather: presetObj.env.weather, instant: true });
  } else if (entry.id === 'snow') {
    env.set({ time: +(q.get('time') || 10), weather: 'snow', instant: true });
  } else {
    env.set({ time: +(q.get('time') || 10), weather: q.get('weather') || 'sun', instant: true });
  }

  const opts = {
    THREE, scene, camera, world, models,
    input: { host: app },
    audio, t, seed, quality, env,
    onDone(result) {
      console.log(`[extra preview] ${currentId} done:`, JSON.stringify(result));
      window.__result = result;
    },
  };
  if (entry.presetParam && entry.presets.length) opts[entry.presetParam] = currentPreset;
  active = entry.create(opts);
  active.resize(innerWidth, innerHeight);
  window.__extra = { active, id: currentId, env, world, renderer, camera, THREE };
}

actSel.addEventListener('change', () => { currentId = actSel.value; currentPreset = 0; fillPicker(); launch(); });
preSel.addEventListener('change', () => { currentPreset = Number(preSel.value) || 0; launch(); });
langBtn.addEventListener('click', () => { lang = lang === 'lb' ? 'en' : 'lb'; fillPicker(); launch(); });
restartBtn.addEventListener('click', () => { seed++; launch(); });
pickBar.append(actSel, preSel, langBtn, restartBtn);

function size() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : 1.5));
  renderer.setSize(innerWidth, innerHeight);
  active?.resize(innerWidth, innerHeight);
}
addEventListener('resize', size);

env.set({ time: env.time, weather: env.weather, instant: true });
await env.prepare(() => null);
size();
fillPicker();
launch();

let last = performance.now();
requestAnimationFrame(function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (document.hidden) return;
  active?.update(dt);
  env.update(dt, camera);
  world.update?.(dt, env, camera);
  renderer.info.reset();
  renderer.render(scene, camera);
});

window.__ready = true;
