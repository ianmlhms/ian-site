import { gradeAt } from './profiles.js';
import { paintedDay } from './city.js';
import { load, angle, distance, route, other, clamp } from './world.js';
import { landscape } from './scene.js';
import { traffic, signal } from './traffic.js';
import { stopLine, controls } from './markings.js';
import { createInput } from './input.js';
import { createCar } from './car.js';
import { createCarModel } from './car-model.js';
import { createChaseCamera } from './camera.js';
import { createSound } from './sound.js';
import { drawMap } from './map.js';
import { createAtlas } from './atlas.js';
import { garage } from './garage.js';
import { solids } from './collisions.js';
import { createSnow } from './snow.js';
import { skyMenu } from './sky-menu.js';
import { navigation } from './navigation.js';
import { departure, pose } from './departures.js';
import { readChoice, writeChoice } from './env.js';
import { CAR_COLOURS } from './config.js';
import { onLanguage, t } from './i18n.js';
const $ = (id) => document.getElementById(id);
$('drive').textContent = t.loading;
onLanguage(() => {
  for (const [id, k] of Object.entries({
    from: 'from',
    to: 'to',
    hint: 'hint',
    resume: 'resume',
    routeMode: 'trip',
    freeMode: 'free',
    mapMode: 'map',
    carLabel: 'car',
  }))
    $(id).textContent = t[k];
  for (const [id, k] of Object.entries({
    reset: 'reset',
    pause: 'pause',
    audio: 'sound',
    cam: 'camera',
    map: 'map',
    swap: 'swap',
    sky: 'weather',
  })) {
    $(id).title = t[k];
    $(id).setAttribute('aria-label', t[k]);
  }
});
const T = THREE;
const renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: false, alpha: true });
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(62, 1, 0.21, 1350);
scene.background = new T.Color(0xbde2ef);
scene.fog = new T.FogExp2(0xcbe3ec, 0.0021);
const dome = new T.HemisphereLight(0xfffaf0, 0xcac1b2, 1.8);
scene.add(dome);
const sun = new T.DirectionalLight(0xffedd5, 2.1);
sun.position.set(45, 70, 25);
scene.add(sun);
// The picture: `auto` starts sharp and gets simpler when the device is too slow for it.
const PICTURES = ['auto', 'low', 'high'],
  PICTURE = 'pb_luxroam_picture',
  COLOUR = 'pb_luxroam_colour',
  FAR = 1350,
  LOWEST = 0.7; // pixels per CSS pixel
let picture = readChoice(PICTURE, PICTURES, 'auto'),
  quality;
const sharpest = () => (picture === 'low' ? LOWEST : Math.min(picture === 'high' ? 2 : 1.25, devicePixelRatio));
quality = sharpest();
function resize() {
  renderer.setPixelRatio(quality);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize();
const OWN_FAULT = 2.6; // m/s towards the obstacle, a scrape at walking pace is free
// A break between the steps of loading lets WebKit clear up on the way. In one go
// its heap grows by 150 MB, which it never gives back.
const rest = () => new Promise((done) => setTimeout(done));
const world = await load().catch((e) => {
  $('result').textContent = t.fail;
  throw e;
});
await rest();
const day = paintedDay(scene, renderer);
await rest();
const land = landscape(scene, world, day);
await rest();
const ai = traffic(scene, world, land.transport, day.env);
const collider = solids(world, land, ai);
const nav = navigation(world);
const sound = createSound();
let previewReady = false,
  reference,
  bearing,
  previousRoad,
  overLimit = 0,
  againstTraffic = 0,
  graceUntil = 0,
  scrapeUntil = 0,
  vista = null,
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
  height: (x, z) => world.height(x, z, reference, bearing, previousRoad),
  overheadAt: world.overheadAt,
  tubeHeading(x, z) {
    const q = world.near(x, z, reference, false, bearing, previousRoad);
    return q?.e.tube && q.dist < q.e.w + 1 ? q.e.h : NaN;
  },
  normal(x, z, n) {
    const q = world.near(x, z, reference, false, bearing, previousRoad);
    if (q && q.dist <= q.e.w) {
      const d = -gradeAt(q.e, q.t);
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
    const q = world.near(x, z, reference, false, bearing, previousRoad);
    info.coverage = q && q.dist < q.e.w + 0.45 ? 1 : 0;
    info.surface = q?.e.flags & 128 ? 1 : 0;
  },
});
const s = car.state,
  model = createCarModel({ material: day.bodywork, groundAt: (x, z) => ground.height(x, z) + 0.07 });
