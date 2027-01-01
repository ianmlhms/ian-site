// Makes pb/stad/person.bin, the figure of the game: node scripts/stad/person.mjs
// Every garment is a distance field (soft unions of capsules and ovals), meshed with surface nets, and gets the
// weights of its bones and its own soft shade. Forward is +x, up +y, right +z, feet at y = 0, arms a little away.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BONES, JOINTS, SLOTS } from '../../pb/stad/skeleton.js';

const mix = (a, b, t) => a + (b - a) * t,
  clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); },
  len = Math.hypot,
  union = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; },
  cut = (a, b, k) => -union(-a, b, k),
  both = (a, b, k) => -union(-a, -b, k);
// A table of [y, values…], read smoothly (Catmull-Rom).
const table = (rows) => (y, n) => {
  let i = 0;
  while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
  const a = rows[i], b = rows[i + 1], t = clamp((y - a[0]) / (b[0] - a[0])), p = rows[Math.max(0, i - 1)], q = rows[Math.min(rows.length - 1, i + 2)],
    h = b[0] - a[0], m0 = ((b[n] - p[n]) / (b[0] - p[0] || 1)) * h, m1 = ((q[n] - a[n]) / (q[0] - a[0] || 1)) * h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[n] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[n] + (t3 - t2) * m1;
};
const oval = (x, y, z, cx, cy, cz, a, b, c) => {
  const px = x - cx, py = y - cy, pz = z - cz, k0 = len(px / a, py / b, pz / c), k1 = len(px / a / a, py / b / b, pz / c / c);
  return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
// A capsule with two radii.
const limb = (x, y, z, [ax, ay, az], [bx, by, bz], ra, rb, flat = 1) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, t = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz));
  return len((x - ax - dx * t) * flat, y - ay - dy * t, z - az - dz * t) - mix(ra, rb, t);
};
const J = JOINTS, R = (name) => J[name + 'R'];
const shoulder = R('upperarm'), elbow = R('forearm'), wrist = R('hand'), hip = R('thigh'), knee = R('shin'), ankle = R('foot');
const along = (x, y, z, a, b) => { const d = b.map((v, i) => v - a[i]), l = len(...d); return ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l; };
const aside = (x, y, z, a, b) => { const d = b.map((v, i) => v - a[i]), l = len(...d), s = along(x, y, z, a, b) / l; return len(x - a[0] - d[0] * s, y - a[1] - d[1] * s, z - a[2] - d[2] * s); };
const ripple = (x, y, z) => Math.sin(x * 31 + 2.1 * Math.sin(y * 23 + z * 9)) * Math.sin(y * 37 + 1.7 * Math.sin(z * 29 - x * 13)) ;

