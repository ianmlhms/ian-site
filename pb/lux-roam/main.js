import { paintedDay } from './city.js';
import { load, angle, distance, route, other, clamp } from './world.js';
import { landscape } from './scene.js';
import { traffic, lane, red } from './traffic.js';
import { createInput } from './input.js';
import { createCar } from './car.js';
import { createCarModel } from './car-model.js';
import { createChaseCamera } from './camera.js';
import { createSound } from './sound.js';
import { drawMap } from './map.js';
import { garage } from './garage.js';
import { solids } from './collisions.js';
import { navigation, itinerary } from './navigation.js';
import { lang, t } from './i18n.js';
const $ = (id) => document.getElementById(id);
document.documentElement.lang = lang;
for (const [id, k] of Object.entries({
  from: 'from',
  to: 'to',
  hint: 'hint',
  resume: 'resume',
  routeMode: 'trip',
  freeMode: 'free',
  carLabel: 'car',
  drive: 'loading',
}))
  $(id).textContent = t[k];
for (const [id, k] of Object.entries({
  reset: 'reset',
  pause: 'pause',
  audio: 'sound',
  cam: 'camera',
  map: 'map',
  swap: 'swap',
})) {
  $(id).title = t[k];
  $(id).setAttribute('aria-label', t[k]);
}
const T = THREE;
const renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: false, alpha: true });
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(62, 1, 0.21, 1350);
scene.background = new T.Color(0xbde2ef);
scene.fog = new T.FogExp2(0xcbe3ec, 0.0021);
scene.add(new T.HemisphereLight(0xfffaf0, 0xcac1b2, 1.8));
const sun = new T.DirectionalLight(0xffedd5, 2.1);
sun.position.set(45, 70, 25);
scene.add(sun);
let quality = Math.min(1.25, devicePixelRatio);
function resize() {
  renderer.setPixelRatio(quality);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize();
const world = await load().catch((e) => {
  $('result').textContent = t.fail;
  throw e;
});
const day = paintedDay(scene, renderer);
const land = landscape(scene, world, day);
const ai = traffic(scene, world, land.transport);
const collider = solids(world, land, ai);
const nav = navigation(world);
const sound = createSound();
let previewReady = false,
  reference,
  playing = false,
  manual = false,
  elapsed = 0,
  metres = 0,
  fines = 0,
  damage = 0,
  fade = 0,
  free = false,
  finished = false;
let previewFree = false,
  mode = 0,
  lastSignal = null,
  cool = {},
  mapTime = 0;
const ground = {
  height: (x, z) => world.height(x, z, reference),
  overheadAt: world.overheadAt,
  tubeHeading(x, z) {
    const q = world.near(x, z, reference);
    return q?.e.tube && q.dist < q.e.w + 1 ? q.e.h : NaN;
  },
  normal(x, z, n) {
    const q = world.near(x, z, reference);
    if (q && q.dist <= q.e.w) {
      const d = (q.e.a.y - q.e.b.y) / q.e.len;
      n.x = d * Math.cos(q.e.h);
      n.z = d * Math.sin(q.e.h);
    } else {
      n.x = ground.height(x - 0.5, z) - ground.height(x + 0.5, z);
      n.z = ground.height(x, z - 0.5) - ground.height(x, z + 0.5);
    }
    n.y = 1;
  },
};
const car = createCar({
  ground,
  collide: collider.collide,
  roadInfoAt(x, z, info) {
    const q = world.near(x, z, reference);
    info.coverage = q && q.dist < q.e.w + 0.45 ? 1 : 0;
    info.surface = q?.e.flags & 128 ? 1 : 0;
  },
});
const s = car.state,
  model = createCarModel({ material: day.solid, groundAt: (x, z) => ground.height(x, z) + 0.07 });
scene.add(model.group);
const chase = createChaseCamera(ground, collider.solid);
garage(renderer, day, model, (id) => {
  model.setDesign(id, false);
  car.setDesign(id);
  if (previewReady) paint(0);
});
function place(a, b) {
  reference = a.y;
  car.reset(a.x, a.z, angle(a, b));
  chase.snap(s);
}
function spawn(a, b) {
  const e = a.out.find((edge) => other(edge, a) === b);
  const h = angle(a, b),
    w = e && a.degree < 3 ? lane(e) : 0;
  place(
    { x: a.x - Math.sin(h) * w, z: a.z + Math.cos(h) * w, y: a.y },
    { x: b.x - Math.sin(h) * w, z: b.z + Math.cos(h) * w },
  );
}
function pause(value) {
  playing = !value;
  input.setBlocked(value);
  $('menu').hidden = !value;
  $('hud').hidden = value;
  $('resume').hidden = !nav.path.length || finished;
  $('drive').textContent = nav.path.length ? t.again : t.go;
  input.showTouchUi(playing && matchMedia('(pointer:coarse)').matches);
  if (value) {
    sound.update(0, s, { throttle: 0 }, 0, false);
    if (previewReady) paint(0);
  } else {
    document.activeElement?.blur();
    sound.unlock();
    stamp = last = performance.now();
    frames = 0;
  }
}
function action(key) {
  if (key === 'menu' && nav.path.length && !finished) pause(playing);
  if (!playing) return;
  if (key === 'map') {
    $('map').classList.toggle('big');
    mapTime = 0;
  }
  if (key === 'camera') {
    mode = (mode + 1) % 3;
    chase.snap(s);
  }
  if (key === 'reset') {
    const q = world.near(s.x, s.z, reference);
    if (free && q) {
      const e = q.e,
        forward = e.one || Math.cos(s.heading - e.h) > 0;
      spawn(forward ? e.a : e.b, forward ? e.b : e.a);
    } else {
      const path = nav.path,
        i = nav.index;
      spawn(path[i - 1], path[i] || other(path[0].out[0], path[0]));
    }
    ai.reset();
    lastSignal = null;
  }
}
const input = createInput({ root: document.body, onAction: action, labels: t });
$('pause').onclick = () => pause(true);
$('resume').onclick = () => pause(false);
$('map').onclick = () => action('map');
$('map').onkeydown = (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action('map');
  }
};
$('reset').onclick = () => action('reset');
$('cam').onclick = () => action('camera');
$('audio').setAttribute('aria-pressed', 'true');
$('audio').onclick = () => {
  sound.setMuted(!sound.muted);
  $('audio').setAttribute('aria-pressed', String(!sound.muted));
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing && !manual) pause(true);
});
function start(nodes) {
  free = nodes.length === 1;
  nav.plan(nodes);
  spawn(nodes[0], nodes[1] || other(nodes[0].out[0], nodes[0]));
  elapsed = metres = fines = damage = fade = mapTime = 0;
  finished = false;
  cool = {};
  lastSignal = null;
  ai.reset();
  $('result').textContent = '';
  $('fine').hidden = true;
  $('map').classList.remove('big');
  pause(false);
  render(0);
  display(0);
}
const places = world.places;
const names = Object.keys(places).sort();
for (const name of names) $('places').append(new Option(name, name));
const norm = (value) =>
  value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const find = (value) => places[value] || places[names.find((name) => norm(name) === norm(value))];
