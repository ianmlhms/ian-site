/* A stylised surfer and board (own design). A small pose system computes the joints every frame (two-bone IK), so lying and paddling, the
 * pop-up, the riding stance, the crouch in the barrel, grabs and flips in the air and the tumble of a wipeout all come from a few target
 * positions; one continuous skin (body.js) follows the joints, the head (head.js) looks where he goes, a leash runs from the back ankle to
 * the tail. Painted by surfer-paint.js. Board frame: x = nose, y = up, z = the rider's toe side (he faces +z, regular stance: left foot
 * forward). */
import { BONES, bodyGeometry, createSkeleton } from './body.js';
import { headGeometry } from './head.js';
import { paintedMaterial } from './surfer-paint.js';
import { SURF } from './config.js';

const THREE = window.THREE;

const BODY_MID = SURF.bodyMid, HEAD_OUT = SURF.headOut;
const UPRIGHT = 0.45;          // share of the board's tilt the rider's body does not follow
const UPPER_BODY = ['pelvis', 'chest', 'headAt', 'lHand', 'rHand'];

function boardGeometry({ length = 1.86, width = 0.52 } = {}) {
  const NU = 44, NV = 20;
  const pos = [], idx = [];
  const halfW = (u) => {
    const w = u < 0.55 ? 0.5 + 0.5 * Math.sin(u / 0.55 * Math.PI / 2) : Math.pow(Math.max(0, Math.cos((u - 0.55) / 0.45 * Math.PI / 2)), 0.8);
    return width / 2 * w + (u < 0.03 ? -0.02 * (0.03 - u) / 0.03 : 0);
  };
  const rocker = (u) => 0.07 * (2 * u - 1) * (2 * u - 1) + 0.09 * Math.pow(u, 4);
  for (let i = 0; i <= NU; i++) {
    const u = 1 - Math.pow(1 - i / NU, 1.35), x = (u - 0.5) * length, hw = Math.max(halfW(u), 0.004), r = rocker(u);       // (more slices towards the nose: it is round)
    const t = 0.03 + 0.035 * Math.sqrt(hw / (width / 2));
    for (let j = 0; j < NV; j++) {
      const a = j / NV * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(x, r + (s > 0 ? s * t : s * t * 0.35), Math.sign(c) * Math.pow(Math.abs(c), 0.85) * hw);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * NV + j, b = i * NV + (j + 1) % NV, c = (i + 1) * NV + j, d = (i + 1) * NV + (j + 1) % NV;
    idx.push(a, c, b, b, c, d);
  }
  // the tail is closed
  const tail = pos.length / 3; pos.push(-length / 2, rocker(0) + 0.01, 0);
  for (let j = 0; j < NV; j++) idx.push(tail, j, (j + 1) % NV);
  // three swept-back fins, thick in the middle
  const fin = (x, z, h) => {
    for (const sd of [-1, 1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= 5; i++) { const q = i / 5, back = -0.085 * q * q, half = 0.058 * Math.sqrt(1 - q * q * 0.93); pos.push(x + back + half, 0.012 - h * q, z, x + back, 0.012 - h * q, z + sd * 0.006 * (1 - q), x + back - half, 0.012 - h * q, z); }
      for (let i = 0; i < 5; i++) for (let k = 0; k < 2; k++) { const a = base + i * 3 + k; if (sd > 0) idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); else idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
    }
  };
  fin(-length / 2 + 0.16, 0, 0.12); fin(-length / 2 + 0.3, 0.16, 0.11); fin(-length / 2 + 0.3, -0.16, 0.11);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
let boardCache = null;

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const tmpQ = new THREE.Quaternion();
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

/** Two-bone IK: root, target, bone lengths, pole hint -> the middle joint (written to out). */
function solveIK(root, target, a, b, pole, out) {
  tmpA.subVectors(target, root);
  let d = tmpA.length();
  const maxD = a + b - 1e-3;
  if (d > maxD) { tmpA.multiplyScalar(maxD / d); d = maxD; }
  if (d < 1e-4) { out.copy(root).addScaledVector(pole, a); return out; }
  const dir = tmpA.clone().divideScalar(d);
  const x = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - x * x));
  tmpB.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (tmpB.lengthSq() < 1e-8) tmpB.set(0, 1, 0).addScaledVector(dir, -dir.y);
  tmpB.normalize();
  out.copy(root).addScaledVector(dir, x).addScaledVector(tmpB, h);
  return out;
}