// Half width, reach to the front, reach to the back, middle.
const trunk = table([
  [0.86, 0.163, 0.106, 0.124], [0.93, 0.168, 0.104, 0.126], [1.0, 0.161, 0.102, 0.112], [1.08, 0.153, 0.104, 0.099], [1.16, 0.156, 0.108, 0.102],
  [1.25, 0.168, 0.113, 0.113], [1.33, 0.176, 0.112, 0.118], [1.4, 0.168, 0.094, 0.109], [1.45, 0.128, 0.068, 0.09], [1.49, 0.086, 0.05, 0.072], [1.54, 0.064, 0.042, 0.062],
]);
const lean = (y) => 0.004 - 0.022 * smooth(1.3, 1.55, y) - 0.006 * smooth(1.05, 0.9, y);
function torso(x, y, z, more) {
  const Y = clamp(y, 0.86, 1.54), px = x - lean(Y), a = trunk(Y, 1) + more, b = trunk(Y, px > 0 ? 2 : 3) + more, e = 2.35,
    k = (Math.abs(z / a) ** e + Math.abs(px / b) ** e) ** (1 / e);
  return (k - 1) * Math.min(a, b) * 0.86;
}
function sweater(x, y, z) {
  const Z = Math.abs(z);
  let d = torso(x, y, z, 0.016);
  // The chest and the shoulder blades, not a tube.
  d = union(d, oval(x, y, Z, 0.045, 1.315, 0.075, 0.072, 0.085, 0.085), 0.06);
  d = union(d, oval(x, y, Z, -0.075, 1.33, 0.08, 0.06, 0.1, 0.075), 0.05);
  const down = 0.945 + 0.008 * Math.sin(z * 14 + x * 9);
  d = both(d, down - y, 0.012);
  d = both(d, y - 1.5 + 0.3 * (x + 0.02), 0.01);
  const s = along(x, y, Z, shoulder, elbow), t = along(x, y, Z, elbow, wrist);
  let arm = union(limb(x, y, Z, [shoulder[0], shoulder[1] + 0.004, shoulder[2] - 0.005], elbow, 0.0595, 0.048), limb(x, y, Z, elbow, wrist, 0.048, 0.039), 0.02);
  arm = union(arm, oval(x, y, Z, elbow[0] - 0.012, elbow[1], elbow[2], 0.045, 0.06, 0.045), 0.03);
  // Cloth gathers over the cuff and in the crook of the arm.
  arm -= 0.0045 * smooth(0.12, 0.2, t) * smooth(0.235, 0.215, t) * (1 + Math.sin(t * 190 + 3 * Math.sin(x * 40)));
  arm -= 0.0028 * Math.exp(-((t / 0.06) ** 2)) * Math.sin(t * 120 + 4 * x * 12);
  arm = both(arm, t - 0.238, 0.008);
  arm = Math.min(arm, both(limb(x, y, Z, elbow, wrist, 0.05, 0.034), both(t - 0.262, 0.2 - t, 0.004), 0.006));
  d = union(d, arm, s < 0.1 ? 0.05 : 0.02);
  // The ribbed hem and the collar.
  d = union(d, both(torso(x, y, z, 0.0035), Math.abs(y - 0.925) - 0.026, 0.008), 0.006);
  const ringY = y - 1.5 + 0.34 * (x + 0.02), ring = len(len((x + 0.018) / 1.02, z / 0.98) - 0.0665, ringY * 0.62) - 0.014;
  d = union(d, ring, 0.008);
  d += 0.0035 * ripple(x * 0.55, y * 0.5, z * 0.55) * smooth(0.96, 1.02, y) * smooth(1.42, 1.3, y);
  return Math.max(d, -(len(x + 0.018, z) - 0.055) * smooth(1.44, 1.5, y) - 1 + smooth(1.44, 1.5, y));
}
function trousers(x, y, z) {
  const Z = Math.abs(z);
  let hips = torso(x, Math.max(y, 0.86), z, -0.004);
  hips = union(hips, oval(x, y, Z, -0.062, 0.905, 0.073, 0.082, 0.085, 0.084), 0.04);
  hips = both(hips, 0.845 - y, 0.05);
  let leg = union(limb(x, y, Z, [hip[0] - 0.004, 0.86, hip[2] - 0.002], [knee[0] + 0.002, knee[1], knee[2]], 0.094, 0.0625), limb(x, y, Z, knee, [ankle[0] - 0.006, 0.07, ankle[2]], 0.0625, 0.055), 0.03);
  leg = union(leg, limb(x, y, Z, [-0.022, 0.4, knee[2]], [-0.022, 0.3, ankle[2]], 0.05, 0.046), 0.05);
  // Folds behind the knee and where the trousers meet the shoes.
  leg -= 0.0035 * Math.exp(-(((y - knee[1]) / 0.07) ** 2)) * Math.sin(y * 105 + 5 * Math.sin(x * 20 + z * 7));
  leg -= 0.006 * smooth(0.19, 0.1, y) * (0.6 + Math.sin(y * 125 + 2.5 * Math.sin(x * 26 + z * 15)));
  leg = both(leg, 0.052 - 0.12 * (x < 0 ? 0 : 0) - y, 0.008);
  let d = union(hips, leg, 0.045);
  d = Math.max(d, y - 1.02);
  d += 0.003 * ripple(x * 0.6, y * 0.35 + 3, z * 0.6) * smooth(0.5, 0.8, y);
  // The side seam.
  d += 0.0022 * Math.exp(-((x / 0.006) ** 2)) * (Z > hip[2] ? 1 : 0);
  return d;
}
const sole = (x, z, more) => {
  // The outline of the foot seen from above: heel, arch, ball, toes.
  const a = ankle[0], m = ankle[2] + 0.012 * smooth(0.0, 0.16, x - a) - 0.004, t = x - a;
  const w = mix(mix(0.034, 0.031, smooth(-0.05, 0.03, t)), 0.045, smooth(0.03, 0.12, t));
  const body = Math.max(Math.abs(z - m) - w - more, t - 0.11, -0.03 - t);
  return Math.min(body, len(t + 0.032, z - m) - 0.034 - more, oval(t, 0, z, 0.112, 0, m + 0.001, 0.072 + more, 1, 0.0455 + more));
};
function shoeSole(x, y, z) {
  const t = x - ankle[0], toe = 0.018 * smooth(0.12, 0.2, t) ** 2, d = sole(x, z, 0.006);
  return both(d, Math.max(toe - y, y - 0.031 - 0.008 * smooth(0.02, -0.06, t) - toe * 0.6), 0.007);
}
function shoe(x, y, z) {
  const t = x - ankle[0], m = ankle[2], toe = 0.018 * smooth(0.12, 0.2, t) ** 2;
  // High at the ankle, down over the laces, round at the toes.
  const top = mix(mix(0.112, 0.096, smooth(0.0, 0.05, t)), 0.056, smooth(0.045, 0.14, t)) + toe * 0.7;
  const pinch = 0.02 * clamp((y - 0.03) / 0.08);
  let d = both(sole(x, z, 0.001 - pinch), y - top + 2.2 * (z - m - 0.006) ** 2 / 0.05, 0.03);
  d = Math.max(d, 0.02 - y);
  // Laces and the tongue.
  const rise = along(x, y, z, [ankle[0] + 0.1, 0.075, m], [ankle[0] + 0.035, 0.108, m]);
  if (Math.abs(z - m - 0.006) < 0.024 && rise > 0 && rise < 0.075) d -= 0.003 * (0.5 + 0.5 * Math.cos(rise * 420));
  d = union(d, limb(x, y, z, [ankle[0] + 0.05, 0.1, m + 0.003], [ankle[0] + 0.035, 0.128, m + 0.003], 0.014, 0.012), 0.012);
  return d;
}
const HEAD = [0.004, 1.69, 0];
function head(x, y, z) {
  const Z = Math.abs(z);
  let d = oval(x, y, z, -0.008, 1.702, 0, 0.097, 0.088, 0.0755); // the skull
  d = union(d, oval(x, y, z, 0.03, 1.632, 0, 0.058, 0.075, 0.054), 0.05); // the face
  d = union(d, limb(x, y, Z, [0.0, 1.622, 0.046], [0.062, 1.583, 0.012], 0.018, 0.016), 0.03); // the jaw
  d = union(d, oval(x, y, z, 0.073, 1.58, 0, 0.018, 0.015, 0.02), 0.02); // the chin
  d = union(d, oval(x, y, Z, 0.055, 1.648, 0.037, 0.026, 0.02, 0.02), 0.025); // the cheeks
  d = union(d, limb(x, y, Z, [0.083, 1.694, 0.012], [0.066, 1.693, 0.046], 0.009, 0.008), 0.02); // the brow
  d = cut(d, oval(x, y, Z, 0.0955, 1.677, 0.031, 0.0165, 0.0105, 0.0165), 0.012);
  d = union(d, limb(x, y, z, [0.086, 1.686, 0], [0.108, 1.646, 0], 0.007, 0.0092), 0.012); // the nose
  d = union(d, oval(x, y, Z, 0.093, 1.639, 0.0085, 0.009, 0.007, 0.007), 0.007);
  d = union(d, oval(x, y, z, 0.085, 1.617, 0, 0.01, 0.0055, 0.022), 0.006); // the lips
  d = union(d, oval(x, y, z, 0.083, 1.607, 0, 0.0095, 0.006, 0.018), 0.005);
  d = union(d, oval(x, y, Z, 0.0735, 1.6755, 0.031, 0.0125, 0.0105, 0.0145), 0.006); // the lids
  // The ears.
  const ear = both(oval(x, y, Z, -0.008, 1.665, 0.078, 0.019, 0.032, 0.009), -oval(x, y, Z, -0.003, 1.668, 0.089, 0.01, 0.02, 0.008), 0.004);
  d = union(d, ear, 0.008);
  // The neck, with its muscle down to the collar bone.
  d = union(d, limb(x, y, z, [-0.02, 1.44, 0], [-0.006, 1.6, 0], 0.058, 0.053), 0.025);
  d = union(d, limb(x, y, Z, [-0.01, 1.62, 0.05], [0.025, 1.47, 0.016], 0.011, 0.013), 0.02);
  return Math.max(d, 1.44 - y);
}
// Locks that fall from the crown to the front and the sides.
function locks(x, y, z) {
  const a = Math.atan2(z, x + 0.035), r = len(x + 0.035, z), v = a * 9 + 1.5 * Math.sin(r * 42 + a * 2) + y * 20;
  return 0.0062 * Math.sin(v) + 0.0034 * Math.sin(v * 2.3 + 1.4 + y * 31) + 0.002 * Math.sin(v * 4.1 + 2);
}
function hair(x, y, z) {
  const Z = Math.abs(z);
  let d = oval(x, y, z, -0.013, 1.712, 0, 0.107, 0.0935, 0.0835);
  // Short at the neck and the sides, full on top, swept to one side at the front.
  d = union(d, oval(x, y, z, 0.022, 1.765, -0.008, 0.078, 0.042, 0.066), 0.035);
  d = union(d, limb(x, y, z, [0.055, 1.772, -0.035], [0.088, 1.757, 0.03], 0.021, 0.016), 0.02);
  d = union(d, oval(x, y, z, -0.066, 1.64, 0, 0.032, 0.05, 0.056), 0.03);
  d += locks(x, y, z) * smooth(1.6, 1.7, y);
  d += 0.002 * Math.sin(Z * 260 + y * 60) * smooth(1.68, 1.62, y);
  // The hairline: over the forehead, round the ear, down to the nape.
  const line = x > 0.022 ? mix(1.695, 1.732, smooth(0.022, 0.05, x)) : x > -0.034 ? mix(1.693, 1.697, smooth(-0.034, 0.02, x)) : mix(1.592, 1.693, smooth(-0.052, -0.032, x));
  const temple = x > 0.0 && x < 0.022 && Z > 0.05 ? 0.018 : 0;
  return both(d, line - temple - y + 0.006 * Math.sin(z * 150 + x * 40), 0.008);
}
// A hand that hangs loosely: the palm looks to the thigh, the fingers bend a little.
function hand(x, y, z) {
  const d0 = elbow.map((v, i) => wrist[i] - v), l = len(...d0), a = d0.map((v) => v / l), f = [1, 0, 0].map((v, i) => v - a[i] * a[0]), fl = len(...f), fr = f.map((v) => v / fl);
  const o = [a[1] * fr[2] - a[2] * fr[1], a[2] * fr[0] - a[0] * fr[2], a[0] * fr[1] - a[1] * fr[0]], p = [x - wrist[0], y - wrist[1], z - wrist[2]];
  const dot = (v) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2], u = dot(a), v = dot(fr), side = o[2] > 0 ? 1 : -1, w = dot(o) * side; // down the hand, to the thumb, outwards
  let d = limb(u, v, w, [-0.07, 0, 0], [0.02, 0, 0], 0.029, 0.026, 1);
  d = union(d, len(Math.max(0, Math.abs(u - 0.05) - 0.034), Math.max(0, Math.abs(v) - 0.026), w * 1) - 0.0145, 0.02);
  for (let k = 0; k < 4; k++) {
    const q = 0.031 - 0.0205 * k, reach = [0.066, 0.076, 0.07, 0.054][k], bend = [0.016, 0.02, 0.024, 0.028][k];
    const A = [0.084, q, 0], B = [0.084 + reach * 0.5, q * 0.96, -bend * 0.45], C = [0.084 + reach * 0.93, q * 0.9, -bend * 1.5];
    d = union(d, Math.min(limb(u, v, w, A, B, 0.0105, 0.0095), limb(u, v, w, B, C, 0.0095, 0.008)), 0.005);
  }
  const A = [0.012, 0.026, -0.006], B = [0.048, 0.049, -0.016], C = [0.083, 0.05, -0.024];
  return union(d, union(limb(u, v, w, A, B, 0.016, 0.0115), limb(u, v, w, B, C, 0.0115, 0.009), 0.006), 0.012);
}

