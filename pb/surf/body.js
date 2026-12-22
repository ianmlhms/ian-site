/* The surfer's body as one continuous skin (own design, generated at load): a few round shapes blended into each other (a signed distance
 * field), turned into a mesh once, and bent by 20 bones that surfer-model.js poses every frame. The suit's cut, the seams, the folds and the
 * face are painted in the fragment shader from the rest position, so they stay crisp however coarse the mesh is. The rest pose is half way
 * between lying straight and a deep crouch (bent knees, arms half out): so neither end has to stretch the skin far. */
const THREE = window.THREE;

export const BONES = { thigh: 0.43, shin: 0.43, upper: 0.29, fore: 0.27 };
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const along = (from, len, x, y, z) => v(x, y, z).normalize().multiplyScalar(len).add(from);

/** The rest joints (rider space: y up, he faces +z, his left is +x; the pelvis is the origin). R = the mirror image of L. */
export const REST = (() => {
  const lHip = v(0.088, 0, 0), lSh = v(0.17, 0.44, 0);
  const lKnee = along(lHip, BONES.thigh, 0.36, -0.78, 0.5), lFoot = along(lKnee, BONES.shin, 0.04, -0.9, -0.44);
  const lEl = along(lSh, BONES.upper, 0.8, -0.58, -0.1), lHand = along(lEl, BONES.fore, 0.8, -0.3, 0.42);
  const out = { pelvis: v(0, 0, 0), chest: v(0, 0.44, 0), neck: v(0, 0.525, 0), lHip, lSh, lKnee, lFoot, lEl, lHand };
  for (const k of Object.keys(out)) if (k[0] === 'l') out['r' + k.slice(1)] = v(-out[k].x, out[k].y, out[k].z);
  return out;
})();

/* ------------------------------------------------------------------ shapes */
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** a rounded cone from a (radius r1) to b (radius r2) */
export function cone(a, b, r1, r2) {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, l2 = bx * bx + by * by + bz * bz;
  return (x, y, z) => {
    const px = x - a.x, py = y - a.y, pz = z - a.z;
    const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l2));
    const qx = px - bx * t, qy = py - by * t, qz = pz - bz * t;
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - (r1 + (r2 - r1) * t);      // (Math.hypot is ten times slower)
  };
}
export function ellipsoid(cx, cy, cz, rx, ry, rz) {
  return (x, y, z) => {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
    const k0 = Math.sqrt(px * px + py * py + pz * pz), k1 = Math.sqrt(px * px / (rx * rx) + py * py / (ry * ry) + pz * pz / (rz * rz));
    return k1 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
  };
}
/** Shapes blended one after the other: [[shape, blend width], ...]. field.near(x, y, z, r) = the same field with only the shapes that matter
 * within r of a point (most of them do not: that is what makes the meshing quick). */
export function blend(list) {
  const field = (x, y, z) => { let d = 1e3; for (let i = 0; i < list.length; i++) d = smin(d, list[i][0](x, y, z), list[i][1]); return d; };
  field.near = (x, y, z, r) => { const ds = list.map((e) => e[0](x, y, z)), lim = Math.min(...ds) + 3 * r + 0.03; return blend(list.filter((e, i) => ds[i] < lim)); };
  return field;
}