/** The leash: a thin tube along a sagging curve, rebuilt every frame (N segments, 4 sides). */
const LEASH_N = 12;
function createLeash(color) {
  const pos = new Float32Array((LEASH_N + 1) * 4 * 3), idx = [];
  for (let i = 0; i < LEASH_N; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + (k + 1) % 4, c = a + 4, d = b + 4;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', attr); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color }));
  const p = new THREE.Vector3(), q = new THREE.Vector3(), t = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3(), mid = new THREE.Vector3();
  const R = 0.0065, LEN = 1.9;
  return {
    mesh,
    /** a = the ankle, b = the tail plug (same frame), down = the world's down in that frame */
    set(a, b, down) {
      const d = a.distanceTo(b);
      const sag = Math.sqrt(Math.max(0, LEN * LEN - d * d)) * 0.38;
      mid.copy(a).add(b).multiplyScalar(0.5).addScaledVector(down, sag);
      for (let i = 0; i <= LEASH_N; i++) {
        const u = i / LEASH_N, w = 1 - u;
        p.set(0, 0, 0).addScaledVector(a, w * w).addScaledVector(mid, 2 * u * w).addScaledVector(b, u * u);
        t.set(0, 0, 0).addScaledVector(mid.clone().sub(a), 2 * w).addScaledVector(q.copy(b).sub(mid), 2 * u).normalize();
        n1.set(0, 1, 0).cross(t); if (n1.lengthSq() < 1e-6) n1.set(1, 0, 0); n1.normalize(); n2.crossVectors(t, n1);
        for (let k = 0; k < 4; k++) {
          const ang = k * Math.PI / 2, ca = Math.cos(ang) * R, sa = Math.sin(ang) * R, vi = (i * 4 + k) * 3;
          pos[vi] = p.x + n1.x * ca + n2.x * sa; pos[vi + 1] = p.y + n1.y * ca + n2.y * sa; pos[vi + 2] = p.z + n1.z * ca + n2.z * sa;
        }
      }
      attr.needsUpdate = true;
    },
  };
}

/** Draws a surfer's state s (surfer.js) with its model. */
export function placeModel(model, s, t) {
  const yawPhi = s.phi + (s.fakie ? Math.PI : 0) + (s.wantRevert > 0 ? Math.PI * s.wantRevert : 0);
  model.update(s, { x: s.x, y: s.y - (s.mode === 'paddle' ? 0.04 + 0.1 * s.sit : 0), z: s.z, yaw: -yawPhi, nx: s.nx, ny: s.ny, nz: s.nz, roll: -s.lean * 0.55, t, spin: -(s.spin || 0), flip: s.flip || 0 });
}

export function createSurferModel({ scene, suit = 0x22303c, panel = 0xf2603a, skin = 0xc68a62, hair = 0x6b4426, hairStyle = 'short', sleeves = 'full', coarse = 1, board = { deck: 0xf6f0e2, stripe: 0xf2603a, bottom: 0x14506e } } = {}) {
  const root = new THREE.Group();            // the board frame
  const boardHolder = new THREE.Group(), rider = new THREE.Group();
  const boardMesh = new THREE.Mesh(boardCache || (boardCache = boardGeometry()), paintedMaterial('board', { a: board.deck, b: board.stripe, c: board.bottom, k: 0.6 }));
  boardHolder.add(boardMesh);
  root.add(rider, boardHolder);
  const { skeleton, bones, pose: poseBones } = createSkeleton();
  const body = new THREE.SkinnedMesh(bodyGeometry(coarse), paintedMaterial('body', { a: suit, b: panel, c: skin, cut: sleeves === 'short' ? 0.2 : 0.545 }));
  body.frustumCulled = false;                // (its bounds are the rest pose's)
  rider.add(...bones, body);
  body.bind(skeleton, new THREE.Matrix4());
  const sway = v(0, 0, 0);                   // where the loose hair hangs (head space)
  const head = new THREE.Mesh(headGeometry(hairStyle, coarse), paintedMaterial('head', { a: skin, b: hair, c: 0xf3efe6, k: 0.7, sway }));
  rider.add(head);
  const leash = createLeash(new THREE.Color(panel).multiplyScalar(0.12));
  root.add(leash.mesh);
  scene.add(root);

  const J = {
    pelvis: v(0, 0.8, 0), chest: v(0, 1.3, 0), neck: v(), head: v(),
    lHip: v(), rHip: v(), lKnee: v(), rKnee: v(), lFoot: v(), rFoot: v(),
    lSh: v(), rSh: v(), lEl: v(), rEl: v(), lHand: v(), rHand: v(),
  };
  const basis = new THREE.Matrix4(), bx = v(), by = v(), bz = v();
  /** mesh at origin with its local +z along zDir and local +y as close to yHint as possible. */
  function orientZ(m, origin, zDir, yHint) {
    bz.copy(zDir).normalize();
    by.copy(yHint).addScaledVector(bz, -yHint.dot(bz));
    if (by.lengthSq() < 1e-8) by.set(0, 1, 0);
    by.normalize(); bx.crossVectors(by, bz);
    basis.makeBasis(bx, by, bz);
    m.quaternion.setFromRotationMatrix(basis); m.position.copy(origin);
  }

  /** Pose targets for a state, in the board frame. s = surfer state (surfer.js or a bot), t = time. */
  const P = { pelvis: v(), chest: v(), headAt: v(), lHand: v(), rHand: v(), lFoot: v(), rFoot: v(), lPole: v(), rPole: v(), aPoleL: v(), aPoleR: v(), twist: 0 };
  function lyingPose(s, t) {
    const ph = s.paddlePhase || 0, pad = s.paddling || 0;
    P.pelvis.set(-0.2, 0.175, 0); P.chest.set(0.225, 0.29 + 0.03 * Math.sin(ph * 2) * pad, 0); P.headAt.set(0.5, 0.5, 0);   // back arched, head up
    // (on his belly, the head to the nose: his left is -z) legs together, the feet resting on the tail (a little kick while paddling)
    P.lFoot.set(-1.0, 0.2 + 0.05 * Math.sin(t * 2) + 0.06 * pad * Math.sin(ph * 2), -0.05); P.rFoot.set(-1.01, 0.2 + 0.05 * Math.sin(t * 2 + 1) - 0.06 * pad * Math.sin(ph * 2), 0.05);
    P.lPole.set(0, 1, 0); P.rPole.set(0, 1, 0);
    // the crawl: the hand enters the water ahead of the head next to the rail, pulls back under the board's edge to the hip, then
    // swings forward through the air with the elbow up
    const stroke = (phase, side, out) => {
      if (pad < 0.05) { out.set(0.74, -0.06, 0.27 * side); return; }
      const u = ((phase / (Math.PI * 2)) % 1 + 1) % 1;
      if (u < 0.55) { const k = u / 0.55; out.set(0.78 - 1.05 * k, -0.08 - 0.2 * Math.sin(k * Math.PI), (0.3 + 0.04 * Math.sin(k * Math.PI)) * side); }
      else { const k = (u - 0.55) / 0.45; out.set(-0.27 + 1.05 * k, 0.12 + 0.26 * Math.sin(k * Math.PI), (0.36 + 0.08 * Math.sin(k * Math.PI)) * side); }
      out.lerp(tmpB.set(0.74, -0.06, 0.27 * side), 1 - pad);
    };
    stroke(ph * 2, -1, P.lHand); stroke(ph * 2 + Math.PI, 1, P.rHand);
    P.aPoleL.set(-0.3, 0.9 * pad - 0.3, -1); P.aPoleR.set(-0.3, 0.9 * pad - 0.3, 1);
  }
  /** Waiting: astride the board a little behind its middle, the legs in the water, the hands on his thighs. */
  function sitPose(t) {
    const sway = 0.02 * Math.sin(t * 0.9), look = 0.05 * Math.sin(t * 0.37);
    P.pelvis.set(-0.18, 0.2, 0); P.chest.set(-0.12 + sway, 0.57, sway); P.headAt.set(-0.02 + sway, 0.86, look);
    P.lFoot.set(0.12 + 0.05 * Math.sin(t * 1.3), -0.42, -0.36); P.rFoot.set(0.12 - 0.05 * Math.sin(t * 1.3), -0.42, 0.36);
    P.lHand.set(0.16, 0.24, -0.2); P.rHand.set(0.16, 0.24, 0.2);
  }
  function standPose(s, t) {
    const cr = s.crouch || 0, lean = s.lean || 0, pump = s.pump || 0;
    const bob = Math.sin(t * 7) * 0.04 * pump, turn = Math.abs(lean);
    const hipH = 0.64 - 0.21 * cr - 0.1 * turn * (1 - cr) + bob;         // low on bent knees, he sinks into a turn
    P.pelvis.set(-0.1 + 0.03 * cr, hipH, -0.09 + lean * 0.13);
    P.chest.set(0.06 + 0.06 * cr, hipH + 0.385 - 0.06 * cr - 0.03 * turn, 0.05 + 0.11 * cr + lean * 0.28);
    P.headAt.set(0.24, hipH + 0.66 - 0.1 * cr, 0.1 + 0.08 * cr + lean * 0.3);
    P.lFoot.set(0.31, 0.125, 0.0); P.rFoot.set(-0.43, 0.12, -0.03);
    P.lPole.set(0.35, 0.1, 1); P.rPole.set(0.75, 0.1, 0.8);              // the back knee drops in towards the front one
    // the front arm points down the line, the back arm is up behind him; leaning into the wave the front hand drops to the water
    const sway = 0.05 * Math.sin(t * 1.7), sway2 = 0.05 * Math.cos(t * 1.3), into = Math.max(0, lean), away = Math.max(0, -lean);
    P.lHand.set(0.56 - 0.08 * cr, hipH + 0.33 + sway - 0.1 * cr - into * 0.4 + away * 0.12, 0.2 + lean * 0.42);
    P.rHand.set(-0.5 + 0.06 * cr, hipH + 0.62 + sway2 - 0.1 * cr + into * 0.08 - away * 0.42, 0.0 + lean * 0.3);
    if (s.inTube) {
      // in the barrel: low, the front hand forward for balance, the back hand dragging in the face to stall
      P.lHand.set(0.56, hipH + 0.3, 0.3);
      P.rHand.set(-0.22, 0.2 + 0.03 * Math.sin(t * 9), 0.72);
    }
    P.twist = 0.7 + lean * 0.35;                 // the shoulders open towards the nose and lead the turn
  }
  function airPose(s, t) {
    standPose(s, t);
    // a flip tucks the knees up and grabs the rail
    const fl = s.flipTarget > 0 ? Math.sin(Math.min(1, Math.max(0, 1 - (s.flipTarget - s.flip) / (Math.PI * 2))) * Math.PI) : 0;
    const g = Math.max(s.grab || 0, fl * 0.85);
    P.pelvis.y -= 0.22 * g; P.chest.y -= 0.18 * g; P.headAt.y -= 0.18 * g;
    P.chest.z += 0.1 * g;
    P.lHand.lerp(tmpA.set(0.12, 0.12, 0.27), g);                // grab the toe-side rail
    P.rHand.lerp(tmpA.set(-0.62, 1.15, 0.05), g * 0.7);
  }
  const mixInto = (target, a, f) => target.lerp(a, f);
  const L = { pelvis: v(), chest: v(), headAt: v(), lHand: v(), rHand: v(), lFoot: v(), rFoot: v() };
  function lerpPose(f) { for (const k of Object.keys(L)) mixInto(L[k], P[k], f); }
  function savePose() { for (const k of Object.keys(L)) L[k].copy(P[k]); }

  const qStart = new THREE.Quaternion(), qUp = new THREE.Quaternion(), lie = { pelvis: v(), chest: v(), headAt: v(), lHand: v(), rHand: v(), lFoot: v(), rFoot: v() };
  const LIMP = { pelvis: [0, 0.78, 0], chest: [0.1, 1.14, 0.06], headAt: [0.3, 1.36, 0.12] };
  let wasFalling = false, lastFall = 0;
  /** The body of a fall: the root is its middle, turned about the crest's line (the water rolls him over towards the beach). */
  function fallPose(s, t) {
    if (!wasFalling) { qStart.copy(lastRoot); lastFall = t; }
    wasFalling = true;
    const dt = Math.min(0.05, Math.max(0, t - lastFall)); lastFall = t;
    const k = s.tumble, open = Math.max(0, 1 - s.t / 0.7), soft = 0.5 + 0.5 * Math.sin(k * 1.7), kick = Math.sin(t * 9) * s.rise;
    // (an own slow twist on top of the roll, so no two turns look the same)
    root.quaternion.setFromAxisAngle(tmpB.set(1, 0, 0), -k).multiply(tmpQ.setFromAxisAngle(up, 0.8 * Math.sin(k * 0.6))).multiply(qStart);
    root.quaternion.slerp(qUp.setFromAxisAngle(up, -s.phi), s.rise * s.rise * (3 - 2 * s.rise));
    rider.quaternion.identity(); rider.position.set(0, -BODY_MID, 0);
    const reach = 0.35 + 0.5 * open;
    const at = {
      pelvis: tmpA.fromArray(LIMP.pelvis), chest: tmpB.fromArray(LIMP.chest), headAt: tmpC.fromArray(LIMP.headAt),
      lHand: v(0.2 + reach * Math.cos(k * 1.3), 1.42 + 0.35 * open - 0.25 * soft, 0.3 + 0.3 * Math.sin(k * 0.9)), rHand: v(-0.1 - reach * Math.cos(k), 1.38 + 0.4 * open - 0.35 * soft, -0.25 - 0.3 * Math.sin(k * 1.2)),
      lFoot: v(0.28 + 0.3 * open, 0.12 + 0.3 * soft, 0.25 * Math.sin(k * 0.8)), rFoot: v(-0.32 - 0.25 * open, 0.18 + 0.28 * (1 - soft), -0.2 * Math.cos(k * 0.7)),
    };
    if (s.rise > 0) {
      // upright in the water, the arms sculling at the surface, one hand on the way to the board, the legs kicking
      const scull = Math.sin(t * 6) * 0.12;
      for (const [key, x, y, z] of [['chest', 0.03, 1.2, 0.02], ['headAt', 0.08, 1.52, 0.03], ['lHand', 0.5, 1.28 + scull, 0.42 - scull], ['rHand', 0.42, 1.28 - scull, -0.4 + scull], ['lFoot', 0.12 + 0.2 * kick, 0.06, 0.08], ['rFoot', 0.05 - 0.2 * kick, 0.06, -0.08]]) at[key].lerp(tmpLimb.set(x, y, z), s.rise);
    }
    for (const key of Object.keys(L)) L[key].lerp(at[key], 1 - Math.exp(-dt * 9));      // from the pose he had
    savePoseTo(lie);
  }
  /** Back onto the board: from upright next to it (where he came up) over the rail to lying on it. */
  function climbPose(s) {
    const e = s.climb * s.climb * (3 - 2 * s.climb);
    tmpA.set(s.offX, 0, s.offZ).applyQuaternion(tmpQ.copy(root.quaternion).invert());
    rider.position.set(tmpA.x * e, -(BODY_MID + HEAD_OUT) * e + 0.32 * Math.sin(Math.PI * e), tmpA.z * e);
    rider.quaternion.identity();
    for (const key of Object.keys(L)) L[key].lerp(lie[key], e);
  }
  const savePoseTo = (to, from = L) => { for (const key of Object.keys(L)) to[key].copy(from[key]); };
  const tmpLimb = v(), lastRoot = new THREE.Quaternion();
  const O = { pelvisY: v(), hipX: v(), chestY: v(), shoulderX: v(), neckX: v(), curl: 0, lToe: v(), rToe: v(), lSole: v(), rSole: v(), lBack: v(), rBack: v() };
  const lastHead = v(), headNow = v(), wind = v();
  let lastT = -1;
  const qF = new THREE.Quaternion(), ankle = v(), tail = v(), down = v(), upright = v();
  return {
    root, rider, boardMesh, boardHolder,
    /** world position (x, y, z), board yaw (rad, three.js rotation about y), surface normal, roll, state, time */
    update(s, { x, y, z, yaw, nx = 0, ny = 1, nz = 0, roll = 0, t = 0, spin = 0, flip = 0 }) {
      root.position.set(x, y, z);
      // align the board's up with the water normal, then yaw, then roll into the turn
      const n = tmpA.set(nx, ny, nz).normalize();
      const qN = new THREE.Quaternion().setFromUnitVectors(up, n);
      const qY = new THREE.Quaternion().setFromAxisAngle(up, yaw + spin);
      const qR = new THREE.Quaternion().setFromAxisAngle(tmpB.set(1, 0, 0), roll);
      root.quaternion.copy(qN).multiply(qY).multiply(qR);
      if (flip) {
        // a flip rolls rider and board over the board's long axis around the rider's middle (heels first: a backflip)
        tmpC.set(0, 0.75, 0).applyQuaternion(root.quaternion);
        root.quaternion.multiply(qF.setFromAxisAngle(tmpB.set(1, 0, 0), -flip));
        root.position.add(tmpC).sub(tmpB.set(0, 0.75, 0).applyQuaternion(root.quaternion));
      }
      // the pose
      const mode = s.mode;
      if (mode !== 'wipe' && mode !== 'fall') { wasFalling = false; lastRoot.copy(root.quaternion); }
      const sit = mode === 'paddle' ? s.sit || 0 : 0;
      if (mode === 'paddle' || mode === 'duck') {
        lyingPose(s, t);
        if (sit > 0) { savePoseTo(lie, P); sitPose(t); for (const k of Object.keys(L)) P[k].lerp(lie[k], 1 - sit * sit * (3 - 2 * sit)); }
      }
      else if (mode === 'air') airPose(s, t);
      else standPose(s, t);
      if (mode === 'ride' && s.stand < 1) {
        savePose();
        const st = s.stand;
        lyingPose(s, t);
        const lie = {}; for (const k of Object.keys(L)) lie[k] = P[k].clone();
        standPose(s, t);
        for (const k of Object.keys(L)) { const a = lie[k], b = P[k]; L[k].copy(a).lerp(b, Math.min(1, st * 1.25)); }
        if (st < 0.5) {
          // the pop-up: hands on the rails press the chest up, then the feet swing under
          L.pelvis.y = Math.max(L.pelvis.y, 0.2 + st * 0.9); L.chest.y += 0.25 * Math.sin(st * Math.PI * 2);
          const push = 1 - st / 0.5;
          L.lHand.lerp(tmpA.set(0.12, 0.08, -0.24), push); L.rHand.lerp(tmpA.set(0.12, 0.08, 0.24), push);
        }
      } else if (mode !== 'wipe' && mode !== 'fall') savePose();
      // on a steep face the board tilts with the water, but he stays over his feet: his body turns part of the way back to upright
      upright.copy(up);
      if (mode === 'ride' && s.stand > 0.5) {
        down.copy(up).applyQuaternion(qF.copy(qN).multiply(qY).invert());        // the world's up in the board's frame
        down.lerp(up, 1 - UPRIGHT).normalize();
        qF.setFromUnitVectors(up, down);
        for (const k of UPPER_BODY) L[k].applyQuaternion(qF);
        L.pelvis.y -= 0.12 * (1 - down.y);
        upright.copy(down);
      }
      // a fall: thrown with arms and legs out, then small with the arms over his head while the water rolls him; at the end he swims up
      const wiping = mode === 'wipe' || mode === 'fall';
      if (wiping) fallPose(s, t); else if (s.climb > 0) climbPose(s); else { rider.quaternion.identity(); rider.position.set(0, 0, 0); }
      // joints
      J.pelvis.copy(L.pelvis); J.chest.copy(L.chest);
      const lying = (mode === 'paddle' && !(s.climb > 0.5)) || mode === 'duck' || (mode === 'ride' && s.stand < 0.4);
      const trunk = tmpB.subVectors(J.chest, J.pelvis).normalize();
      // the hips / shoulders line runs along the board (left = nose side); lying it runs across it
      const across = (out, turn) => { if (lying) out.set(0, 0, -1); else out.set(Math.cos(turn), 0, -Math.sin(turn)).addScaledVector(trunk, -Math.cos(turn) * trunk.x + Math.sin(turn) * trunk.z).normalize(); return out; };
      across(O.hipX, wiping ? 0 : P.twist * 0.35); across(O.shoulderX, wiping ? 0 : P.twist);
      O.pelvisY.copy(trunk).lerp(lying ? tmpA.set(1, 0, 0) : upright, lying ? 0.8 * (1 - sit) : 0.35).normalize();
      O.chestY.copy(trunk);
      if (lying) O.chestY.lerp(up, 0.22); else O.chestY.addScaledVector(tmpA.crossVectors(O.shoulderX, trunk), 0.16);        // the back is rounded
      O.chestY.normalize(); O.curl = lying ? -0.02 : 0.028;
      const hipW = lying ? 0.08 : 0.088;
      J.lHip.copy(J.pelvis).addScaledVector(O.hipX, hipW); J.rHip.copy(J.pelvis).addScaledVector(O.hipX, -hipW);
      J.lSh.copy(J.chest).addScaledVector(O.shoulderX, 0.17); J.rSh.copy(J.chest).addScaledVector(O.shoulderX, -0.17);
      // a raised arm lifts its shoulder
      J.lSh.addScaledVector(O.chestY, 0.05 * Math.max(0, Math.min(1, tmpA.subVectors(L.lHand, J.lSh).dot(O.chestY) * 2.5))); J.rSh.addScaledVector(O.chestY, 0.05 * Math.max(0, Math.min(1, tmpA.subVectors(L.rHand, J.rSh).dot(O.chestY) * 2.5)));
      J.neck.copy(J.chest).addScaledVector(O.chestY, 0.085);
      J.head.copy(J.neck).addScaledVector(tmpC.subVectors(L.headAt, J.neck).normalize(), 0.12);
      J.lFoot.copy(L.lFoot); J.rFoot.copy(L.rFoot); J.lHand.copy(L.lHand); J.rHand.copy(L.rHand);
      solveIK(J.lHip, J.lFoot, BONES.thigh, BONES.shin, lying ? tmpC.set(sit, 0.3 * sit - 1 + sit, -0.1 - 0.5 * sit) : tmpC.copy(P.lPole), J.lKnee);
      solveIK(J.rHip, J.rFoot, BONES.thigh, BONES.shin, lying ? tmpC.set(sit, 0.3 * sit - 1 + sit, 0.1 + 0.5 * sit) : tmpC.copy(P.rPole), J.rKnee);
      const elbowPole = tmpC.copy(upright).multiplyScalar(-1).add(tmpA.set(-0.1, 0, -0.45));
      solveIK(J.lSh, J.lHand, BONES.upper, BONES.fore, lying ? P.aPoleL : elbowPole, J.lEl);
      elbowPole.copy(upright).multiplyScalar(-1).add(tmpA.set(-0.35, 0, -0.35));
      solveIK(J.rSh, J.rHand, BONES.upper, BONES.fore, lying ? P.aPoleR : elbowPole, J.rEl);
      // re-derive hands / feet at the bone ends (the IK clamps reach)
      J.lFoot.copy(J.lKnee).addScaledVector(tmpA.subVectors(L.lFoot, J.lKnee).normalize(), BONES.shin);
      J.rFoot.copy(J.rKnee).addScaledVector(tmpA.subVectors(L.rFoot, J.rKnee).normalize(), BONES.shin);
      J.lHand.copy(J.lEl).addScaledVector(tmpA.subVectors(L.lHand, J.lEl).normalize(), BONES.fore);
      J.rHand.copy(J.rEl).addScaledVector(tmpA.subVectors(L.rHand, J.rEl).normalize(), BONES.fore);
      // where he looks: down the line, into the turn
      const face = lying ? tmpA.set(1, 0.12 - 0.12 * sit, 0.5 * sit * Math.sin(t * 0.37)) : s.inTube ? tmpA.set(1, -0.1, 0.24) : tmpA.set(1, -0.08, 0.2 + (s.lean || 0) * 0.5);
      if (wiping) face.set(0.9, -0.35 * (1 - s.rise), 0.4 * Math.sin(s.tumble * 0.7) * (1 - s.rise));
      orientZ(head, J.head, face, lying ? tmpB.set(-0.2 * (1 - sit), 1, 0) : tmpB.subVectors(J.neck, J.chest).normalize().add(upright));
      O.neckX.set(1, 0, 0).applyQuaternion(head.quaternion).lerp(O.shoulderX, 0.4);
      if (lying) { O.lToe.set(-1 + 1.9 * sit, -0.12 - 0.3 * sit, -0.08); O.rToe.set(-1 + 1.9 * sit, -0.12 - 0.3 * sit, 0.08); O.lSole.set(-0.3, -1 + 1.9 * sit, 0); O.rSole.copy(O.lSole); }
      else { O.lToe.set(0.62, 0, 0.8); O.rToe.set(0.12, 0, 1); O.lSole.copy(up); O.rSole.copy(up); }
      O.lBack.copy(up).addScaledVector(O.chestY, 0.3); O.rBack.copy(O.lBack);
      poseBones(J, O);
      // loose hair trails behind the head's way through the air
      headNow.copy(J.head).applyQuaternion(root.quaternion).add(root.position);
      const dtH = t - lastT;
      if (dtH > 0.001 && dtH < 0.2) {
        wind.subVectors(lastHead, headNow).divideScalar(dtH).multiplyScalar(0.011).clampLength(0, 0.12);
        wind.y += 0.02 * Math.sin(t * 9) * wind.length() * 8;
        wind.applyQuaternion(tmpQ.copy(root.quaternion).multiply(head.quaternion).invert());
        sway.lerp(wind, Math.min(1, dtH * 7));
      }
      lastHead.copy(headNow); lastT = t;
      // the board: under the rider, or loose on its leash in a fall
      if (wiping) {
        const b = s.board;
        qF.copy(root.quaternion).invert();
        boardHolder.position.set(b.x, b.y, b.z).sub(root.position).applyQuaternion(qF);
        bx.set(b.dx, b.dy, b.dz); bz.crossVectors(bx, up).normalize(); by.crossVectors(bz, bx).normalize();
        boardHolder.quaternion.setFromRotationMatrix(basis.makeBasis(bx, by, bz)).multiply(tmpQ.setFromAxisAngle(tmpA.set(1, 0, 0), b.roll)).premultiply(qF);
      } else { boardHolder.position.set(0, 0, 0); boardHolder.quaternion.identity(); }
      // the leash: from the back ankle to the plug on the tail
      rider.updateMatrix(); boardHolder.updateMatrix();
      ankle.copy(J.rFoot).addScaledVector(tmpA.subVectors(J.rKnee, J.rFoot).normalize(), 0.07).applyMatrix4(rider.matrix);
      tail.set(-0.84, 0.07, 0).applyMatrix4(boardHolder.matrix);
      down.set(0, -1, 0).applyQuaternion(tmpQ.copy(root.quaternion).invert());
      leash.set(ankle, tail, down);
      root.visible = true;
    },
    setVisible(vis) { root.visible = vis; },
    dispose() { scene.remove(root); },
  };
}
