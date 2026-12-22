/* A stylised surfer and board (own design): capsules between joint positions that a small pose system computes every frame
 * (two-bone IK for arms and legs), so lying and paddling, the pop-up, the riding stance with the arms out, the crouch in the barrel,
 * grabs and flips in the air and the tumble of a wipeout all come from a few target positions. The head is one vertex-coloured mesh
 * (a simple face: eyes, brows, nose, ears, mouth; the hair), hands have a thumb and four fingers, a leash runs from the back ankle to
 * the tail. Board frame: x = nose, y = up, z = the rider's toe side (he faces +z, regular stance: left foot forward). */
const THREE = window.THREE;

const UPRIGHT = 0.55;          // share of the board's tilt the rider's body does not follow
const UPPER_BODY = ['pelvis', 'chest', 'headAt', 'lHand', 'rHand'];
const BONES = { thigh: 0.43, shin: 0.43, upper: 0.29, fore: 0.27 };

function boardGeometry({ length = 1.86, width = 0.52, deck = 0xf4f1ea, stripe = 0x2c9bd1, bottom = 0x1f6fa3 } = {}) {
  const NU = 30, NV = 14;
  const pos = [], col = [], idx = [];
  const cDeck = new THREE.Color(deck), cStripe = new THREE.Color(stripe), cBottom = new THREE.Color(bottom), cPad = new THREE.Color(0x2a2d33);
  const halfW = (u) => {
    const w = u < 0.55 ? 0.5 + 0.5 * Math.sin(u / 0.55 * Math.PI / 2) : Math.pow(Math.max(0, Math.cos((u - 0.55) / 0.45 * Math.PI / 2)), 0.8);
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
      // the deck: a stringer, a coloured band along the rails, a dark traction pad on the tail; the bottom and rails in the board colour
      const st = onDeck && ((u > 0.52 && u < 0.58) || Math.abs(c * hw) < 0.01);
      const rail = onDeck && Math.abs(c) > 0.8 && u > 0.04 && u < 0.97;
      const pad = onDeck && u < 0.2 && u > 0.02 && Math.abs(c) < 0.75;
      const cc = onDeck ? (pad ? cPad : rail ? cStripe : st ? cStripe : cDeck) : cBottom;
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

/** Wet: the sky's light glances off the edges of the suit, the skin and the board (more on what faces up), so he does not read as a flat
 * black shape against a bright sea. */
function wet(mat, k = 1) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_HEMI_LIGHTS > 0
      float wetRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5);
      float wetUp = 0.5 + 0.5 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      outgoingLight += hemisphereLights[0].skyColor * (wetRim * (0.12 + 0.3 * wetUp) + 0.02 * wetUp * wetUp) * ${k.toFixed(2)};
      #endif
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `wet${k}`;
  return mat;
}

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

/** A body segment: a solid of revolution along +y from 0 to len, radius profile [[t, r], ...] (t 0..1), rounded ends. */
function limbGeometry(len, prof, radial = 10) {
  const pts = [new THREE.Vector2(0.0001, -prof[0][1] * 0.55)];
  const capN = 3;
  for (let i = 1; i <= capN; i++) { const a = (i / capN) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * prof[0][1], -Math.cos(a) * prof[0][1] * 0.55)); }
  for (const [t, r] of prof) pts.push(new THREE.Vector2(r, t * len));
  const last = prof[prof.length - 1][1];
  for (let i = 1; i <= capN; i++) { const a = (i / capN) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * last + 0.0001, len + Math.sin(a) * last * 0.55)); }
  return new THREE.LatheGeometry(pts, radial);
}
/** The torso (pelvis at y 0 to the base of the neck at y len): wide shoulders, a waist, flattened front to back; the shoulder line is
 * local x. Vertex colours: the suit, a panel down the sides and a thin accent line across the chest. */