/** Naive surface nets: one vertex per cell the surface passes through, pulled onto the surface; normals from the field itself. */
export function meshOf(sdf, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const D = new Float32Array(nx * ny * nz), B = 4, reach = B * h * 1.35, local = new Map(), fields = [];
  const blockOf = (i, j, k) => ((k >> 2) * 1024 + (j >> 2)) * 1024 + (i >> 2);
  for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) {
    const c = sdf(lo[0] + (i0 + B / 2) * h, lo[1] + (j0 + B / 2) * h, lo[2] + (k0 + B / 2) * h), far = Math.abs(c) > reach;     // nothing near: the whole block at once
    const f = far || !sdf.near ? sdf : sdf.near(lo[0] + (i0 + B / 2) * h, lo[1] + (j0 + B / 2) * h, lo[2] + (k0 + B / 2) * h, B * h);
    local.set(blockOf(i0, j0, k0), f);
    for (let k = k0; k < Math.min(nz, k0 + B); k++) for (let j = j0; j < Math.min(ny, j0 + B); j++) for (let i = i0; i < Math.min(nx, i0 + B); i++) {
      D[(k * ny + j) * nx + i] = far ? c : f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
    }
  }
  const cell = new Int32Array(nx * ny * nz).fill(-1), pos = [], nrm = [], idx = [];
  const g = [0, 0, 0], e = h * 0.25;
  const grad = (f, x, y, z) => {
    g[0] = f(x + e, y, z) - f(x - e, y, z); g[1] = f(x, y + e, z) - f(x, y - e, z); g[2] = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(g[0], g[1], g[2]) || 1; g[0] /= l; g[1] /= l; g[2] /= l; return l / (2 * e);
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = (k * ny + j) * nx + i;
    let mask = 0;
    for (let c = 0; c < 8; c++) if (D[o + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny] < 0) mask |= 1 << c;
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let c = 0; c < 8; c++) for (let ax = 1; ax < 8; ax <<= 1) {
      if (c & ax) continue;
      const d0 = D[o + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny], c1 = c | ax, d1 = D[o + (c1 & 1) + ((c1 >> 1) & 1) * nx + (c1 >> 2) * nx * ny];
      if ((d0 < 0) === (d1 < 0)) continue;
      const t = d0 / (d0 - d1);
      sx += (c & 1) + (ax === 1 ? t : 0); sy += ((c >> 1) & 1) + (ax === 2 ? t : 0); sz += (c >> 2) + (ax === 4 ? t : 0); n++;
    }
    let x = lo[0] + (i + sx / n) * h, y = lo[1] + (j + sy / n) * h, z = lo[2] + (k + sz / n) * h;
    const f = local.get(blockOf(i, j, k));
    for (let it = 0; it < 2; it++) { const l = grad(f, x, y, z), d = Math.max(-h * 0.5, Math.min(h * 0.5, f(x, y, z) / Math.max(l, 0.4))); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; }
    grad(f, x, y, z); fields.push(f);
    cell[o] = pos.length / 3;
    pos.push(x, y, z); nrm.push(g[0], g[1], g[2]);
  }
  // a face for every grid edge the surface crosses
  const S = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = (k * ny + j) * nx + i, inside = D[o] < 0;
    for (let ax = 0; ax < 3; ax++) {
      if ((D[o + S[ax]] < 0) === inside) continue;
      const u = S[(ax + 1) % 3], w = S[(ax + 2) % 3];
      const a = cell[o - u - w], b = cell[o - w], c = cell[o], d = cell[o - u];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      if (inside) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
    }
  }
  return { pos, nrm, idx, fields };
}
/** 0 (in a fold, an armpit) .. 1 (open): how fast the field grows on the way out */
export function openness(sdf, p, n) {
  let o = 0, w = 0;
  for (const [d, k] of [[0.03, 1], [0.08, 0.9], [0.16, 0.7]]) { o += k * Math.max(0, Math.min(1, sdf(p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d) / d)); w += k; }
  return o / w;
}