scene.add(model.group);
const snow = createSnow(scene, day.env, model);
function sharpen(value, far = FAR, haze = clearHaze) {
  quality = value;
  camera.far = far;
  day.haze = haze;
  resize();
}
const clearHaze = day.haze;
function choosePicture() {
  const far = picture === 'low';
  sharpen(sharpest(), far ? 610 : FAR, far ? 0.0035 : clearHaze);
}
choosePicture();
const skies = skyMenu(day.env, () => paint(0), {
  ids: PICTURES,
  get: () => picture,
  set(value) {
    writeChoice(PICTURE, (picture = value));
    choosePicture();
    stamp = performance.now();
    frames = 0;
  },
});
const chase = createChaseCamera(
  ground,
  (x, z, r, y) => collider.solid(x, z, r, y) || ai.collide(x, z, r, y, true),
);
await rest();
garage(renderer, day, model, {
  colours: CAR_COLOURS,
  colour: readChoice(COLOUR, Object.keys(CAR_COLOURS), ''),
  select(id) {
    car.setDesign(id);
    if (previewReady) paint(0);
  },
  repaint(id) {
    writeChoice(COLOUR, id);
    if (previewReady) paint(0);
  },
});
function place(a, b) {
  previousRoad = a.e || null;
  graceUntil = elapsed + 3;
  fade = 0;
  vista = null;
  lastSignal = null;
  overLimit = againstTraffic = 0;
  reference = a.y;
  bearing = angle(a, b);
  car.reset(a.x, a.z, bearing);
  chase.snap(s);
}
function spawn(a, b, point) {
  if (!point) {
    const e = a.out.find((edge) => other(edge, a) === b);
    point = pose(e, a === e.b, 0);
  }
  const { x, z, h } = point;
  place(point, { x: x + Math.cos(h), z: z + Math.sin(h) });
  previousRoad = point.e;
}
function pause(value) {
  playing = !value;
  skies.close();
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
function openAtlas() {
  if (atlas.isOpen || !previewReady) return;
  const driving = playing;
  playing = false;
  skies.close();
  input.setBlocked(true);
  input.showTouchUi(false);
  sound.update(0, s, { throttle: 0 }, 0, false);
  atlas.open(s, nav.path.length > 1 && !finished ? nav.path.slice(nav.index) : [], (nodes) => {
    if (nodes) start(nodes);
    else if (driving) pause(false);
  });
}
function action(key) {
  if (atlas.isOpen) {
    if (key === 'menu' || key === 'map') atlas.close();
    return;
  }
  if (key === 'menu' && nav.path.length && !finished) pause(playing);
  if (key === 'map') {
    openAtlas();
    return;
  }
  if (!playing) return;
  if (key === 'time' || key === 'weather') skies.toggle();
  if (key === 'camera') {
    mode = (mode + 1) % 3;
    chase.snap(s);
  }
  if (key === 'reset') {
    const q = world.near(s.x, s.z, reference, false, s.heading, previousRoad);
    if (free && q) {
      const e = q.e,
        forward = e.one || Math.cos(s.heading - e.h) > 0;
      const t = forward ? q.t : 1 - q.t;
      spawn(
        forward ? e.a : e.b,
        forward ? e.b : e.a,
        pose(e, !forward, Math.min(0.85, Math.max(0.15, t)) * e.len),
      );
    } else {
      const path = nav.path,
        i = nav.index;
      spawn(path[i - 1], path[i] || other(path[0].out[0], path[0]), i === 1 ? path.spawn : null);
    }
    ai.reset();
    lastSignal = null;
  }
}
const input = createInput({ root: document.body, onAction: action, labels: t });
onLanguage(() => input.setLabels(t));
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
  elapsed = metres = fines = damage = fade = mapTime = scrapeUntil = 0;
  spawn(nodes[0], nodes[1] || other(nodes[0].out[0], nodes[0]), nodes.spawn);
  vista = openingViews[nodes.origin];
  finished = false;
  cool = {};
  lastSignal = null;
  ai.reset();
  $('result').textContent = '';
  $('fine').hidden = true;
  pause(false);
  render(0);
  display(0);
}
const places = world.places;
const names = Object.keys(places).sort();
const atlas = createAtlas(world);
const openingViews = {
  Echternach: [-0.28, 0.65, 1.5, 13],
  Belval: [0.31, 0.65, 1.45, 14],
  'Lycée Aline Mayrisch': [0.38, 0.55, 1.1, 10],
};
for (const name of names) $('places').append(new Option(name, name));
const norm = (value) =>
  value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