const solid = (x, y, z) => Math.min(sweater(x, y, z), trousers(x, y, z), head(x, y, z), hair(x, y, z), y < 0.16 ? shoe(x, y, Math.abs(z)) : 1); // for the soft shade

/* ---- bones ---- */
function bind(x, y, z, part) {
  const w = {}, S = z < 0 ? 'L' : 'R', Z = Math.abs(z), put = (n, v) => { if (v > 0) w[n] = (w[n] || 0) + v; };
  if (part === 'head' || part === 'hair') {
    const h = part === 'head' ? smooth(1.515, 1.6, y - 0.25 * (x + 0.01)) : 1, c = (1 - h) * smooth(1.52, 1.46, y);
    put('head', h); put('chest', c); put('neck', 1 - h - c);
    return w;
  }
  if (part === 'hand') { put('hand' + S, smooth(-0.035, 0.012, along(x, y, Z, elbow, wrist) - len(...elbow.map((v, i) => wrist[i] - v)))); put('forearm' + S, 1 - (w['hand' + S] || 0)); return w; }
  if (part === 'shoe' || part === 'sole') { const t = smooth(0.06, 0.115, x - ankle[0] - 0.25 * (y - 0.03)); put('toe' + S, t); put('foot' + S, 1 - t); return w; }
  const spine = (f) => {
    const c = smooth(1.1, 1.3, y), p = smooth(1.12, 0.96, y);
    put('chest', f * c); put('pelvis', f * (1 - c) * p); put('spine', f * (1 - c) * (1 - p));
  };
  if (part === 'sweater') {
    const s = along(x, y, Z, shoulder, elbow), L = len(...shoulder.map((v, i) => elbow[i] - v)), q = aside(x, y, Z, shoulder, elbow),
      low = smooth(-0.05, 0.05, along(x, y, Z, elbow, wrist)), near = Math.min(q, along(x, y, Z, elbow, wrist) > 0 ? aside(x, y, Z, elbow, wrist) : 1), a = smooth(-0.055, 0.09, s) * (1 - smooth(0.07, 0.11, near)),
      k = (1 - a) * smooth(0.09, 0.17, Z) * smooth(1.28, 1.42, y);
    put('upperarm' + S, a * (1 - low)); put('forearm' + S, a * low); put('clavicle' + S, k);
    const rest = 1 - a - k, leg = 0.3 * smooth(1.02, 0.9, y) * rest, r = smooth(-0.06, 0.06, z);
    put('thighR', leg * r); put('thighL', leg * (1 - r));
    spine(rest - leg);
    return w;
  }
  // The trousers.
  const t = smooth(0.965, 0.825, y + 0.25 * (x + 0.0) * 1), r = y > 0.84 ? smooth(-0.045, 0.045, z) : z > 0 ? 1 : 0, low = smooth(knee[1] + 0.06, knee[1] - 0.06, y);
  put('thighR', t * r * (1 - low)); put('thighL', t * (1 - r) * (1 - low)); put('shin' + S, t * low);
  spine(1 - t);
  return w;
}
/* ---- paint: the slot and how light ---- */
function paint(x, y, z, part) {
  const Z = Math.abs(z), grain = 1 + 0.05 * ripple(x * 2, y * 2, z * 2);
  if (part === 'sweater') {
    const cuff = along(x, y, Z, elbow, wrist) > 0.236 || y < 0.95 || y - 1.487 + 0.34 * (x + 0.02) > 0;
    return ['top', cuff ? 0.86 : grain];
  }
  if (part === 'trousers') return ['legs', (1 + 0.16 * Math.exp(-(((y - 0.68) / 0.16) ** 2) - ((x - 0.07) / 0.05) ** 2) + 0.1 * Math.exp(-(((y - knee[1]) / 0.06) ** 2) - ((x - 0.07) / 0.04) ** 2)) * grain * (y < 0.072 ? 0.85 : 1)];
  if (part === 'sole') return ['sole', y < 0.01 ? 0.55 : 1];
  if (part === 'shoe') {
    const t = x - ankle[0];
    if (Math.abs(Z - ankle[2] - 0.006) < 0.022 && t > 0.028 && t < 0.105 && y > 0.06) return ['lace', 1];
    return [t < -0.02 && y > 0.05 ? 'sole' : 'shoe', 1];
  }
  if (part === 'hair') return ['hair', 1 + 42 * locks(x, y, z) * 0.8 + 0.1 * smooth(1.72, 1.8, y)];
  if (part === 'head') {
    const red = 0.05 * Math.exp(-((Z - 0.04) ** 2 + (y - 1.645) ** 2) / 0.0004);
    return ['skin', 1 - red];
  }
  return ['skin', 1];
}