/* ------------------------------------------------------------------ the body */
const R0 = REST;
const mid = (a, b, t) => v().lerpVectors(a, b, t);
function bodyField() {
  const calf = mid(R0.lKnee, R0.lFoot, 0.3).add(v(0, 0, -0.016)), knee = R0.lKnee, thigh = mid(R0.lHip, R0.lKnee, 0.35).add(v(0.004, 0.006, 0.012));
  const deltoid = mid(R0.lSh, R0.lEl, 0.16), biceps = mid(R0.lSh, R0.lEl, 0.55), foreM = mid(R0.lEl, R0.lHand, 0.25);
  const torso = blend([
    [ellipsoid(0, 0.03, -0.002, 0.118, 0.115, 0.086), 0.01],          // the pelvis
    [ellipsoid(0, 0.17, 0.0, 0.12, 0.15, 0.085), 0.07],           // the waist
    [ellipsoid(0, 0.315, -0.006, 0.15, 0.16, 0.103), 0.07],         // the ribs
    [ellipsoid(0.07, 0.375, 0.05, 0.078, 0.06, 0.036), 0.06],     // the chest
    [ellipsoid(0.086, 0.335, -0.062, 0.07, 0.1, 0.04), 0.045],       // the back
    [ellipsoid(0.048, -0.022, -0.02, 0.06, 0.085, 0.052), 0.07],     // the bottom
    [cone(v(0.02, 0.5, -0.018), v(0.145, 0.452, -0.012), 0.046, 0.046), 0.05],    // the shoulders' slope to the neck
    [cone(v(0, 0.44, -0.012), v(0, 0.6, 0.01), 0.057, 0.049), 0.045],            // the neck
  ]);
  const arm = blend([
    [cone(R0.lSh, deltoid, 0.062, 0.06), 0.01], [cone(deltoid, biceps, 0.057, 0.049), 0.03], [cone(biceps, R0.lEl, 0.048, 0.038), 0.03],
    [cone(R0.lEl, foreM, 0.037, 0.043), 0.03], [cone(foreM, R0.lHand, 0.042, 0.027), 0.03],
  ]);
  const leg = blend([
    [cone(R0.lHip, thigh, 0.07, 0.077), 0.01], [cone(thigh, knee, 0.076, 0.054), 0.04],
    [ellipsoid(knee.x, knee.y, knee.z + 0.014, 0.042, 0.05, 0.042), 0.03],
    [cone(knee, calf, 0.05, 0.055), 0.03], [cone(calf, R0.lFoot, 0.053, 0.033), 0.04],
  ]);
  const join = (T, A, L) => (x, y, z) => { const a = Math.abs(x); return smin(smin(T(a, y, z), A(a, y, z), 0.05), L(a, y, z), 0.05); };
  const field = join(torso, arm, leg);
  field.near = (x, y, z, r) => { const a = Math.abs(x); return join(torso.near(a, y, z, r), arm.near(a, y, z, r), leg.near(a, y, z, r)); };
  return field;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** nearest point on the segment ab: { d = distance, t = 0..1, s = metres along it (also beyond the ends) } */
function toSegment(p, a, b) {
  const ab = v().subVectors(b, a), len = ab.length(), ap = v().subVectors(p, a), s = ap.dot(ab) / len, t = Math.min(1, Math.max(0, s / len));
  return { d: ap.addScaledVector(ab, -t).length(), t, s };
}
/** The bones, in skin index order (Swing = follows the trunk, Twist = also turns with the elbow / knee). */
export const BONE_IDS = ['pelvis', 'spine', 'chest', 'neck',
  'lArmSwing', 'lArmTwist', 'lFore', 'lHand', 'rArmSwing', 'rArmTwist', 'rFore', 'rHand',
  'lLegSwing', 'lLegTwist', 'lShin', 'lFoot', 'rLegSwing', 'rLegTwist', 'rShin', 'rFoot'];
const B = Object.fromEntries(BONE_IDS.map((k, i) => [k, i]));

/** the skin of one vertex: weights, and the painter's coordinates (metres along the arm / the leg, -1..1 back to front around a limb) */
function skinOf(p) {
  const L = p.x >= 0, q = v(Math.abs(p.x), p.y, p.z), w = new Float64Array(BONE_IDS.length), side = L ? 'l' : 'r';
  const up = toSegment(q, R0.lSh, R0.lEl), fo = toSegment(q, R0.lEl, R0.lHand), th = toSegment(q, R0.lHip, R0.lKnee), sh = toSegment(q, R0.lKnee, R0.lFoot);
  const bend = (joint, a, b) => v().subVectors(q, joint).dot(v().copy(a).normalize().add(v().copy(b).normalize()).normalize());
  const dU = v().subVectors(R0.lEl, R0.lSh), dF = v().subVectors(R0.lHand, R0.lEl), dT = v().subVectors(R0.lKnee, R0.lHip), dS = v().subVectors(R0.lFoot, R0.lKnee);
  const nearArm = Math.min(up.d, fo.d), nearLeg = Math.min(th.d, sh.d);
  const arm = nearArm < nearLeg ? sstep(-0.07, 0.06, bend(R0.lSh, v(1, 0, 0), dU)) * (1 - sstep(0.075, 0.13, nearArm)) : 0;
  const leg = nearArm < nearLeg && q.y > 0 ? 0 : sstep(-0.08, 0.09, bend(R0.lHip, v(0.1, -1, 0), dT));
  const fore = sstep(-0.05, 0.05, bend(R0.lEl, dU, dF)), shin = sstep(-0.06, 0.06, bend(R0.lKnee, dT, dS));
  const armTw = sstep(0.25, 0.85, up.t), legTw = sstep(0.2, 0.85, th.t);
  w[B[side + 'ArmSwing']] = arm * (1 - fore) * (1 - armTw); w[B[side + 'ArmTwist']] = arm * (1 - fore) * armTw; w[B[side + 'Fore']] = arm * fore;
  // between the thighs both legs pull
  const own = 0.5 + 0.5 * sstep(0, 0.035, q.x);
  for (const [s, k] of [[side, own], [L ? 'r' : 'l', 1 - own]]) {
    w[B[s + 'LegSwing']] = leg * k * (1 - shin) * (1 - legTw); w[B[s + 'LegTwist']] = leg * k * (1 - shin) * legTw; w[B[s + 'Shin']] = leg * k * shin;
  }
  const trunk = Math.max(0, 1 - arm - leg), y = q.y;
  const neck = sstep(0.47, 0.54, y), chest = sstep(0.19, 0.34, y) * (1 - neck), pelvis = 1 - sstep(0.03, 0.19, y);
  w[B.neck] = trunk * neck; w[B.chest] = trunk * chest; w[B.pelvis] = trunk * pelvis; w[B.spine] = trunk * Math.max(0, 1 - neck - chest - pelvis);
  const top = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), sum = top.reduce((a, i) => a + w[i], 0);
  const onFore = fo.d < up.d, onShin = sh.d < th.d;
  const armAt = (onFore ? BONES.upper + Math.max(0, fo.s) : Math.min(BONES.upper, up.s)) - 1.5 * Math.max(0, nearArm - 0.07);
  const legAt = (onShin ? BONES.thigh + Math.max(0, sh.s) : Math.min(BONES.thigh, th.s)) - (nearArm < nearLeg ? 1 : 0);
  const [a, b] = nearArm < nearLeg ? (onFore ? [R0.lEl, R0.lHand] : [R0.lSh, R0.lEl]) : (onShin ? [R0.lKnee, R0.lFoot] : [R0.lHip, R0.lKnee]);
  const c = v().lerpVectors(a, b, toSegment(q, a, b).t), r = v().subVectors(q, c).normalize();
  return { i: top, w: top.map((i) => w[i] / sum), armAt, legAt: Math.max(-1, legAt), round: r.z };
}

