/* Round 7-C: the first-person camera MODE (a separate mode next to the chase camera of camera.js / the look module; main.js switches).
 *   view    the skier's own eyes: only the ski tips and the poles are drawn (the body model is hidden), a subtle head bob with the speed
 *           and the bumps, a lean into the turn (camera roll from the edge angle), an FOV kick at speed, the skis' own direction (lagged,
 *           a little towards the motion: in a turn the tips point into the turn, as in the third person; scripts/ski/fp-steer-check.mjs)
 *   streak  a light radial motion streak over the picture on Mëttel and Héich (a CSS layer: no draw call, nothing on Niddreg)
 *   ride    on a lift the window view of liftride.js is the first-person view (main.js forces it while this mode is on)
 * The choice is saved (localStorage pb_ski_cam = 'fp' | 'chase'). Three draw calls: one merged mesh per ski, one merged pole mesh. */
import { FIRST_PERSON as FP } from './config.js';
import { handParts } from './fp-hands.js';
import { plankGeometry, SKI_MAIN, SKI_TAIL, BOARD_FULL, BOARD } from './skier-model.js';

const THREE = window.THREE;
const KEY = 'pb_ski_cam';
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const SKI_FEEL = [0.3, 0.55, 0.8], SKI_LIFT_MAX = 0.15;         // m ahead of the boots where the snow is felt, the most the skis are lifted
const SKI_WIDTH = 0.085, SKI_GAP = 0.12;                        // m: a ski's width, its middle line beside the boots' middle
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function readCamMode() { try { return localStorage.getItem(KEY) === 'fp' ? 'fp' : 'chase'; } catch (error) { return 'chase'; } }
export function writeCamMode(m) { try { localStorage.setItem(KEY, m); } catch (error) { console.warn('[ski] camera choice not saved', error.message); } }