function torsoGeometry(len, suit, panel) {
  const prof = [[0, 0.135], [0.16, 0.14], [0.36, 0.125], [0.55, 0.14], [0.72, 0.165], [0.86, 0.175], [0.95, 0.13], [1, 0.06]];
  const g = limbGeometry(len, prof, 16);
  const p = g.attributes.position, col = [];
  const cS = new THREE.Color(suit), cP = new THREE.Color(panel);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setZ(i, z * 0.66);                                    // flatter front to back
    const ang = Math.abs(Math.atan2(z, x));                 // 0 / PI at the sides
    const side = Math.min(ang, Math.PI - ang) < 0.15 && y > len * 0.15 && y < len * 0.62;
    const yoke = y > len * 0.72;                            // the shoulders: the colour the chase camera sees
    const c = side || yoke ? cP : cS;
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // the first and the last column are the same line down the back: one normal, else a hard seam shows there
  const nr = g.attributes.normal, rows = p.count / 17, last = p.count - rows, n = new THREE.Vector3();
  for (let i = 0; i < rows; i++) {
    n.set(nr.getX(i) + nr.getX(last + i), nr.getY(i) + nr.getY(last + i), nr.getZ(i) + nr.getZ(last + i)).normalize();
    nr.setXYZ(i, n.x, n.y, n.z); nr.setXYZ(last + i, n.x, n.y, n.z);
  }
  return g;
}
/** Colour every vertex of g with c (for merging differently coloured parts into one mesh). */
function paint(g, c) {
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const ell = (rx, ry, rz, ws = 8, hs = 6) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz);
/** The head in head space (the face looks along +z, up is +y; skull radii about 0.093, 0.113, 0.103): a simple, friendly face (dark
 * eyes under brow shading, a nose, ears, a hint of a mouth) and the hair, merged into one vertex-coloured mesh. */
function headGeometry(style, skinHex, hairHex) {
  const skin = new THREE.Color(skinHex), hair = new THREE.Color(hairHex);
  const shade = skin.clone().multiplyScalar(0.72), eye = new THREE.Color(0x1a120d), lip = skin.clone().lerp(new THREE.Color(0x8a3b32), 0.45);
  const R = [0.093, 0.113, 0.103];
  // a point on the skull's surface at azimuth az (0 = straight ahead, + = his left) and elevation el, pushed out by `out`
  const on = (az, el, out = 0) => new THREE.Vector3(R[0] * Math.sin(az) * Math.cos(el), R[1] * Math.sin(el), R[2] * Math.cos(az) * Math.cos(el)).multiplyScalar(1 + out);
  const at = (g, p, rx = 0, ry = 0, rz = 0) => { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(p.x, p.y, p.z); return g; };
  const parts = [];
  const skull = new THREE.SphereGeometry(1, 18, 14);
  { // a slightly narrower jaw and a flatter face
    const p = skull.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const jaw = y < 0 ? 1 - 0.22 * y * y : 1;
      p.setXYZ(i, x * R[0] * jaw, y * R[1], z * R[2] * (z > 0 ? 0.96 : 1) * (y < -0.4 ? 0.95 : 1));
    }
    skull.computeVertexNormals();
  }
  parts.push(paint(skull, skin));
  parts.push(paint(at(ell(0.034, 0.03, 0.03), on(0, -0.62, -0.25)), skin));                        // chin
  parts.push(paint(at(ell(0.011, 0.022, 0.015, 8, 6), on(0, -0.1, 0.02), -0.3), skin));              // nose
  for (const sd of [-1, 1]) {
    parts.push(paint(at(ell(0.026, 0.012, 0.012, 8, 5), on(sd * 0.36, 0.17, -0.06)), shade));       // the eye socket's shade
    parts.push(paint(at(ell(0.012, 0.0085, 0.008, 8, 5), on(sd * 0.36, 0.13, -0.03)), eye));        // the eye
    parts.push(paint(at(ell(0.022, 0.0055, 0.008, 8, 4), on(sd * 0.37, 0.3, 0.0), 0, 0, -sd * 0.12), hair));   // the brow
    parts.push(paint(at(ell(0.011, 0.026, 0.019, 8, 6), on(sd * 1.52, 0.0, -0.02)), shade));       // the ear
  }
  parts.push(paint(at(ell(0.021, 0.0055, 0.008, 8, 4), on(0, -0.42, -0.02)), lip));                // the mouth
  // the hair
  const cap = new THREE.SphereGeometry(1, 32, 10, 0, Math.PI * 2, 0, Math.PI * 0.6);
  { // wet locks: ridges from the crown outwards, a ragged hairline
    const p = cap.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const az = Math.atan2(p.getZ(i), p.getX(i)), low = 1 - p.getY(i), k = 1 + 0.09 * low * Math.sin(az * 7 + 1.3) + 0.05 * low * Math.sin(az * 13);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) - 0.16 * low * low * Math.abs(Math.sin(az * 5)), p.getZ(i) * k);
    }
    cap.computeVertexNormals();
  }
  cap.scale(0.104, 0.124, 0.116); cap.rotateX(-0.72); cap.translate(0, 0.012, -0.008);
  parts.push(paint(cap, hair));
  if (style === 'long') {
    const tail = limbGeometry(0.3, [[0, 0.07], [0.3, 0.085], [0.7, 0.07], [1, 0.03]], 10);
    tail.scale(1, 1, 0.45); tail.rotateX(Math.PI); tail.rotateX(0.22); tail.translate(0, 0.04, -0.085);
    parts.push(paint(tail, hair));
  } else if (style === 'bun') {
    parts.push(paint(new THREE.SphereGeometry(0.055, 10, 8).translate(0, 0.07, -0.11), hair));
  }
  return mergeGeometries(parts);
}
/** A hand in hand space (y from the wrist to the finger tips, x = the palm's normal, z across the knuckles): a palm, four slightly
 * curled fingers and a thumb. */