function chosen() {
  const a = find($('start').value),
    b = previewFree ? a : find($('end').value);
  return a?.out && b?.out ? itinerary(world, a, b) : null;
}
function preview() {
  const nodes = chosen();
  const via = nodes && nodes[0] === places.Niederanven && nodes.at(-1) === places['Lycée Aline Mayrisch'];
  let length = 0;
  if (nodes) for (let i = 1; i < nodes.length; i++) length += distance(nodes[i - 1], nodes[i]);
  $('length').textContent = length ? (length / 1000).toFixed(1) + ' km' + (via ? ' · ' + t.via : '') : '';
}
for (const field of [$('start'), $('end')]) {
  field.onfocus = () => field.select();
  field.oninput = preview;
}
function selectMode(value) {
  previewFree = value;
  $('routeMode').setAttribute('aria-pressed', String(!value));
  $('freeMode').setAttribute('aria-pressed', String(value));
  $('destination').hidden = $('swap').hidden = $('end').disabled = value;
  preview();
}
$('routeMode').onclick = () => selectMode(false);
$('freeMode').onclick = () => selectMode(true);
$('swap').onclick = () => {
  const x = $('end').value;
  $('end').value = $('start').value;
  $('start').value = x;
  preview();
};
$('trip').onsubmit = (e) => {
  e.preventDefault();
  const nodes = chosen();
  $('result').classList.toggle('error', !nodes);
  if (!nodes) {
    $('result').textContent = t.error;
    return;
  }
  start(nodes);
};
function notice(text) {
  fade = elapsed + 2.7;
  $('fine').textContent = text;
}
function fine(key, amount) {
  if (cool[key] > elapsed) return;
  cool[key] = elapsed + (key === 'collision' ? 1.5 : 10);
  fines += amount;
  notice(t[key] + ' · ' + amount + ' €');
}
function rules(q, speed) {
  if (!q || q.dist > q.e.w + 2) return;
  const { e } = q,
    forward = Math.cos(s.heading - e.h) * Math.sign(s.speed);
  if (speed > e.limit + 5) fine('speed', 49);
  if (e.one && forward < -0.55 && speed > 8) fine('wrong', 145);
  const n = forward > 0 ? e.b : e.a;
  if (lastSignal) {
    const { node, h } = lastSignal;
    if ((s.x - node.x) * Math.cos(h) + (s.z - node.z) * Math.sin(h) >= 0) {
      if (red(node, elapsed) && distance(s, node) < 9) fine('red', 145);
      lastSignal = null;
    } else if (distance(s, node) > 15) lastSignal = null;
  }
  if (n.light && distance(s, n) < 10 && speed > 1)
    lastSignal = { node: n, h: forward > 0 ? e.h : e.h + Math.PI };
}
function distanceString(m) {
  return m < 995 ? Math.round(m / 5) * 5 + ' m' : (m / 1000).toFixed(1) + ' km';
}
function display(dt, draw = true) {
  const q = world.near(s.x, s.z, reference),
    speed = Math.round(Math.abs(s.speed) * 3.6),
    limit = q?.e.limit || 90;
  rules(q, speed);
  if (!free && nav.update(s, q, dt)) notice(t.reroute);
  if (!free && distance(s, nav.path.at(-1)) < 18 && elapsed > 1) {
    $('result').classList.remove('error');
    $('result').textContent = [
      t.done,
      Math.floor(elapsed / 60) + ' min ' + Math.floor(elapsed % 60) + ' s',
      (metres / 1000).toFixed(2) + ' km',
      t.fines + ' ' + fines + ' €',
      t.damage + ' ' + damage + '%',
    ].join(' · ');
    finished = true;
    free = true;
    pause(true);
    return;
  }
  if (!draw) return;
  $('fine').hidden = elapsed > fade || !fade;
  $('limit').textContent = limit;
  $('km').textContent = speed;
  $('speed').classList.toggle('fast', speed > limit + 5);
  $('damage').textContent = t.damage + ' ' + damage + '%';
  $('damage').hidden = !damage;
  const cue = nav.cue(s);
  $('turn').hidden = free;
  $('arrow').style.transform = 'rotate(' + (free ? 0 : cue.diff) + 'rad)';
  $('next').textContent = distanceString(cue.metres);
  $('road').textContent = free
    ? q?.e.name || t.free
    : cue.key === 'arrival' && cue.metres < 300
      ? t.arrival + ' · ' + $('end').value
      : cue.metres < 450 && cue.key !== 'arrival'
        ? t[cue.key] + (cue.name ? ' · ' + cue.name : '')
        : q?.e.name || t.straight;
  $('info').textContent =
    (free ? t.free : distanceString(cue.left) + ' · ' + Math.ceil(cue.time / 60) + ' min') +
    ' · ' +
    fines +
    ' €';
  $('progress').style.transform = 'scaleX(' + (free ? 0 : clamp(1 - cue.left / (nav.total || 1))) + ')';
  if (elapsed >= mapTime || !dt) {
    drawMap($('map'), world, s, nav.path, nav.index, ai, land, elapsed);
    mapTime = elapsed + 0.085;
  }
}
function paint(dt) {
  const menu = !$('menu').hidden;
  if (menu && innerWidth > 720 && innerHeight > 560)
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      -Math.min(innerWidth * 0.21, 236),
      0,
      innerWidth,
      innerHeight,
    );
  else if (!menu && matchMedia('(pointer:coarse)').matches && (innerHeight < 480 || innerWidth < 530))
    camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.085, innerWidth, innerHeight);
  else if (camera.view?.enabled) camera.clearViewOffset();
  const view = chase.update(s, dt, menu ? 0 : mode, elapsed);
  camera.position.set(view.x, view.y, view.z);
  camera.lookAt(view.tx, view.ty, view.tz);
  if (Math.abs(camera.fov - view.fov) > 0.05) {
    camera.fov = view.fov;
    camera.updateProjectionMatrix();
  }
  day.update(camera, elapsed, quality);
  model.apply(s, dt, { head: Number(world.tunnelRoof(s.x, s.z) > s.y + 2), night: 0 });
  ai.draw(elapsed);
  renderer.render(scene, camera);
}
function surroundings(dt) {
  land.transport.sim.setObstacle(s.x, s.z);
  land.update(s, dt);
  collider.update(s);
  ai.move(s, dt, elapsed);
}
function render(dt) {
  surroundings(dt);
  paint(dt);
}
function advance(dt, draw = true) {
  if (!playing) return;
  const drive = input.read(),
    hits = s.hits;
  reference = s.y - 0.42;
  car.update(dt, drive);
  reference = s.y - 0.42;
  elapsed += dt;
  metres += Math.abs(s.speed) * dt;
  if (s.hits !== hits) {
    damage = Math.min(100, damage + Math.max(1, Math.round(s.lastHitSpeed * 1.6)));
    fine('collision', s.lastHitType === 'traffic' || s.lastHitType === 'tram' ? 150 : 75);
  }
  surroundings(dt);
  display(dt, draw);
  if (draw) {
    sound.update(dt, s, drive, 0, playing);
    paint(dt);
  }
}
let last = performance.now(),
  frames = 0,
  stamp = last,
  fps = 0;
