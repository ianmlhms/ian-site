// The loop of the game and the player, who is on foot, in a car or in the tram. The world is the one of Lux Roam.
import { t, onLanguage } from './i18n.js';
import { paintedDay } from '/pb/lux-roam/city.js';
import { load } from '/pb/lux-roam/world.js';
import { landscape } from '/pb/lux-roam/scene.js';
import { traffic } from '/pb/lux-roam/traffic.js';
import { solids } from '/pb/lux-roam/collisions.js';
import { createSound } from '/pb/lux-roam/sound.js';
import { createStreetSound } from './street-sound.js';
import { createSnow } from '/pb/lux-roam/snow.js';
import { skyMenu } from '/pb/lux-roam/sky-menu.js';
import { createAtlas } from '/pb/lux-roam/atlas.js';
import { createInput } from '/pb/lux-roam/input.js';
import { readChoice, writeChoice } from '/pb/lux-roam/env.js';
import { createFloor } from './floor.js';
import { createWalk, createOrbit } from './walk.js';
import { createPerson, loadPerson } from './person.js';
import { createVehicles } from './vehicles.js';
import { createRide } from './tram-ride.js';
import { createDrivers } from './driver.js';
import { createControls } from './controls.js';
import { createHouses } from './houses.js';
import { createArea } from './area.js';
import { createHud } from './hud.js';
import { SPOTS } from './spots.js';
const $ = (id) => document.getElementById(id),
  T = THREE;
const hud = createHud();
const renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: false, alpha: true }),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(60, 1, 0.12, 1350);
scene.background = new T.Color(0xbde2ef);
scene.fog = new T.FogExp2(0xcbe3ec, 0.00175);
const dome = new T.HemisphereLight(0xfffaf0, 0xcac1b2, 1.8),
  sun = new T.DirectionalLight(0xffedd5, 2.1);
sun.position.set(45, 70, 25);
scene.add(dome, sun);

// The picture: `auto` starts sharp and gets simpler when the device is too slow for it.
const PICTURES = ['auto', 'low', 'high'],
  PICTURE = 'pb_stad_picture',
  FAR = 1350,
  LOWEST = 0.7, // pixels per CSS pixel
  SLOW = 47; // frames per second