function handGeometry(side = 1) {
  const parts = [ell(0.017, 0.042, 0.038, 8, 6).translate(0, 0.045, 0)];
  const fingerLen = [0.052, 0.06, 0.057, 0.046];
  fingerLen.forEach((len, k) => {
    const f = limbGeometry(len, [[0, 0.0095], [0.6, 0.0085], [1, 0.0072]], 6);
    f.rotateZ(0.28 + k * 0.03); f.translate(0, 0.078, -0.027 + k * 0.018);
    parts.push(f);
  });
  const th = limbGeometry(0.05, [[0, 0.011], [1, 0.0085]], 6);
  th.rotateX(-0.9 * side); th.rotateZ(0.25); th.translate(0.006, 0.03, 0.03 * side);
  parts.push(th);
  return mergeGeometries(parts);
}
/** A foot: from the heel (behind the ankle) along +z to the toes, sole down; flat and wide at the ball, thin at the toes. */
function footGeometry() {
  const g = limbGeometry(0.21, [[0, 0.028], [0.3, 0.027], [0.7, 0.042], [0.9, 0.038], [1, 0.024]], 10);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = Math.min(1, Math.max(0, p.getY(i) / 0.21)); p.setZ(i, p.getZ(i) * (1 - 0.62 * t)); }
  g.rotateX(Math.PI / 2).translate(0, -0.014, -0.045);
  g.computeVertexNormals();
  return g;
}
function mergeGeometries(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const hasCol = list.every((g) => g.attributes.color);
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = hasCol ? new Float32Array(n * 3) : null, idx = [];
  let off = 0;
  for (const g of list) {
    const gp = g.attributes.position, gn = g.attributes.normal;
    pos.set(gp.array, off * 3); nrm.set(gn.array, off * 3);
    if (col) col.set(g.attributes.color.array, off * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < gp.count; i++) idx.push(i + off);
    off += gp.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(idx);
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

export function createSurferModel({ scene, suit = 0x35404b, panel = 0x3aa6bf, skin = 0xc68a62, hair = 0x5a3a22, hairStyle = 'short', sleeves = 'full', board = { deck: 0xf4f1ea, stripe: 0x2c9bd1, bottom: 0x1f6fa3 } } = {}) {
  const root = new THREE.Group();            // the board frame
  const boardMesh = new THREE.Mesh(boardGeometry(board), wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.0 }), 0.6));
  const boardHolder = new THREE.Group();
  boardHolder.add(boardMesh);
  const rider = new THREE.Group();
  root.add(rider);
  // wet neoprene: dark with a soft sheen
  const suitMat = wet(new THREE.MeshStandardMaterial({ color: suit, roughness: 0.34, metalness: 0.05 }));
  const torsoMat = wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.05 }));
  const skinMat = wet(new THREE.MeshStandardMaterial({ color: skin, roughness: 0.45 }), 0.7);
  const mesh = (g, mat) => { const m = new THREE.Mesh(g, mat); rider.add(m); return m; };
  const limb = (len, prof, mat) => { const m = mesh(limbGeometry(len, prof), mat); m.userData.len = len; return m; };
  // the upper arm: the shoulder in the yoke's colour (it runs on from the torso), the rest in the suit's or the skin's
  const sleeve = () => {
    const g = limbGeometry(BONES.upper, [[0, 0.066], [0.3, 0.06], [1, 0.043]]), p = g.attributes.position, col = [];
    const cP = new THREE.Color(panel), cA = new THREE.Color(sleeves === 'short' ? skin : suit);
    for (let i = 0; i < p.count; i++) { const c = p.getY(i) < BONES.upper * 0.32 ? cP : cA; col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = mesh(g, torsoMat); m.userData.len = BONES.upper; return m;
  };
  const TORSO = 0.46;
  const parts = {
    torso: mesh(torsoGeometry(TORSO, suit, panel), torsoMat),
    hips: mesh(new THREE.SphereGeometry(1, 14, 10).scale(0.15, 0.11, 0.115), suitMat),
    neck: limb(0.09, [[0, 0.052], [1, 0.047]], skinMat),
    lThigh: limb(BONES.thigh, [[0, 0.082], [0.25, 0.08], [0.7, 0.064], [1, 0.05]], suitMat),
    rThigh: limb(BONES.thigh, [[0, 0.082], [0.25, 0.08], [0.7, 0.064], [1, 0.05]], suitMat),
    lShin: limb(BONES.shin, [[0, 0.05], [0.28, 0.056], [0.75, 0.04], [1, 0.032]], suitMat),
    rShin: limb(BONES.shin, [[0, 0.05], [0.28, 0.056], [0.75, 0.04], [1, 0.032]], suitMat),
    lUpper: sleeve(), rUpper: sleeve(),
    lFore: limb(BONES.fore, [[0, 0.044], [0.3, 0.046], [1, 0.031]], skinMat),
    rFore: limb(BONES.fore, [[0, 0.044], [0.3, 0.046], [1, 0.031]], skinMat),
    lHand: mesh(handGeometry(), skinMat),
    rHand: mesh(handGeometry(-1), skinMat),
    lFoot: mesh(footGeometry(), skinMat),
    rFoot: mesh(footGeometry(), skinMat),
  };
  // the wetsuit sleeve ends at the wrist: forearms are suit coloured except a short skin cuff (the hand covers it)
  if (sleeves !== 'short') { parts.lFore.material = suitMat; parts.rFore.material = suitMat; }
  const head = new THREE.Mesh(headGeometry(hairStyle, skin, hair), wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), 0.7));
  rider.add(head);
  const leash = createLeash(new THREE.Color(panel).multiplyScalar(0.35));
  root.add(leash.mesh);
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

  const basis = new THREE.Matrix4(), bx = v(), by = v(), bz = v();
  /** mesh at origin with its local +y along yDir and local +x as close to xHint as possible; y scaled by sy. */
  function orient(m, origin, yDir, xHint, sy) {
    by.copy(yDir).normalize();
    bx.copy(xHint).addScaledVector(by, -xHint.dot(by));
    if (bx.lengthSq() < 1e-8) bx.set(by.y, -by.x, 0);
    bx.normalize(); bz.crossVectors(bx, by);
    basis.makeBasis(bx, by, bz);
    m.quaternion.setFromRotationMatrix(basis); m.position.copy(origin); m.scale.set(1, sy, 1);
  }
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
    P.pelvis.set(-0.3, 0.2, 0); P.chest.set(0.22, 0.3 + 0.03 * Math.sin(ph * 2) * pad, 0); P.headAt.set(0.52, 0.52, 0);   // back arched, head up
    // legs together, the feet resting on the tail (a little kick while paddling)
    P.lFoot.set(-1.0, 0.2 + 0.05 * Math.sin(t * 2) + 0.06 * pad * Math.sin(ph * 2), 0.05); P.rFoot.set(-1.01, 0.2 + 0.05 * Math.sin(t * 2 + 1) - 0.06 * pad * Math.sin(ph * 2), -0.05);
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
    stroke(ph * 2, 1, P.lHand); stroke(ph * 2 + Math.PI, -1, P.rHand);
    P.aPoleL.set(-0.3, 0.9 * pad - 0.3, 1); P.aPoleR.set(-0.3, 0.9 * pad - 0.3, -1);
  }
  function standPose(s, t) {
    const cr = s.crouch || 0, lean = s.lean || 0, pump = s.pump || 0;
    const bob = Math.sin(t * 7) * 0.03 * pump;
    const turn = Math.abs(lean);
    const hipH = 0.75 - 0.3 * cr - 0.15 * turn * (1 - cr) + bob;         // knees always bent, he sinks into a turn
    P.pelvis.set(-0.07, hipH, -0.03 + lean * 0.13);
    P.chest.set(0.09 + 0.08 * cr, hipH + 0.42 - 0.1 * cr - 0.05 * turn, 0.13 + 0.17 * cr + lean * 0.3);
    P.headAt.set(0.34, hipH + 0.67 - 0.12 * cr, 0.2 + lean * 0.34);
    P.lFoot.set(0.34, 0.07, 0.03); P.rFoot.set(-0.38, 0.07, -0.02);
    P.lPole.set(0.5, 0, 1); P.rPole.set(-0.1, 0, 1);
    // arms out for balance: the front arm reaches down the line, the back arm trails; leaning into a carve the inside hand drops to the water
    const sway = 0.1 * Math.sin(t * 1.7), sway2 = 0.08 * Math.cos(t * 1.3);
    P.lHand.set(0.68 - 0.12 * cr, hipH + 0.24 + sway - 0.12 * cr - Math.max(0, lean) * 0.4, 0.3 + lean * 0.4);
    P.rHand.set(-0.52 + 0.12 * cr, hipH + 0.24 + sway2 - 0.16 * cr + lean * 0.25, 0.26 + lean * 0.2);
    if (s.inTube) {
      // in the barrel: low, the front hand forward for balance, the back hand dragging in the face to stall
      P.lHand.set(0.62, hipH + 0.3, 0.35);
      P.rHand.set(-0.18, 0.12 + 0.03 * Math.sin(t * 9), 0.78);
    }
    P.twist = 0.45 + lean * 0.35;                 // the shoulders open towards the nose and lead the turn
    P.aPoleL.set(0, -1, 0.4); P.aPoleR.set(0, -1, 0.4);
  }
  function airPose(s, t) {
    standPose(s, t);
    // a flip tucks the knees up and grabs the rail
    const fl = s.flipTarget > 0 ? Math.sin(Math.min(1, Math.max(0, 1 - (s.flipTarget - s.flip) / (Math.PI * 2))) * Math.PI) : 0;
    const g = Math.max(s.grab || 0, fl * 0.85);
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
        if (st < 0.5) {
          // the pop-up: hands on the rails press the chest up, then the feet swing under
          L.pelvis.y = Math.max(L.pelvis.y, 0.2 + st * 0.9); L.chest.y += 0.25 * Math.sin(st * Math.PI * 2);
          const push = 1 - st / 0.5;
          L.lHand.lerp(tmpA.set(0.12, 0.08, 0.24), push); L.rHand.lerp(tmpA.set(0.12, 0.08, -0.24), push);
        }
      } else savePose();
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
      if (!lying && !wiping) side.set(Math.cos(P.twist), 0, -Math.sin(P.twist));
      // square to the spine like the torso mesh (level shoulders on a leaning back left a gap between the chest and the arm)
      tmpB.subVectors(J.chest, J.pelvis).normalize();
      if (!lying) side.addScaledVector(tmpB, -side.dot(tmpB)).normalize();
      J.lSh.copy(J.chest).addScaledVector(side, 0.17); J.rSh.copy(J.chest).addScaledVector(side, -0.17);
      if (lying) { J.lSh.z = J.chest.z + 0.19; J.rSh.z = J.chest.z - 0.19; J.lHip.z = 0.07; J.rHip.z = -0.07; }
      J.neck.copy(J.chest).addScaledVector(tmpB, 0.075);
      J.head.copy(J.neck).addScaledVector(tmpC.subVectors(L.headAt, J.neck).normalize(), 0.1);
      J.lFoot.copy(L.lFoot); J.rFoot.copy(L.rFoot); J.lHand.copy(L.lHand); J.rHand.copy(L.rHand);
      const kneePole = lying ? tmpC.set(0, -1, 0) : tmpC.set(0.15, 0.1, 1);
      solveIK(J.lHip, J.lFoot, BONES.thigh, BONES.shin, kneePole, J.lKnee);
      solveIK(J.rHip, J.rFoot, BONES.thigh, BONES.shin, kneePole, J.rKnee);
      const elbowPole = tmpC.copy(upright).multiplyScalar(-1).add(tmpA.set(-0.1, 0, -0.45));
      solveIK(J.lSh, J.lHand, BONES.upper, BONES.fore, lying ? P.aPoleL : elbowPole, J.lEl);
      solveIK(J.rSh, J.rHand, BONES.upper, BONES.fore, lying ? P.aPoleR : elbowPole, J.rEl);
      // re-derive hands / feet at the bone ends (the IK clamps reach)
      J.lFoot.copy(J.lKnee).addScaledVector(tmpA.subVectors(L.lFoot, J.lKnee).normalize(), BONES.shin);
      J.rFoot.copy(J.rKnee).addScaledVector(tmpA.subVectors(L.rFoot, J.rKnee).normalize(), BONES.shin);
      J.lHand.copy(J.lEl).addScaledVector(tmpA.subVectors(L.lHand, J.lEl).normalize(), BONES.fore);
      J.rHand.copy(J.rEl).addScaledVector(tmpA.subVectors(L.rHand, J.rEl).normalize(), BONES.fore);
      // the torso and hips follow the shoulder line; head, hands and feet get a full orientation too
      tmpB.subVectors(J.chest, J.pelvis);
      orient(parts.torso, J.pelvis, tmpB, tmpC.subVectors(J.lSh, J.rSh), tmpB.length() / TORSO);
      orient(parts.hips, tmpA.copy(J.lHip).add(J.rHip).multiplyScalar(0.5).addScaledVector(tmpB.normalize(), 0.03), tmpB, tmpC.subVectors(J.lHip, J.rHip), 1);
      place(parts.neck, J.chest, J.neck);
      head.position.copy(J.head);
      const face = lying ? tmpA.set(1, 0.5, 0) : s.inTube ? tmpA.set(1, -0.12, 0.28) : tmpA.set(1, -0.1, 0.25 + (s.lean || 0) * 0.55);
      if (wiping) face.set(Math.sin(s.tumble || 0), 0.2, Math.cos(s.tumble || 0));
      orientZ(head, J.head, face, lying ? tmpB.set(-0.5, 1, 0) : tmpB.subVectors(J.neck, J.chest));
      place(parts.lThigh, J.lHip, J.lKnee); place(parts.rThigh, J.rHip, J.rKnee);
      place(parts.lShin, J.lKnee, J.lFoot); place(parts.rShin, J.rKnee, J.rFoot);
      place(parts.lUpper, J.lSh, J.lEl); place(parts.rUpper, J.rSh, J.rEl);
      place(parts.lFore, J.lEl, J.lHand); place(parts.rFore, J.rEl, J.rHand);
      orient(parts.lHand, J.lHand, tmpB.subVectors(J.lHand, J.lEl), tmpC.subVectors(J.lSh, J.rSh), 1);
      orient(parts.rHand, J.rHand, tmpB.subVectors(J.rHand, J.rEl), tmpC.subVectors(J.lSh, J.rSh), 1);
      const toe = lying ? tmpA.set(-1, -0.12, 0) : tmpA.set(0.35, 0, 1);
      const sole = lying ? tmpB.set(-0.3, -1, 0) : tmpB.set(0, 1, 0);
      orientZ(parts.lFoot, J.lFoot, toe, sole); orientZ(parts.rFoot, J.rFoot, lying ? toe : tmpC.set(0.1, 0, 1), sole);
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