function frame(now) {
  const dt = Math.max(0.001, Math.min(0.1, (now - last) / 1000));
  last = now;
  if (!manual && playing) {
    advance(dt);
    frames++;
    if (now - stamp > 1500) {
      fps = (frames * 1000) / (now - stamp);
      if (fps < 42 && quality > 0.7) {
        quality = Math.max(0.7, quality * 0.8);
        camera.far = quality < 0.85 ? 610 : 850;
        scene.fog.density = quality < 0.85 ? 0.0035 : 0.0026;
        resize();
      }
      stamp = now;
      frames = 0;
    }
  } else stamp = now;
  requestAnimationFrame(frame);
}
window.addEventListener('resize', () => {
  resize();
  if (!playing) paint(0);
});
preview();
const initial = chosen();
spawn(initial[0], initial[1]);
render(0);
previewReady = true;
$('drive').textContent = t.go;
$('go').disabled = false;
if (new URLSearchParams(location.search).has('test')) {
  window.roam = {
    world,
    land,
    scene,
    camera,
    renderer,
    day,
    car,
    model,
    ai,
    collider,
    chase,
    sound,
    nav,
    advance,
    start,
    route,
    render,
    paint,
    display,
    place,
    pause,
    setManual(value) {
      manual = value;
      stamp = last = performance.now();
      frames = 0;
    },
    get input() {
      return { ...input.state };
    },
    get fps() {
      return fps;
    },
    get fines() {
      return fines;
    },
    get path() {
      return nav.path;
    },
    get trip() {
      return { damage, elapsed, metres, fines, free, finished, playing, mode, quality };
    },
  };
}
// Populate the streamed scenery behind the menu as it arrives, then leave
// the GPU idle until the driver chooses a route or resumes.
let warm = 0;
function warmup() {
  if (playing || manual || nav.path.length) return;
  render(0);
  if (++warm < 12 || (land.tiles.size < 5 && warm < 48)) requestAnimationFrame(warmup);
}
requestAnimationFrame(warmup);
requestAnimationFrame(frame);