let picture = readChoice(PICTURE, PICTURES, 'auto');
const sharpest = () => (picture === 'low' ? LOWEST : Math.min(picture === 'high' ? 2 : 1.25, devicePixelRatio));
let quality = sharpest();
function resize() {
  renderer.setPixelRatio(quality);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize();

// A break between the steps of loading lets WebKit clear up on the way.
const rest = () => new Promise((done) => setTimeout(done));
const bodies = loadPerson();
const world = await load().catch((e) => {
  hud.result(t.fail);
  throw e;
});
await rest();
const day = paintedDay(scene, renderer),
  clearHaze = day.haze;
await rest();
const land = landscape(scene, world, day);
await rest();
const ai = traffic(scene, world, land.transport, day.env),
  collider = solids(world, land, ai),
  sound = createSound(),
  streetSound = createStreetSound(sound),
  floor = createFloor(scene);
await rest();
const [near, far] = await bodies,
  footing = (x, z, most) => {
    const g = floor.ground(x, z, most, most - 1.2);
    return g.y > -Infinity ? g.y : NaN;
  };
const person = createPerson({ scene, env: day.env, body: near, ground: footing });
const moving = (x, z, r, y) => {
  const hit = collider.collide(x, z, r, y);
  return hit && 'vx' in hit ? hit : null;
};
// The same for the camera, which may look over a car.
const inSight = (x, z, r, y) => {
  const hit = ai.collide(x, z, r, y, true);
  return (hit && hit.vehicle !== vehicles.live) || land.transport.sim.collide(x, z, r);
};
const inHouse = createHouses(world, land);
const walk = createWalk({ floor, solid: collider.solid, moving, inHouse }),
  orbit = createOrbit({ floor, solid: collider.solid, moving: inSight });
const track = land.transport.network.tracks[0],
  line = Array.from({ length: Math.ceil(track.length / 40) + 1 }, (_, i) => track.at(i * 40, {})).map(({ x, z }) => [x, z]),
  area = createArea(line);

/** Who plays. Everything in the world follows `player`; in the car it is the car. */
const player = { mode: 'foot', x: 0, y: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0, turn: 0, bumped: 0 };
// Somebody on foot as the traffic and the scenery see them: they look where the camera looks.
const ON_TRACK = 1.7; // m from the middle of a track: nearer, a tram waits for somebody on foot
const walker = { foot: true, x: 0, y: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0, width: 0.6, length: 0.6, grounded: false };
// Somebody in the tram: to everybody else they are a part of it.
const rider = { x: 0, y: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0, width: 2.6, length: 5, grounded: false };
const drivers = createDrivers({ scene, env: day.env, body: far, ground: footing, floor, solid: collider.solid, moving: (...at) => vehicles.hit(...at) || moving(...at), inHouse, world });
const vehicles = createVehicles({ scene, world, land, ai, day, collider, floor, walk, person, player, onDriver: drivers.add });
const ride = createRide({
  scene, world, transport: land.transport, day, player, sound, root: document.body, labels: t,
  blocked: () => !playing,
  onUse: () => use(),
  inWay: (x, z, r, y) => !!ai.collide(x, z, r, y) || !!vehicles.hit(x, z, r, y),
  free: (x, y, z) => !collider.solid(x, z, 0.4, y) && world.height(x, z, y) < y - 0.3,
  putDown(place) {
    Object.assign(player, { mode: 'foot', ...place, speed: 0, vx: 0, vz: 0 });
    floor.update(player.x, player.z, true);
    orbit.snap(place.heading);
    walk.enter(player, { ...player });
    person.plant(player);
  },
});
await rest();
const snow = createSnow(scene, day.env, vehicles.model);

let playing = false,
  manual = false,
  ready = false,
  started = false,
  elapsed = 0,
  mapTime = 0,
  spot = SPOTS.hamilius;
function sharpen(value, far = FAR, haze = clearHaze) {
  quality = value;
  camera.far = far;
  day.haze = haze;
  resize();
}
function choosePicture() {
  const low = picture === 'low';
  sharpen(sharpest(), low ? 610 : FAR, low ? 0.0035 : clearHaze);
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

const follows = () => {
  if (player.mode === 'car') return vehicles.state;
  if (ride.active) return Object.assign(rider, { x: player.x, y: player.y, z: player.z, heading: player.heading, h: player.heading, speed: player.speed, vx: player.vx, vz: player.vz });
  return Object.assign(walker, { x: player.x, y: player.y + 0.4, z: player.z, heading: orbit.o.yaw, speed: Math.min(player.speed, 3), vx: player.vx, vz: player.vz });
};
function surroundings(dt, all = false) {
  const s = follows();
  land.transport.sim.setObstacle(ride.active ? null : s.x, s.z, player.mode === 'foot' ? ON_TRACK : undefined);
  land.update(s, dt);
  collider.update(s);
  ai.move(s, dt, elapsed);
  if (player.mode === 'foot' || player.speed < 9) floor.update(s.x, s.z, all);
}
const tint = new T.Color();
// From one camera to the other in one movement when the player gets in or out.
const SEEN = ['x', 'y', 'z', 'tx', 'ty', 'tz', 'fov'],
  GLIDE = 0.9; // s
let shown = null,
  way = null;
function glide(view, dt) {
  const mode = player.mode;
  if (shown && mode !== shown.mode) {
    if (mode === 'foot') orbit.turn(Math.atan2(shown.tz - shown.z, shown.tx - shown.x));
    way = { from: shown, t: 0 };
  }
  if (way && (way.t += dt) < GLIDE) {
    const k = way.t / GLIDE,
      e = k * k * (3 - 2 * k);
    view = Object.fromEntries(SEEN.map((n) => [n, way.from[n] + (view[n] - way.from[n]) * e]));
  } else way = null;
  // While gliding the start of the movement stays what was seen at first.
  shown = way ? { ...way.from, mode } : { ...Object.fromEntries(SEEN.map((n) => [n, view[n]])), mode };
  return view;
}
function paint(dt) {
  const menu = !$('menu').hidden;
  if (menu && innerWidth > 720 && innerHeight > 560) camera.setViewOffset(innerWidth, innerHeight, -Math.min(innerWidth * 0.2, 230), 0, innerWidth, innerHeight);
  else if (camera.view?.enabled) camera.clearViewOffset();
  const view = glide(vehicles.camera(dt, elapsed) || ride.camera() || orbit.update(player, dt), dt);
  camera.position.set(view.x, view.y, view.z);
  camera.lookAt(view.tx, view.ty, view.tz);
  if (Math.abs(camera.fov - view.fov) > 0.05) {
    camera.fov = view.fov;
    camera.updateProjectionMatrix();
  }
  day.update(camera, elapsed, quality);
  const { uDay, uShade } = day.env.uniforms;
  dome.color.setHex(0xfffaf0).multiply(tint.setRGB(...uDay.value));
  dome.groundColor.setHex(0xcac1b2).multiply(tint);
  sun.color.setHex(0xffedd5).multiply(tint).multiplyScalar(uShade.value);
  if (day.env.state.night > 0.05) land.furniture.light(camera.position, day.env.uniforms.uPools.value);
  const s = follows(),
    covered = ride.inside || world.tunnelRoof(s.x, s.z) > s.y + 2;
  vehicles.draw(dt, covered);
  person.show(vehicles.personVisible && !ride.active && !(player.mode === 'foot' && orbit.o.close && !vehicles.busy));
  snow.update(renderer, camera, s, dt, { deep: player.mode === 'car' ? 0.6 : 0, covered });
  ai.draw(elapsed, camera.position);
  renderer.render(scene, camera);
}

const controls = createControls({ view: $('view'), root: document.body, labels: t, onUse: use, onLook: (dx, dy) => (player.mode === 'car' ? vehicles : ride.active ? ride : orbit).look(dx, dy) });
const pedals = createInput({ root: document.body, onAction: action, labels: t });
onLanguage(() => {
  pedals.setLabels(t);
  ride.label();
  controls.label();
});
function hands() {
  const touch = playing && controls.touch,
    car = player.mode === 'car',
    lever = player.mode === 'tramcab';
  pedals.setBlocked(!playing || !car || vehicles.busy);
  controls.block(!playing);
  pedals.showTouchUi(touch && car);
  controls.show(touch && !car && !lever);
  ride.cab.show(touch && lever);
}
function pause(value) {
  playing = !value && ready;
  skies.close();
  hud.menu(value, started);
  hands();
  if (value) {
    sound.update(0, vehicles.state, { throttle: 0 }, 0, false);
    hearStreet(0);
    ride.hush();
    if (ready) paint(0);
  } else {
    document.activeElement?.blur();
    sound.unlock();
    stamp = last = performance.now();
    frames = 0;
  }
}
/** The one button: get in or out. */
// What the player could get into or do in the tram: the car beside them, or the door of a tram when that is closer.
const carHere = () => (ride.active ? null : vehicles.near());
function use() {
  if (!playing || vehicles.busy) return;
  if (ride.near(carHere())) ride.use();
  else if (!ride.active) {
    const answer = vehicles.use();
    if (answer) hud.tip(t[answer], 2.4);
  }
  hands();
}
function action(key) {
  if (atlas.isOpen) {
    if (key === 'menu' || key === 'map') atlas.close();
    return;
  }
  if (key === 'menu' && started) pause(playing);
  if (key === 'map') openAtlas();
  if (!playing) return;
  if (key === 'time' || key === 'weather') skies.toggle();
  if (key === 'camera') player.mode === 'car' ? vehicles.nextCamera() : ride.active ? ride.nextCamera() : orbit.snap(player.heading);
  if (key === 'reset') back();
}
// Back to the nearest road, for whoever is lost.
function back() {
  if (vehicles.busy || ride.active) return;
  const { x, y, z } = player;
  if (player.mode === 'car') vehicles.reset();
  else {
    const q = world.near(x, z, y);
    if (!q) return;
    const side = q.e.w + 0.8,
      px = q.e.a.x + (q.e.b.x - q.e.a.x) * q.t,
      pz = q.e.a.z + (q.e.b.z - q.e.a.z) * q.t;
    put({ x: px - Math.sin(q.e.h) * side, z: pz + Math.cos(q.e.h) * side, y: q.h, heading: q.e.h });
  }
}
/** The player on foot at a place, with everything around it loaded. */
function put(place) {
  tries = 2;
  ride.stop();
  vehicles.stop();
  drivers.clear();
  Object.assign(player, { mode: 'foot', x: place.x, y: place.y ?? world.height(place.x, place.z), z: place.z, heading: place.heading, speed: 0, vx: 0, vz: 0 });
  orbit.snap(place.heading, place.up);
  shown = way = null;
  // The floor needs the blocks around; the first call makes them.
  for (let k = 0; k < 3; k++) surroundings(0, true);
  walk.enter(player, { ...player });
  person.plant(player);
  hands();
}
function begin(place) {
  elapsed = mapTime = 0;
  ai.reset();
  put(place);
  vehicles.bring();
  started = true;
  hud.begin();
  pause(false);
}
function openAtlas() {
  if (atlas.isOpen || !ready || vehicles.busy) return;
  const was = playing;
  playing = false;
  skies.close();
  hands();
  sound.update(0, vehicles.state, { throttle: 0 }, 0, false);
  hearStreet(0);
  atlas.open(player, [], (nodes) => {
    if (!nodes) {
      if (was) pause(false);
      return;
    }
    const { e, x, y, z, h } = nodes.spawn;
    if (area.outside(x, z).d > 0) {
      hud.tip(t.edge, 3);
      if (was) pause(false);
      return;
    }
    // In the car to the lane, on foot to the pavement beside it.
    if (player.mode === 'car') vehicles.jump(nodes.spawn);
    else {
      const side = e.w + 0.9 - ((x - e.a.x) * -Math.sin(h) + (z - e.a.z) * Math.cos(h));
      put({ x: x - Math.sin(h) * side, y, z: z + Math.cos(h) * side, heading: h });
    }
    started = true;
    pause(false);
  });
}
const atlas = createAtlas(world);

// The street the player is in, not the bridge high over them.
function street() {
  const q = world.near(player.x, player.z, player.y);
  return q && Math.abs(q.h - player.y) < 7 && q.dist < q.e.w + 45 ? q.e.name : '';
}
const PAVED = 4; // m beside a road that are paved
function hearStreet(dt, night = false, rain = 0) {
  const q = world.near(player.x, player.z, player.y),
    soft = player.mode === 'foot' && !(q && q.dist < q.e.w + PAVED) && (!land.bare(player.x, player.z) || world.rails.near(player.x, player.z)?.dist < 6) && !inHouse(player.x, player.z, player.y);
  streetSound.update(dt, { player, yaw: orbit.o.yaw, cars: ai.cars, soft, outside: player.mode === 'foot' ? 1 : 0.15, night, rain, active: playing });
}
function advance(dt, draw = true, hand = null) {
  if (!playing) return;
  elapsed += dt;
  const out = area.outside(player.x, player.z);
  let drive = null;
  if (player.mode === 'car') {
    drive = vehicles.update(dt, hand || pedals.read(), out, area.hold(out));
    if (drive.answer) hud.tip(t[drive.answer], 2.4);
  } else if (ride.active) {
    ride.update(dt, player.mode === 'tram' ? hand || controls.read(dt) : null);
  } else {
    const input = hand || controls.read(dt);
    if (!vehicles.step(dt)) {
      const { x, z } = player;
      walk.update(dt, input, orbit.o.yaw);
      // Beyond the border every step further out gets shorter.
      if (out.d > 0) {
        const away = Math.max(0, -((player.x - x) * out.x + (player.z - z) * out.z)) * (1 - area.hold(out));
        if (away > 0) walk.shift(out.x * away, out.z * away);
      }
    }
    person.update(dt, player);
  }
  drivers.update(dt, player);
  surroundings(dt);
  hud.update(dt, { player, out, near: ride.near(carHere()) || carHere(), tram: ride.info(), wait: player.mode === 'foot' ? ride.waiting(dt) : null, note: ride.note(), touch: controls.touch, road: street(), speed: vehicles.state.speed, busy: vehicles.busy, beacon: vehicles.beacon() });
  if (mode !== player.mode + vehicles.busy + controls.touch) {
    mode = player.mode + vehicles.busy + controls.touch;
    hands();
  }
  if (!draw) return;
  if (elapsed >= mapTime) {
    hud.map(world, player, ai, land, elapsed, vehicles.beacon(), orbit.o.yaw);
    mapTime = elapsed + 0.085;
  }
  const { night, rain } = day.env.state;
  sound.update(dt, vehicles.state, drive || { throttle: 0 }, rain || 0, player.mode === 'car');
  hearStreet(dt, night > 0.5, rain || 0);
  ride.sound(dt, { rain: rain || 0, muted: sound.muted });
  paint(dt);
}
let mode = '',
  last = performance.now(),
  frames = 0,
  stamp = last,
  fps = 0;
// Simpler when it is too slow. Loading a place makes it slow as well, so after some good seconds it tries again, twice at most.
const GOOD = 56, // frames per second
  PROOF = 4; // windows of 1.5 s
let good = 0,
  tries = 2;
function tune() {
  good = fps > GOOD ? good + 1 : 0;
  let next = quality;
  if (fps < SLOW) next = Math.max(LOWEST, quality * 0.8);
  else if (good >= PROOF && tries && quality < sharpest()) {
    next = Math.min(sharpest(), quality / 0.8 / 0.8);
    tries--;
    good = 0;
  }
  if (next !== quality) sharpen(next, next < 0.85 ? 610 : next < sharpest() ? 850 : FAR, next < 0.85 ? 0.0035 : next < sharpest() ? 0.0026 : clearHaze);
}
const STALL = 80; // ms, a longer frame is loading and says nothing about the drawing speed
function frame(now) {
  if (now - last > STALL) stamp += now - last - STALL;
  const dt = Math.max(0.001, Math.min(0.07, (now - last) / 1000));
  last = now;
  if (!manual && playing) {
    advance(dt);
    frames++;
    if (now - stamp > 1500) {
      fps = (frames * 1000) / (now - stamp);
      if (picture === 'auto') tune();
      stamp = now;
      frames = 0;
    }
  } else stamp = now;
  requestAnimationFrame(frame);
}
addEventListener('resize', () => {
  resize();
  if (!playing && ready) paint(0);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing && !manual) pause(true);
});
for (const [id, key] of Object.entries({ map: 'map', reset: 'reset', cam: 'camera' })) $(id).onclick = () => action(key);
$('map').onkeydown = (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  action('map');
};
$('pause').onclick = () => pause(true);
$('use').onclick = use;
$('audio').setAttribute('aria-pressed', 'true');
$('audio').onclick = () => {
  sound.setMuted(!sound.muted);
  $('audio').setAttribute('aria-pressed', String(!sound.muted));
};
hud.spots(SPOTS, (id) => {
  spot = SPOTS[id];
  if (ready) {
    put(spot);
    started = false;
    hud.menu(true, false);
    person.update(0, player);
    paint(0);
    warm = 0;
    requestAnimationFrame(warmup);
  }
});
$('go').onclick = $('start').onsubmit = (e) => {
  e.preventDefault();
  if (!ready) return;
  if (started) pause(false);
  else begin(spot);
};

await rest();
put(spot);
person.update(0, player);
await rest();
paint(0);
ready = true;
hud.ready();
// Fill the scenery behind the menu as it arrives, then leave the GPU alone until the game starts.
let warm = 0;
function warmup() {
  if (playing || manual || started) return;
  surroundings(0.016);
  person.update(0.016, player);
  paint(0.016);
  if (++warm < 90) requestAnimationFrame(warmup);
}
requestAnimationFrame(warmup);
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('test'))
  window.stad = {
    world, land, scene, camera, renderer, day, ai, collider, floor, walk, orbit, person, player, vehicles, area, atlas, controls, hud, sound, streetSound, ride, SPOTS, inHouse, drivers,
    advance, put, begin, paint, pause, use, action, surroundings,
    setManual(value) {
      manual = value;
      stamp = last = performance.now();
      frames = 0;
    },
    get fps() {
      return fps;
    },
    get quality() {
      return quality;
    },
    get playing() {
      return playing;
    },
  };