function coloured(geo, hex) {
  const g = geo.toNonIndexed();
  const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function merge(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

/** A ski boot along +x, its sole at y = 0: a rounded shell, a low cuff leaning forward, two buckles. Low: from above a full cuff is a mug. */
function bootParts() {
  const shell = new THREE.SphereGeometry(1, 12, 8); shell.scale(0.175, 0.1, 0.056); shell.translate(0.02, 0.05, 0);
  const cuff = new THREE.SphereGeometry(1, 12, 8); cuff.scale(0.085, 0.1, 0.06); cuff.rotateZ(-0.3); cuff.translate(-0.05, 0.12, 0);
  const buckles = [[0.115, 0.135, -0.35], [0.06, 0.155, -0.2]].map(([x, y, tilt]) => { const b = new THREE.BoxGeometry(0.022, 0.012, 0.07); b.rotateZ(tilt); b.translate(x, y, 0); return [b, 0xc3c9d1]; });
  return [[shell, 0x363b45], [cuff, 0x2a2d34], ...buckles];
}

/** One ski along +x (tip at +x), centred on the boot: the third person's shaped plank (skier-model.js; sidecut, the shovel, the tail
 *  kick), a stripe down the middle, the binding, the boot. */
function skiGeometry(look) {
  const L = look.length || 1, W = look.width || 1;
  const secs = [...SKI_TAIL.slice(0, -1), ...SKI_MAIN].map(([x, y, w, h]) => [x * L, y, w * W, h]);
  const shovel = secs.length - 6;
  const parts = [plankGeometry(secs, 3, (i, c) => (i >= shovel ? look.tip : c === 1 && i > 2 ? look.art : look.base), 0x16171a)];
  const binding = new THREE.BoxGeometry(0.34, 0.04, SKI_WIDTH * W * 0.85); binding.translate(0, 0.045, 0); parts.push(coloured(binding, 0x2b2f36));
  for (const [g, hex] of bootParts()) { g.translate(0, 0.05, 0); parts.push(coloured(g, hex)); }
  return parts;
}
/** 28 Nov 2026: the snowboard along +x (the nose), the toe edge at +z: the plank, the bindings and both boots across it. */
function boardGeometry(look) {
  const parts = [plankGeometry(BOARD_FULL, 3, (i, c) => { const x = (BOARD_FULL[i][0] + BOARD_FULL[i + 1][0]) / 2; return Math.abs(x) > 0.6 ? look.tip : c === 1 ? look.art : look.base; }, 0x16171a)];
  for (const [x, yaw] of [[BOARD.foot, BOARD.front], [-BOARD.foot, BOARD.back]]) {
    const plate = new THREE.BoxGeometry(0.13, 0.02, 0.25); plate.translate(0, 0.023, 0);
    const high = new THREE.BoxGeometry(0.12, 0.16, 0.022); high.rotateX(-0.22); high.translate(0, 0.1, -0.118);
    const boot = bootParts().map(([g, hex]) => { g.rotateY(-Math.PI / 2); g.translate(0, 0.03, 0); return [g, hex]; });      // toes to the toe edge (+z)
    for (const [g, hex] of [[plate, 0x2b2f36], [high, 0x2b2f36], ...boot]) { g.rotateY(yaw); g.translate(x, 0, 0); parts.push(coloured(g, hex)); }
  }
  return parts;
}

export function createFirstPerson({ scene, overlay, look }) {
  const skiMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const skis = new THREE.Group();                              // the boots' frame on the slope; the children: left ski, right ski (each rolls onto its own edge)
  skis.name = 'ski-fp-skis'; skis.visible = false;
  scene.add(skis);
  for (const side of [-1, 1]) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), skiMat);
    mesh.position.z = side * SKI_GAP; mesh.frustumCulled = false;
    skis.add(mesh);
  }
  let skiHalfWidth = 0, boardOn = false;
  function buildSkis(lk) {
    boardOn = !!lk.board;
    skiHalfWidth = boardOn ? BOARD.halfWidth : SKI_WIDTH * (lk.width || 1) / 2;
    skis.children.forEach((mesh, i) => {
      mesh.geometry.dispose();
      mesh.geometry = boardOn ? (i ? new THREE.BufferGeometry() : merge(boardGeometry(lk))) : merge(skiGeometry(lk));
      mesh.position.z = boardOn ? 0 : (i ? 1 : -1) * SKI_GAP;
      mesh.visible = !boardOn || i === 0;
    });
  }
  buildSkis(look);
  // poles in camera space (built along -y from the grip at the origin, moved each frame onto the hands)
  const poleParts = [];
  for (const side of [-1, 1]) {
    const shaft = new THREE.CylinderGeometry(0.009, 0.009, 1.2, 6); shaft.translate(0, -0.6, 0);
    const grip = new THREE.CylinderGeometry(0.019, 0.017, 0.13, 8); grip.translate(0, 0.02, 0);
    const basket = new THREE.CylinderGeometry(0.045, 0.045, 0.012, 10); basket.translate(0, -1.08, 0);
    for (const [g, hex] of [[shaft, 0x9aa3ad], [grip, 0x16171a], [basket, 0x16171a]]) {
      g.rotateX(0.62); g.rotateZ(side * 0.2);                 // tilted forward-out, as held while skiing
      g.translate(side * 0.37, -0.4, -0.6);                   // R8b: lower and further out: the hands frame the picture, never fill it
      poleParts.push(coloured(g, hex));
    }
    for (const [g, hex] of handParts(side, [side * 0.365, -0.385, -0.59])) poleParts.push(coloured(g, hex));      // R8c: gloves + sleeves (fp-hands.js); R8d: on R8b's lower / wider grips
  }
  // 28 Nov 2026: on the snowboard no poles: the gloves lower and wider, out for balance
  const handsOnly = () => merge([-1, 1].flatMap((side) => handParts(side, [side * 0.44, -0.47, -0.55]).map(([g, hex]) => coloured(g, hex))));
  const poleGeo = merge(poleParts);
  let boardHands = null;
  const poles = new THREE.Mesh(poleGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  poles.name = 'ski-fp-poles'; poles.frustumCulled = false; poles.visible = false; poles.renderOrder = 9;
  scene.add(poles);
  const streak = document.createElement('div');
  streak.id = 'fpStreak';
  overlay.appendChild(streak);

  let yaw = null, bobT = 0, fovNow = FP.fov, lean = 0, shake = 0, dip = 0, on = false;
  const n = { x: 0, y: 1, z: 0 };
  const basis = new THREE.Matrix4(), ahead = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3();
  const out = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: FP.fov, roll: 0 };

  /** The first-person camera pose for a skier state (and the skis placed under him). normal(x, z, out), height(x, z). */
  function update(s, dt, time, normal, height) {
    const ground = height(s.x, s.z);
    const feetY = Math.max(s.y, ground);
    // the eyes follow the skis with a lag and look a little along the motion (a carving / skidding skier's tips point into the turn)
    const vx = s.vx || 0, vz = s.vz || 0;
    const slipAngle = wrapAngle(Math.atan2(vz, vx) - s.heading);
    const lookOut = s.grounded ? clamp(slipAngle * FP.motionLook, -FP.motionMax, FP.motionMax) * smoothstep(1, 4, Math.hypot(vx, vz)) : 0;
    if (yaw === null) yaw = s.heading;
    yaw += wrapAngle(s.heading + lookOut - yaw) * Math.min(1, dt * FP.yawRate);
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const speed = s.speed || 0;
    // skis: on the snow under the boots, exactly along the heading, lying on the slope, each rolled onto its edge (edge > 0 = turning
    // right = the right edge down, like the third person: skier-model.js) and lifted so that the edge touches the snow, not cuts it
    normal(s.x, s.z, n);
    const fx = Math.cos(s.heading), fz = Math.sin(s.heading);
    up.set(n.x, n.y, n.z).normalize();
    ahead.set(fx, -(up.x * fx + up.z * fz) / Math.max(0.2, up.y), fz).normalize();
    right.crossVectors(ahead, up);
    // the snow is a mesh of flat facets: where it bulges ahead of the boots the skis ride on the bulge instead of dipping under it
    let bulge = 0;
    if (s.grounded) for (const d of SKI_FEEL) for (const side of [-SKI_GAP, SKI_GAP]) {
      const x = s.x + ahead.x * d + right.x * side, z = s.z + ahead.z * d + right.z * side;
      bulge = Math.max(bulge, height(x, z) - (feetY + ahead.y * d + right.y * side));
    }
    skis.position.set(s.x, feetY + (s.grounded ? 0.01 + Math.min(bulge, SKI_LIFT_MAX) : 0), s.z);
    skis.quaternion.setFromRotationMatrix(basis.makeBasis(ahead, up, right));
    const skiRoll = (s.edge || 0) * FP.skiRoll;
    for (const mesh of skis.children) { mesh.rotation.x = skiRoll; mesh.position.y = skiHalfWidth * Math.abs(Math.sin(skiRoll)); }
    // the head: tuck lowers it, the bumps and the speed bob it, a landing dips it, the turn leans it
    const tuck = s.tuck || 0;
    const eye = FP.eye + (FP.eyeTuck - FP.eye) * tuck;
    bobT += dt * (2.2 + speed * 0.32);
    const bob = Math.sin(bobT * 2) * FP.bob * smoothstep(1, 12, speed) * (s.grounded ? 1 : 0.2);
    dip += (Math.min(0.25, (s.landed || 0) * 0.3) - dip) * Math.min(1, dt * 10);
    const wantLean = -(s.edge || 0) * FP.lean * smoothstep(3, 14, speed);
    lean += (wantLean - lean) * Math.min(1, dt * 6);
    const tumble = s.crash > 0 ? Math.sin(time * 6) * 0.5 : 0;
    shake += (tumble - shake) * Math.min(1, dt * 6);
    // the body leans round the BOOTS: the head goes to the inside of the turn with the roll. A roll alone (the eyes staying over the
    // skis) turned the skis in the picture to the outside: D = the tips to the left (Ian, 23 Nov)
    const inside = -Math.tan(lean) * eye * FP.headIn;
    out.x = s.x - cy * FP.back - sy * inside; out.z = s.z - sy * FP.back + cy * inside;
    out.y = Math.max(feetY + eye + bob - dip, height(out.x, out.z) + 0.5);
    // look along the skis, down the slope ahead (the ground 12 m ahead), a little down so the tips are in view
    const ax = s.x + cy * 12 - sy * inside, az = s.z + sy * 12 + cy * inside;
    const aheadY = Math.min(feetY, height(ax, az) + 0.4);
    out.tx = ax; out.tz = az;
    // about 20° down: the horizon in the upper third, the ski tips at the bottom of the picture
    out.ty = aheadY * 0.5 + feetY * 0.5 + eye - 4.6 - tuck * 0.4;
    const wantFov = FP.fov + FP.fovKick * smoothstep(FP.kickFrom, FP.kickTo, speed);
    fovNow += (wantFov - fovNow) * Math.min(1, dt * (wantFov > fovNow ? 2.2 : 1.4));
    out.fov = fovNow;
    out.roll = lean + shake;
    return out;
  }
  /** After the camera has its pose: the poles go with it (hands in front of the chest); the streak follows the speed. */
  function afterCamera(camera, s, streakOn) {
    poles.position.copy(camera.position);
    poles.quaternion.copy(camera.quaternion);
    if (s && s.tuck > 0.5 && !boardOn) poles.rotateX(-0.9 * s.tuck);           // tucked: the poles go under the arms
    const k = streakOn && s ? smoothstep(FP.streakFrom, 30, s.speed) * 0.32 : 0;
    streak.style.opacity = k > 0.005 ? k.toFixed(3) : '0';
    if (k > 0.005) streak.style.transform = `rotate(${((Math.random() - 0.5) * 2.4).toFixed(2)}deg) scale(${(1.02 + Math.random() * 0.02).toFixed(3)})`;
  }
  function setOn(v, ridingWindow = false) {
    on = !!v;
    skis.visible = on && !ridingWindow;
    poles.visible = on && !ridingWindow;
    if (!on) streak.style.opacity = '0';
  }
  return {
    update, afterCamera, setOn, snap() { yaw = null; },
    get on() { return on; },
    setLook(lk) {
      buildSkis(lk); skis.visible = on;
      if (boardOn && !boardHands) boardHands = handsOnly();
      poles.geometry = boardOn ? boardHands : poleGeo;
    },
    get board() { return boardOn; },
    meshes: { skis: () => skis, poles },
  };
}