/* ---- surface nets ---- */
function nets(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), at = (i, j, k) => (i * n[1] + j) * n[2] + k, v = new Float32Array(n[0] * n[1] * n[2]);
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) v[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const id = new Int32Array(v.length).fill(-1), pos = [], tris = [];
  const corner = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, c >> 2]);
  for (let i = 0; i < n[0] - 1; i++) for (let j = 0; j < n[1] - 1; j++) for (let k = 0; k < n[2] - 1; k++) {
    const s = corner.map(([a, b, c]) => v[at(i + a, j + b, k + c)]), inside = s.filter((q) => q < 0).length;
    if (!inside || inside === 8) continue;
    const p = [0, 0, 0]; let m = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      const b = a | bit;
      if (b === a || s[a] < 0 === s[b] < 0) continue;
      const t = s[a] / (s[a] - s[b]);
      for (let q = 0; q < 3; q++) p[q] += corner[a][q] + (corner[b][q] - corner[a][q]) * t;
      m++;
    }
    id[at(i, j, k)] = pos.length;
    pos.push([lo[0] + (i + p[0] / m) * h, lo[1] + (j + p[1] / m) * h, lo[2] + (k + p[2] / m) * h]);
  }
  for (let i = 1; i < n[0] - 1; i++) for (let j = 1; j < n[1] - 1; j++) for (let k = 1; k < n[2] - 1; k++) {
    const a = v[at(i, j, k)] < 0;
    for (const [b, q] of [[v[at(i + 1, j, k)] < 0, [at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k)]], [v[at(i, j + 1, k)] < 0, [at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1)]], [v[at(i, j, k + 1)] < 0, [at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k)]]]) {
      if (a === b) continue;
      const [A, B, C, D] = q.map((c) => id[c]), t = [A, B, C, A, C, D];
      tris.push(...(a ? t : t.reverse()));
    }
  }
  return { pos, tris };
}
const gradient = (f, [x, y, z], e) => { const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = len(...g) || 1; return g.map((v) => v / l); };
function shade(p, n) {
  let dark = 0;
  for (const [s, k] of [[0.02, 1.1], [0.05, 0.8], [0.1, 0.5], [0.18, 0.25]]) dark += k * clamp((s - solid(p[0] + n[0] * s, p[1] + n[1] * s, p[2] + n[2] * s)) / s);
  return clamp(1 - 0.26 * dark, 0.5, 1);
}