/* hands and feet: small fields of their own, each stuck to one bone */
function handField(sd) {
  // y from the wrist to the finger tips, x = the back of the hand, z across the knuckles (sd: the thumb's side)
  const parts = [[ellipsoid(0, 0.048, 0, 0.0165, 0.046, 0.037), 0.01], [cone(v(0, -0.02, 0), v(0, 0.03, 0), 0.025, 0.02), 0.02]];
  [0.062, 0.072, 0.067, 0.052].forEach((len, k) => {
    const z = sd * (0.028 - k * 0.0185), a = v(0, 0.076, z), m = v(-0.006, 0.076 + len * 0.52, z * 1.2), b = v(-0.022, 0.076 + len * 0.95, z * 1.28);
    parts.push([cone(a, m, 0.0098, 0.009), 0.008], [cone(m, b, 0.009, 0.0072), 0.004]);
  });
  parts.push([cone(v(-0.004, 0.02, sd * 0.024), v(-0.014, 0.058, sd * 0.054), 0.014, 0.0105), 0.014], [cone(v(-0.014, 0.058, sd * 0.054), v(-0.018, 0.084, sd * 0.058), 0.0105, 0.008), 0.004]);
  return blend(parts);
}
function footField(sd) {
  // from the heel along +z to the toes, the sole at y = -0.045
  const parts = [[ellipsoid(0, -0.012, -0.03, 0.031, 0.034, 0.036), 0.01], [cone(v(0, 0.03, -0.006), v(0, -0.005, 0.0), 0.034, 0.03), 0.02], [cone(v(0, -0.004, 0.02), v(sd * 0.006, -0.024, 0.115), 0.032, 0.02), 0.03],
    [ellipsoid(sd * 0.004, -0.03, 0.115, 0.044, 0.017, 0.034), 0.02]];
  [[0.03, 0.165, 0.0135], [0.009, 0.17, 0.0105], [-0.009, 0.163, 0.0098], [-0.025, 0.153, 0.0092], [-0.038, 0.14, 0.0085]].forEach(([x, z, r]) => parts.push([cone(v(-sd * x, -0.03, 0.12), v(-sd * x * 1.08, -0.034, z), r, r * 0.92), 0.008]));
  const f = blend(parts);
  return (x, y, z) => smax(f(x, y, z), -0.045 - y, 0.01);
}

