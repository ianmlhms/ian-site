/* A stylised surfer and board (own design): capsules between joint positions that a small pose system computes every frame
 * (two-bone IK for arms and legs), so lying and paddling, the pop-up, the riding stance with the arms out, the crouch in the barrel,
 * grabs in the air and the tumble of a wipeout all come from a few target positions. Board frame: x = nose, y = up, z = the rider's
 * toe side (he faces +z, regular stance: left foot forward). */
const THREE = window.THREE;

const BONES = { thigh: 0.43, shin: 0.43, upper: 0.29, fore: 0.27 };

function boardGeometry({ length = 1.86, width = 0.52, deck = 0xf4f1ea, stripe = 0x2c9bd1, bottom = 0x1f6fa3 } = {}) {
  const NU = 30, NV = 14;
  const pos = [], col = [], idx = [];
  const cDeck = new THREE.Color(deck), cStripe = new THREE.Color(stripe), cBottom = new THREE.Color(bottom);
  const halfW = (u) => {
    const w = u < 0.6 ? 0.7 + 0.3 * Math.sin(u / 0.6 * Math.PI / 2) : Math.pow(Math.max(0, Math.cos((u - 0.6) / 0.4 * Math.PI / 2)), 0.7);
    return width / 2 * w + (u < 0.03 ? -0.02 * (0.03 - u) / 0.03 : 0);
  };
  const rocker = (u) => 0.07 * (2 * u - 1) * (2 * u - 1) + 0.09 * Math.pow(u, 4);
  for (let i = 0; i <= NU; i++) {
    const u = i / NU, x = (u - 0.5) * length, hw = Math.max(halfW(u), 0.004), r = rocker(u);
    const t = 0.03 + 0.035 * Math.sqrt(hw / (width / 2));
    for (let j = 0; j < NV; j++) {
      const a = j / NV * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const y = r + (s > 0 ? s * t : s * t * 0.35);
      pos.push(x, y, c * hw * (s > 0 ? 1 : 1.02));
      const onDeck = s > 0.15;
      const st = onDeck && ((u > 0.52 && u < 0.58) || Math.abs(c * hw) < 0.012);
      const cc = onDeck ? (st ? cStripe : cDeck) : cBottom;
      col.push(cc.r, cc.g, cc.b);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * NV + j, b = i * NV + (j + 1) % NV, c = (i + 1) * NV + j, d = (i + 1) * NV + (j + 1) % NV;
    idx.push(a, c, b, b, c, d);
  }
  // three fins under the tail
  const fin = (x, z, h) => {
    const base = pos.length / 3;
    pos.push(x + 0.06, 0.01, z, x - 0.05, 0.01, z, x - 0.08, -h, z);
    for (let k = 0; k < 3; k++) col.push(cBottom.r * 0.6, cBottom.g * 0.6, cBottom.b * 0.6);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 1);
  };
  fin(-length / 2 + 0.16, 0, 0.12); fin(-length / 2 + 0.3, 0.16, 0.1); fin(-length / 2 + 0.3, -0.16, 0.1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const v = (x, y, z) => new THREE.Vector3(x, y, z);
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

export function createSurferModel({ scene, suit = 0x253543, panel = 0xe0573a, skin = 0xc68a62, hair = 0x3a2416, board = {} } = {}) {
  const root = new THREE.Group();            // the board frame
  const boardMesh = new THREE.Mesh(boardGeometry(board), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.0 }));
  const boardHolder = new THREE.Group();
  boardHolder.add(boardMesh);
  const rider = new THREE.Group();
  root.add(rider);
  const suitMat = new THREE.MeshStandardMaterial({ color: suit, roughness: 0.6 });
  const panelMat = new THREE.MeshStandardMaterial({ color: panel, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.75 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.9 });
  const seg = (r, len, mat) => {
    const g = new THREE.CapsuleGeometry(r, len, 3, 8);
    g.translate(0, len / 2, 0);
    const m = new THREE.Mesh(g, mat);
    m.userData.len = len;
    rider.add(m);
    return m;
  };
  const parts = {
    torso: seg(0.14, 0.36, suitMat), stripe: seg(0.143, 0.12, panelMat), neck: seg(0.055, 0.08, skinMat),
    hips: seg(0.105, 0.16, suitMat), shoulders: seg(0.085, 0.3, suitMat),
    lThigh: seg(0.075, BONES.thigh, suitMat), rThigh: seg(0.075, BONES.thigh, suitMat),
    lShin: seg(0.06, BONES.shin, suitMat), rShin: seg(0.06, BONES.shin, suitMat),
    lUpper: seg(0.055, BONES.upper, suitMat), rUpper: seg(0.055, BONES.upper, suitMat),
    lFore: seg(0.045, BONES.fore, suitMat), rFore: seg(0.045, BONES.fore, suitMat),
    lHand: seg(0.04, 0.05, skinMat), rHand: seg(0.04, 0.05, skinMat),
    lFoot: seg(0.045, 0.14, skinMat), rFoot: seg(0.045, 0.14, skinMat),
  };
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), skinMat);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hairCap.rotation.x = -0.35;
  head.add(hairCap);
  const hairTail = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.16, 2, 6), hairMat);
  hairTail.position.set(0, -0.06, -0.1); hairTail.rotation.x = 0.5;
  head.add(hairTail);
  rider.add(head);
  root.add(boardHolder);
  scene.add(root);
  root.traverse((o) => { if (o.isMesh) o.castShadow = false; });

  const J = {
    pelvis: v(0, 0.8, 0), chest: v(0, 1.3, 0), neck: v(), head: v(),
    lHip: v(), rHip: v(), lKnee: v(), rKnee: v(), lFoot: v(), rFoot: v(),
    lSh: v(), rSh: v(), lEl: v(), rEl: v(), lHand: v(), rHand: v(),
  };
  const place = (mesh, a, b) => {
    mesh.position.copy(a);
    tmpC.subVectors(b, a);
    const len = tmpC.length();
    if (len < 1e-5) return;
    mesh.quaternion.setFromUnitVectors(up, tmpC.divideScalar(len));
    mesh.scale.set(1, Math.max(0.3, len / mesh.userData.len), 1);
  };

  /** Pose targets for a state, in the board frame. s = surfer state (surfer.js or a bot), t = time. */
  const P = { pelvis: v(), chest: v(), headAt: v(), lHand: v(), rHand: v(), lFoot: v(), rFoot: v(), lPole: v(), rPole: v(), aPoleL: v(), aPoleR: v() };
  function lyingPose(s, t) {
    const ph = s.paddlePhase || 0, pad = s.paddling || 0;
    P.pelvis.set(-0.32, 0.2, 0); P.chest.set(0.22, 0.26 + 0.03 * Math.sin(ph * 2) * pad, 0); P.headAt.set(0.5, 0.42, 0);
    P.lFoot.set(-1.05, 0.14 + 0.05 * Math.sin(t * 2), 0.13); P.rFoot.set(-1.07, 0.14 + 0.05 * Math.sin(t * 2 + 1), -0.13);
    P.lPole.set(0, 1, 0); P.rPole.set(0, 1, 0);
    const stroke = (phase) => {
      const c = Math.cos(phase), sn = Math.sin(phase);
      return pad > 0.05 ? [0.32 + 0.42 * c * pad, -0.12 - 0.26 * Math.max(0, sn) * pad + 0.22 * Math.max(0, -sn) * pad] : [0.15, 0.12];
    };
    const l = stroke(ph * 2), r = stroke(ph * 2 + Math.PI);
    P.lHand.set(l[0], l[1], 0.38); P.rHand.set(r[0], r[1], -0.38);
    P.aPoleL.set(-0.3, 1, 0.5); P.aPoleR.set(-0.3, 1, -0.5);
  }
  function standPose(s, t) {
    const cr = s.crouch || 0, lean = s.lean || 0, pump = s.pump || 0;
    const bob = Math.sin(t * 7) * 0.03 * pump;
    const hipH = 0.86 - 0.3 * cr - 0.06 * Math.abs(lean) + bob;
    P.pelvis.set(-0.03, hipH, 0.02 + lean * 0.1);
    P.chest.set(0.06 + 0.06 * cr, hipH + 0.46 - 0.1 * cr, 0.12 + 0.16 * cr + lean * 0.25);
    P.headAt.set(0.3, hipH + 0.72 - 0.12 * cr, 0.18 + lean * 0.3);
    P.lFoot.set(0.33, 0.07, 0.01); P.rFoot.set(-0.34, 0.07, 0.0);
    P.lPole.set(0.4, 0, 1); P.rPole.set(-0.2, 0, 1);
    // arms out for balance; leaning into a carve the inside hand drops towards the water
    P.lHand.set(0.78 - 0.2 * cr, hipH + 0.36 + 0.12 * Math.sin(t * 1.7) - 0.2 * cr + Math.max(0, lean) * -0.35, 0.24 + lean * 0.3);
    P.rHand.set(-0.66 + 0.15 * cr, hipH + 0.3 + 0.1 * Math.cos(t * 1.3) - 0.25 * cr + Math.min(0, lean) * 0.3, 0.32 + lean * 0.2);
    if (s.inTube) P.rHand.set(-0.25, hipH - 0.15, 0.7);        // trailing a hand in the face of the barrel
    P.aPoleL.set(0, -1, 0.4); P.aPoleR.set(0, -1, 0.4);
  }
  function airPose(s, t) {
    standPose(s, t);
    const g = s.grab || 0;
    P.pelvis.y -= 0.22 * g; P.chest.y -= 0.18 * g; P.headAt.y -= 0.18 * g;
    P.chest.z += 0.1 * g;
    P.lHand.lerp(tmpA.set(0.12, 0.12, 0.27), g);                // grab the toe-side rail
    P.rHand.lerp(tmpA.set(-0.9, 1.15, 0.1), g * 0.7);
  }
  const mixInto = (target, a, f) => target.lerp(a, f);
  const L = { pelvis: v(), chest: v(), headAt: v(), lHand: v(), rHand: v(), lFoot: v(), rFoot: v() };
  function lerpPose(f) { for (const k of Object.keys(L)) mixInto(L[k], P[k], f); }
  function savePose() { for (const k of Object.keys(L)) L[k].copy(P[k]); }

  const boardState = { free: false, x: 0, y: 0, z: 0, rx: 0, rz: 0 };
  return {
    root, rider, boardMesh, boardHolder,
    /** world position (x, y, z), board yaw (rad, three.js rotation about y), surface normal, roll, state, time */
    update(s, { x, y, z, yaw, nx = 0, ny = 1, nz = 0, roll = 0, t = 0, spin = 0 }) {
      root.position.set(x, y, z);
      // align the board's up with the water normal, then yaw, then roll into the turn
      const n = tmpA.set(nx, ny, nz).normalize();
      const qN = new THREE.Quaternion().setFromUnitVectors(up, n);
      const qY = new THREE.Quaternion().setFromAxisAngle(up, yaw + spin);
      const qR = new THREE.Quaternion().setFromAxisAngle(tmpB.set(1, 0, 0), roll);
      root.quaternion.copy(qN).multiply(qY).multiply(qR);
      // the pose
      const mode = s.mode;
      if (mode === 'paddle' || mode === 'duck') lyingPose(s, t);
      else if (mode === 'air') airPose(s, t);
      else standPose(s, t);
      if (mode === 'ride' && s.stand < 1) {
        savePose();
        const st = s.stand;
        lyingPose(s, t);
        const lie = {}; for (const k of Object.keys(L)) lie[k] = P[k].clone();
        standPose(s, t);
        for (const k of Object.keys(L)) { const a = lie[k], b = P[k]; L[k].copy(a).lerp(b, Math.min(1, st * 1.25)); }
        if (st < 0.5) { L.pelvis.y = Math.max(L.pelvis.y, 0.2 + st * 0.9); L.chest.y += 0.25 * Math.sin(st * Math.PI * 2); }
      } else savePose();
      // tumbling: flailing limbs
      const wiping = mode === 'wipe' || mode === 'fall';
      if (wiping) {
        const k = s.tumble || 0;
        L.lHand.set(Math.sin(k * 1.3) * 0.6, 1.2 + Math.cos(k) * 0.4, 0.5); L.rHand.set(Math.cos(k * 1.1) * 0.6, 1.0 + Math.sin(k * 0.9) * 0.4, -0.5);
        L.lFoot.set(0.3 + Math.sin(k) * 0.3, 0.1, 0.25); L.rFoot.set(-0.3, 0.2 + Math.cos(k * 1.2) * 0.3, -0.2);
        rider.rotation.set(Math.sin(k * 0.7) * 1.2, k * 0.6, Math.cos(k * 0.5) * 1.0);
        rider.position.set(0, 0.5, 0);
      } else { rider.rotation.set(0, 0, 0); rider.position.set(0, 0, 0); }
      // joints
      J.pelvis.copy(L.pelvis); J.chest.copy(L.chest);
      const side = tmpA.set(1, 0, 0);                     // the hips / shoulders line runs along the board (left = nose side)
      const lying = mode === 'paddle' || mode === 'duck' || (mode === 'ride' && s.stand < 0.4);
      if (lying) side.set(0, 0, 1);
      J.lHip.copy(J.pelvis).addScaledVector(side, 0.1); J.rHip.copy(J.pelvis).addScaledVector(side, -0.1);
      J.lSh.copy(J.chest).addScaledVector(side, 0.19); J.rSh.copy(J.chest).addScaledVector(side, -0.19);
      if (lying) { J.lSh.z = J.chest.z + 0.19; J.rSh.z = J.chest.z - 0.19; J.lHip.z = 0.1; J.rHip.z = -0.1; }
      tmpB.subVectors(J.chest, J.pelvis).normalize();
      J.neck.copy(J.chest).addScaledVector(tmpB, 0.1);
      J.head.copy(J.neck).addScaledVector(tmpC.subVectors(L.headAt, J.neck).normalize(), 0.15);
      J.lFoot.copy(L.lFoot); J.rFoot.copy(L.rFoot); J.lHand.copy(L.lHand); J.rHand.copy(L.rHand);
      const kneePole = lying ? tmpC.set(0, -1, 0) : tmpC.set(0.15, 0.1, 1);
      solveIK(J.lHip, J.lFoot, BONES.thigh, BONES.shin, kneePole, J.lKnee);
      solveIK(J.rHip, J.rFoot, BONES.thigh, BONES.shin, kneePole, J.rKnee);
      const elbowPole = lying ? v(0, 1, 0) : v(-0.2, -1, -0.5);
      solveIK(J.lSh, J.lHand, BONES.upper, BONES.fore, elbowPole, J.lEl);
      solveIK(J.rSh, J.rHand, BONES.upper, BONES.fore, elbowPole, J.rEl);
      // re-derive hands / feet at the bone ends (the IK clamps reach)
      J.lFoot.copy(J.lKnee).addScaledVector(tmpA.subVectors(L.lFoot, J.lKnee).normalize(), BONES.shin);
      J.rFoot.copy(J.rKnee).addScaledVector(tmpA.subVectors(L.rFoot, J.rKnee).normalize(), BONES.shin);
      J.lHand.copy(J.lEl).addScaledVector(tmpA.subVectors(L.lHand, J.lEl).normalize(), BONES.fore);
      J.rHand.copy(J.rEl).addScaledVector(tmpA.subVectors(L.rHand, J.rEl).normalize(), BONES.fore);
      place(parts.torso, J.pelvis, J.chest);
      place(parts.stripe, tmpA.copy(J.pelvis).lerp(J.chest, 0.45), tmpB.copy(J.pelvis).lerp(J.chest, 0.75));
      place(parts.neck, J.chest, J.neck);
      place(parts.hips, J.rHip, J.lHip);
      place(parts.shoulders, tmpA.copy(J.rSh).lerp(J.lSh, 0.08), tmpB.copy(J.rSh).lerp(J.lSh, 0.92));
      head.position.copy(J.head);
      head.lookAt(tmpA.copy(J.head).add(lying ? tmpB.set(1, 0.4, 0) : tmpB.set(1, 0.05, 0.35)));
      if (!lying) head.rotateY(Math.PI / 2 - 0.9);
      place(parts.lThigh, J.lHip, J.lKnee); place(parts.rThigh, J.rHip, J.rKnee);
      place(parts.lShin, J.lKnee, J.lFoot); place(parts.rShin, J.rKnee, J.rFoot);
      place(parts.lUpper, J.lSh, J.lEl); place(parts.rUpper, J.rSh, J.rEl);
      place(parts.lFore, J.lEl, J.lHand); place(parts.rFore, J.rEl, J.rHand);
      place(parts.lHand, J.lHand, tmpA.copy(J.lHand).addScaledVector(tmpB.subVectors(J.lHand, J.lEl).normalize(), 0.06));
      place(parts.rHand, J.rHand, tmpA.copy(J.rHand).addScaledVector(tmpB.subVectors(J.rHand, J.rEl).normalize(), 0.06));
      place(parts.lFoot, J.lFoot, tmpA.copy(J.lFoot).add(tmpB.set(lying ? -0.12 : 0.02, lying ? 0 : -0.02, lying ? 0 : 0.13)));
      place(parts.rFoot, J.rFoot, tmpA.copy(J.rFoot).add(tmpB.set(lying ? -0.12 : 0.02, lying ? 0 : -0.02, lying ? 0 : 0.13)));
      // the board: with the rider, or tumbling loose on its leash in a wipeout
      if (wiping) {
        if (!boardState.free) { boardState.free = true; boardState.rx = 0; boardState.rz = 0; }
        boardState.rx += 0.09; boardState.rz += 0.05;
        boardHolder.position.set(1.2 + Math.sin(t * 2) * 0.3, 0.9 + Math.sin(t * 3) * 0.3, 0.6);
        boardHolder.rotation.set(boardState.rx, 0, Math.sin(boardState.rz) * 1.4);
      } else if (boardState.free) {
        boardState.free = false;
        boardHolder.position.set(0, 0, 0); boardHolder.rotation.set(0, 0, 0);
      }
      root.visible = true;
    },
    setVisible(vis) { root.visible = vis; },
    dispose() { scene.remove(root); },
  };
}