function make(scale) {
  const mirrored = (f) => (x, y, z) => f(x, y, Math.abs(z));
  const parts = [
    ['sweater', sweater, [-0.2, 0.88, -0.55], [0.2, 1.56, 0.55], 0.0135],
    ['trousers', trousers, [-0.2, 0.03, -0.24], [0.17, 1.04, 0.24], 0.0135],
    ['shoe', mirrored(shoe), [-0.12, -0.01, -0.2], [0.24, 0.15, 0.2], 0.0085],
    ['sole', mirrored(shoeSole), [-0.12, -0.015, -0.2], [0.24, 0.06, 0.2], 0.0085],
    ['head', head, [-0.13, 1.42, -0.11], [0.13, 1.81, 0.11], 0.0062],
    ['hair', hair, [-0.15, 1.56, -0.12], [0.13, 1.84, 0.12], 0.0068],
    ['hand', mirrored(hand), [-0.11, 0.78, -0.66], [0.14, 1.08, 0.66], 0.0062],
  ];
  const out = { pos: [], nor: [], bone: [], weight: [], slot: [], tone: [], tris: [] };
  for (const [name, f, lo, hi, h] of parts) {
    const m = nets(f, lo, hi, h * scale), base = out.pos.length / 3;
    for (const p of m.pos) {
      const n = gradient(f, p, name === 'hair' ? 0.003 : 0.004), [slot, tone] = paint(...p, name);
      const w = Object.entries(bind(...p, name)).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((s, e) => s + e[1], 0);
      const q = w.map((e) => Math.round((e[1] / sum) * 255)); q[0] += 255 - q.reduce((s, v) => s + v, 0);
      out.pos.push(...p); out.nor.push(...n); out.slot.push(SLOTS.indexOf(slot)); out.tone.push(tone * shade(p, n));
      for (let k = 0; k < 4; k++) { out.bone.push(w[k] ? BONES.findIndex((b) => b[0] === w[k][0]) : 0); out.weight.push(q[k] || 0); }
    }
    for (const t of m.tris) out.tris.push(t + base);
    console.log(name.padEnd(9), m.pos.length, 'vertices');
  }
  return out;
}
const sizes = [1.4, 2.6].map(make), chunks = [new Uint32Array(sizes.flatMap((m) => [m.pos.length / 3, m.tris.length]))];
for (const m of sizes) {
  if (m.pos.length / 3 > 65535) throw new Error('too many vertices');
  chunks.push(new Int16Array(m.pos.map((v) => Math.round(v * 16000))), new Uint16Array(m.tris), new Int8Array(m.nor.map((v) => Math.round(v * 127))), new Uint8Array(m.bone), new Uint8Array(m.weight), new Uint8Array(m.slot), new Uint8Array(m.tone.map((v) => clamp(Math.round(v * 160), 0, 255))));
}
// Each list starts at a multiple of four.
const bytes = Buffer.concat(chunks.flatMap((c) => [Buffer.from(c.buffer, c.byteOffset, c.byteLength), Buffer.alloc((4 - (c.byteLength % 4)) % 4)]));
writeFileSync(fileURLToPath(new URL('../../pb/stad/person.bin', import.meta.url)), bytes);
console.log(sizes.map((m) => `${m.pos.length / 3} vertices, ${m.tris.length / 3} triangles`).join(' / '), bytes.length, 'bytes');