/* ------------------------------------------------------------------ the bones */
const bx = v(), by = v(), bz = v(), basisM = new THREE.Matrix4();
/** the turn whose y is yDir and whose z (or x) is as close to the hint as it can be */
function turnTo(out, yDir, hint, hintIsX = false) {
  by.copy(yDir).normalize();
  const h = hintIsX ? bx : bz;
  h.copy(hint).addScaledVector(by, -hint.dot(by));
  if (h.lengthSq() < 1e-8) h.set(by.y, -by.x, 0.01);
  h.normalize();
  if (hintIsX) bz.crossVectors(bx, by); else bx.crossVectors(by, bz);
  return out.setFromRotationMatrix(basisM.makeBasis(bx, by, bz));
}
/** which way a bent joint points: away from the line root - end */
const jointPoints = (a, m, b, out) => { by.subVectors(b, a).normalize(); out.subVectors(m, a); return out.addScaledVector(by, -out.dot(by)).normalize(); };
const REST_TOE = { l: v(0.2, 0, 1).normalize(), r: v(-0.2, 0, 1).normalize() }, UP = v(0, 1, 0);
/** what every limb's turn is measured from: its direction and its joint's direction in the rest pose */
const RQ = (() => {
  const out = {}, q = v();
  for (const s of ['l', 'r']) {
    jointPoints(R0[s + 'Sh'], R0[s + 'El'], R0[s + 'Hand'], q);
    out[s + 'ArmTwist'] = turnTo(new THREE.Quaternion(), v().subVectors(R0[s + 'El'], R0[s + 'Sh']), q).invert();
    out[s + 'Fore'] = turnTo(new THREE.Quaternion(), v().subVectors(R0[s + 'Hand'], R0[s + 'El']), q).invert();
    out[s + 'Hand'] = turnTo(new THREE.Quaternion(), v().subVectors(R0[s + 'Hand'], R0[s + 'El']), UP, true).invert();
    jointPoints(R0[s + 'Hip'], R0[s + 'Knee'], R0[s + 'Foot'], q);
    out[s + 'LegTwist'] = turnTo(new THREE.Quaternion(), v().subVectors(R0[s + 'Knee'], R0[s + 'Hip']), q).invert();
    out[s + 'Shin'] = turnTo(new THREE.Quaternion(), v().subVectors(R0[s + 'Foot'], R0[s + 'Knee']), q).invert();
    out[s + 'Foot'] = turnTo(new THREE.Quaternion(), UP, REST_TOE[s]).invert();
  }
  return out;
})();
const restAt = (bone, joint) => new THREE.Matrix4().makeRotationFromQuaternion(RQ[bone].clone().invert()).setPosition(R0[joint]);