// Accept the Luxembourgish name, a missing accent and the start or a longer
// form of a name. The best-known places win when several start the same way.
const spelling = [
  ...names.map((name) => [norm(name), name]),
  ...Object.entries(world.alias).map(([other, name]) => [norm(other), name]),
];
const FAMOUS = ['Luxembourg', 'Esch-sur-Alzette', 'Mondorf-les-Bains', 'Lycée Aline Mayrisch', 'Redange'];
const find = (value) => {
  if (Object.hasOwn(places, value)) return value;
  const key = norm(value);
  if (key.length < 3) return spelling.find(([k]) => k === key)?.[1];
  const starts = spelling.filter(([k]) => k.startsWith(key)).map(([, name]) => name);
  return (
    spelling.find(([k]) => k === key)?.[1] ||
    FAMOUS.find((name) => starts.includes(name)) ||
    starts[0] ||
    spelling.find(([k]) => k.length > 4 && key.startsWith(k + 'sur'))?.[1]
  );
};
function chosen() {
  const a = find($('start').value),
    b = previewFree ? a : find($('end').value);
  return a && b ? departure(world, a, places[b]) : null;
}
function preview() {
  const nodes = chosen();
  const via = nodes?.origin === 'Niederanven' && nodes.at(-1) === places['Lycée Aline Mayrisch'];
  let length = 0;
  if (nodes) for (let i = 1; i < nodes.length; i++) length += distance(nodes[i - 1], nodes[i]);
  if (length) length -= nodes.spawn?.metres || 0;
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
$('mapMode').onclick = openAtlas;
$('swap').onclick = () => {
  const x = $('end').value;
  $('end').value = $('start').value;
  $('start').value = x;
  preview();
};
// The arcade's frame blocks form submission, so the button starts the drive itself (Enter in a field clicks it too).
$('go').onclick = $('trip').onsubmit = (e) => {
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
  if (elapsed < graceUntil || cool[key] > elapsed) return;
  cool[key] = elapsed + 10;
  fines += amount;
  notice(t[key] + ' · ' + amount + ' €');
}
function rules(q, speed, dt) {
  // A junction can briefly put an adjacent access road under one wheel.
  // Confirm the lower limit before issuing a fine.
  overLimit = q && q.dist <= q.e.w + 2 && speed > q.e.limit + 5 ? overLimit + dt : 0;
  if (!q || q.dist > q.e.w + 2) {
    againstTraffic = 0;
    return;
  }
  const { e } = q,
    forward = Math.cos(s.heading - e.h) * Math.sign(s.speed);
  if (overLimit > 0.45) fine('speed', 49);
  // During a left turn the front of the car may momentarily point
  // down an incoming one-way street. Confirm sustained wrong-way travel.
  const crossing = e.b.degree > 2 && distance(s, e.b) < e.b.w + 1;
  againstTraffic = e.one && !crossing && forward < -0.55 && speed > 8 ? againstTraffic + dt : 0;
  if (againstTraffic > (s.speed < 0 ? 3 : 0.48)) fine('wrong', 145);
  // When backing away from an obstacle the rear crossing a stop line
  // is not a new entry into the junction.
  if (s.speed < 0) {
    lastSignal = null;
    return;
  }
  const n = forward > 0 ? e.b : e.a;
  if (lastSignal) {
    const { node, h, bar } = lastSignal;
    if ((s.x - node.x) * Math.cos(h) + (s.z - node.z) * Math.sin(h) >= -bar) {
      if (signal(node, elapsed) === 'red' && distance(s, node) < bar + 10) fine('red', 145);
      lastSignal = null;
    } else if (distance(s, node) > bar + 15) lastSignal = null;
  }
  if (controls(n, e) && speed > 1) {
    const ahead = (forward > 0 ? 1 - q.t : q.t) * e.len;
    const bar = stopLine(n, e);
    if (ahead > bar && ahead < bar + 10) lastSignal = { node: n, h: forward > 0 ? e.h : e.h + Math.PI, bar };
  }
}
// Repeat the next roadside light beside the speedometer. A bus in front
// can completely hide the post, especially in the bonnet camera.
function nextSignal(q) {
  if (!q || q.dist > q.e.w + 1 || s.speed < -0.5) return null;
  let e = q.e;
  const forward = Math.cos(s.heading - e.h) > 0;
  let n = forward ? e.b : e.a;
  let d = (forward ? 1 - q.t : q.t) * e.len;
  const path = nav.path;
  let i = nav.index;
  if (n !== path[i] && n === path[i + 1]) i++;
  for (let k = 0; k < 18 && d <= 100; k++) {
    if (controls(n, e)) {
      const metres = d - stopLine(n, e);
      if (metres >= 0 && metres <= 90) return { phase: signal(n, elapsed), metres };
    }
    // Follow this road only until the first ambiguous junction in free drive.
    const next = !free && path[i] === n ? path[++i] : null;
    const edge = next
      ? n.out.find((a) => other(a, n) === next)
      : n.degree === 2 && n.out.find((a) => a !== e);
    if (!edge) break;
    n = other(edge, n);
    d += edge.len;
    e = edge;
  }
  return null;
}
function distanceString(m) {
  return m < 995 ? Math.round(m / 5) * 5 + ' m' : (m / 1000).toFixed(1) + ' km';
}
function display(dt, draw = true) {
  const q = world.near(s.x, s.z, reference, false, s.heading, previousRoad),
    speed = Math.round(Math.abs(s.speed) * 3.6),
    limit = q?.e.limit || 90;
  previousRoad = q?.e;
  rules(q, speed, dt);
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
  const light = nextSignal(q);
  $('signal').hidden = !light;
  if (light) {
    $('signal').dataset.phase = light.phase;
    $('signal').setAttribute('aria-label', t[light.phase] + ' ' + Math.ceil(light.metres) + ' m');
    $('bar').textContent = Math.ceil(light.metres) + ' m';
  }
  $('damage').textContent = t.damage + ' ' + damage + '%';
  $('damage').hidden = !damage;
  const cue = nav.cue(s);
  $('turn').hidden = free;
  $('arrow').style.transform = 'rotate(' + (free ? 0 : cue.diff) + 'rad)';
  $('next').textContent = distanceString(cue.metres);
  $('road').textContent = free
    ? q?.e.name || t.unnamed
    : cue.key === 'arrival' && cue.metres < 300
      ? t.arrival + ' · ' + $('end').value
      : cue.metres < 450 && cue.key !== 'arrival'
        ? t[cue.key] +
          (cue.exit ? ' · ' + cue.exit + '. ' + t.exit : '') +
          (cue.name ? ' · ' + cue.name : '')
        : q?.e.name || t.unnamed;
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
const tint = new T.Color();
// A road with enough traffic to keep the snow off its lanes.
const cleared = () => s.onRoad && previousRoad?.kind < 5;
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
  // The school access road faces west, with the school to the left.
  // Once parked show its courtyard, the glazed Forum and the arrival lane.
  if (finished && menu && nav.path.at(-1) === world.places['Lycée Aline Mayrisch']) {
    const campus = world.capital.models.find((m) => m.id === 'campus-S');
    if (campus && land.places.active.has(campus.id)) {
      const gate = nav.path.at(-1);
      view.x = gate.x - 26;
      view.y = gate.y + 29;
      view.z = gate.z - 23;
      view.tx = campus.x - 19;
      view.ty = gate.y + 4;
      view.tz = campus.z - 23;
      view.fov = 65;
    }
  }
  // Let landmark starts open on the site. Return to the regular chase
  // view over the first few metres, without moving or steering the car.
  if (vista && !mode && metres < 14 && !menu) {
    const u = 1 - metres / 14,
      k = u * u * (3 - 2 * u);
    const [pan, up, lift, wide] = vista,
      yaw = pan * k;
    const dx = (view.x - s.x) * (1 + k * 0.18),
      dz = (view.z - s.z) * (1 + k * 0.18);
    view.x = s.x + Math.cos(yaw) * dx - Math.sin(yaw) * dz;
    view.z = s.z + Math.sin(yaw) * dx + Math.cos(yaw) * dz;
    view.y += up * k;
    view.tx += Math.cos(s.heading + yaw) * 2 * k;
    view.tz += Math.sin(s.heading + yaw) * 2 * k;
    view.ty += lift * k;
    view.fov += wide * k;
  }
  camera.position.set(view.x, view.y, view.z);
  camera.lookAt(view.tx, view.ty, view.tz);
  if (Math.abs(camera.fov - view.fov) > 0.05) {
    camera.fov = view.fov;
    camera.updateProjectionMatrix();
  }
  day.update(camera, elapsed, quality);
  // The things with the plain Three.js light follow the hour as well.
  const { uDay, uShade, uLampPos, uLampDir, uLampOn } = day.env.uniforms;
  dome.color.setHex(0xfffaf0).multiply(tint.setRGB(...uDay.value));
  dome.groundColor.setHex(0xcac1b2).multiply(tint);
  sun.color.setHex(0xffedd5).multiply(tint).multiplyScalar(uShade.value);
  if (day.env.state.night > 0.05) land.furniture.light(camera.position, day.env.uniforms.uPools.value);
  const covered = world.tunnelRoof(s.x, s.z) > s.y + 2;
  model.apply(s, dt, { head: covered ? 1 : uLampOn.value, night: 0 });
  model.headlight(s, uLampPos.value, uLampDir.value);
  snow.update(renderer, camera, s, dt, { deep: cleared() ? 0.35 : 1, covered });
  ai.draw(elapsed, camera.position);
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
  const drive = { ...input.read(), gripScale: day.env.gripScale(cleared()) },
    hits = s.hits;
  reference = s.y - 0.42;
  bearing = s.heading;
  car.update(dt, drive);
  reference = s.y - 0.42;
  bearing = s.heading;
  elapsed += dt;
  metres += Math.abs(s.speed) * dt;
  if (s.hits !== hits) {
    damage = Math.min(100, damage + Math.max(1, Math.round(s.lastHitSpeed * 1.6)));
    // Somebody else drove into the player, or the same scrape goes on.
    if (s.lastHitOwn > OWN_FAULT && elapsed > scrapeUntil)
      fine('collision', s.lastHitType === 'traffic' || s.lastHitType === 'tram' ? 150 : 75);
    scrapeUntil = elapsed + 4;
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
const STALL = 80; // ms, a longer frame is loading and says nothing about the drawing speed
function frame(now) {
  if (now - last > STALL) stamp += now - last - STALL;
  const dt = Math.max(0.001, Math.min(0.1, (now - last) / 1000));
  last = now;
  if (!manual && playing) {
    advance(dt);
    frames++;
    if (now - stamp > 1500) {
      fps = (frames * 1000) / (now - stamp);
      if (picture === 'auto' && fps < 42 && quality > LOWEST) {
        const next = Math.max(LOWEST, quality * 0.8);
        sharpen(next, next < 0.85 ? 610 : 850, next < 0.85 ? 0.0035 : 0.0026);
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
await rest();
preview();
const initial = chosen();
spawn(initial[0], initial[1], initial.spawn);
await rest();
render(0);
previewReady = true;
$('go').disabled = false;
onLanguage(() => {
  $('drive').textContent = nav.path.length ? t.again : t.go;
  preview();
});
if (new URLSearchParams(location.search).has('test')) {
  window.roam = {
    world,
    land,
    scene,
    camera,
    renderer,
    day,
    snow,
    car,
    model,
    ai,
    atlas,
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