/** 20 bones side by side (no hierarchy: every pose gives all the joints). At rest none of them is turned. */
export function createSkeleton() {
  const joint = { pelvis: R0.pelvis, spine: v(0, 0.2, 0), chest: R0.chest, neck: R0.neck };
  for (const s of ['l', 'r']) Object.assign(joint, { [s + 'ArmSwing']: R0[s + 'Sh'], [s + 'ArmTwist']: R0[s + 'Sh'], [s + 'Fore']: R0[s + 'El'], [s + 'Hand']: R0[s + 'Hand'], [s + 'LegSwing']: R0[s + 'Hip'], [s + 'LegTwist']: R0[s + 'Hip'], [s + 'Shin']: R0[s + 'Knee'], [s + 'Foot']: R0[s + 'Foot'] });
  const bones = BONE_IDS.map(() => new THREE.Bone());
  const skeleton = new THREE.Skeleton(bones, BONE_IDS.map((k) => new THREE.Matrix4().makeTranslation(-joint[k].x, -joint[k].y, -joint[k].z)));
  const b = Object.fromEntries(BONE_IDS.map((k, i) => [k, bones[i]]));
  const d = v(), q = v();
  const swing = (bone, trunk, at, rest0, rest1, dir) => {
    // the trunk's turn, then the shortest way to where the limb points
    q.subVectors(rest1, rest0).normalize().applyQuaternion(trunk.quaternion);
    bone.quaternion.setFromUnitVectors(q, d.copy(dir).normalize()).multiply(trunk.quaternion); bone.position.copy(at);
  };
  return {
    skeleton, bones,
    /** J = the joints; o = { pelvisY, hipX, chestY, shoulderX, neckX, curl (m: how far the back is rounded), lToe, rToe, lSole, rSole, lBack, rBack (the back of the hand) } */
    pose(J, o) {
      turnTo(b.pelvis.quaternion, o.pelvisY, o.hipX, true); b.pelvis.position.copy(J.pelvis);
      turnTo(b.chest.quaternion, o.chestY, o.shoulderX, true); b.chest.position.copy(J.chest);
      b.spine.quaternion.slerpQuaternions(b.pelvis.quaternion, b.chest.quaternion, 0.5);
      b.spine.position.lerpVectors(J.pelvis, J.chest, 0.2 / 0.44).addScaledVector(d.set(0, 0, -1).applyQuaternion(b.spine.quaternion), o.curl);
      turnTo(b.neck.quaternion, d.subVectors(J.neck, J.chest), o.neckX, true); b.neck.position.copy(J.neck);
      for (const s of ['l', 'r']) {
        const Sh = J[s + 'Sh'], El = J[s + 'El'], Ha = J[s + 'Hand'], Hi = J[s + 'Hip'], Kn = J[s + 'Knee'], Fo = J[s + 'Foot'];
        swing(b[s + 'ArmSwing'], b.chest, Sh, R0[s + 'Sh'], R0[s + 'El'], d.subVectors(El, Sh));
        swing(b[s + 'LegSwing'], b.pelvis, Hi, R0[s + 'Hip'], R0[s + 'Knee'], d.subVectors(Kn, Hi));
        const set = (bone, at, y, hint, isX = false) => { turnTo(b[s + bone].quaternion, y, hint, isX).multiply(RQ[s + bone]); b[s + bone].position.copy(at); };
        jointPoints(Sh, El, Ha, q);
        set('ArmTwist', Sh, d.subVectors(El, Sh), q); set('Fore', El, d.subVectors(Ha, El), q);
        set('Hand', Ha, d.subVectors(Ha, El), o[s + 'Back'], true);
        jointPoints(Hi, Kn, Fo, q);
        set('LegTwist', Hi, d.subVectors(Kn, Hi), q); set('Shin', Kn, d.subVectors(Fo, Kn), q);
        set('Foot', Fo, o[s + 'Sole'], o[s + 'Toe']);
      }
    },
  };
}

const cache = new Map();
/** The skinned geometry; coarse = 1 for the player, more for the others (each shared by all surfers who use it) */
export function bodyGeometry(coarse = 1) {
  if (cache.has(coarse)) return cache.get(coarse);
  const pos = [], nrm = [], idx = [], si = [], sw = [], paint = [];
  const add = (m, skin, at = null) => {
    const base = pos.length / 3, p = v(), n = v();
    for (let i = 0; i < m.pos.length; i += 3) {
      p.set(m.pos[i], m.pos[i + 1], m.pos[i + 2]); n.set(m.nrm[i], m.nrm[i + 1], m.nrm[i + 2]);
      const ao = openness(m.fields[i / 3], p.toArray(), n.toArray());
      if (at) { p.applyMatrix4(at); n.transformDirection(at); }
      const s = skin(p);
      pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z);
      for (let k = 0; k < 4; k++) { si.push(s.i[k] || 0); sw.push(s.w[k] || 0); }
      paint.push(s.armAt, s.legAt, s.round, ao);
    }
    for (const k of m.idx) idx.push(base + k);
  };
  add(meshOf(bodyField(), [-0.68, -0.8, -0.24], [0.68, 0.6, 0.36], 0.022 * coarse), skinOf);
  for (const [side, sd] of [['l', 1], ['r', -1]]) {
    add(meshOf(handField(sd), [-0.045, -0.055, -0.08], [0.04, 0.17, 0.08], 0.008 * coarse), () => ({ i: [B[side + 'Hand']], w: [1], armAt: 1, legAt: -1, round: 0 }), restAt(side + 'Hand', side + 'Hand'));
    add(meshOf(footField(sd), [-0.065, -0.07, -0.085], [0.065, 0.08, 0.2], 0.01 * coarse), () => ({ i: [B[side + 'Foot']], w: [1], armAt: -1, legAt: 1, round: 0 }), restAt(side + 'Foot', side + 'Foot'));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 4));
  g.setIndex(idx);
  cache.set(coarse, g);
  return g;
}
