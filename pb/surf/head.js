/* The surfer's head (own design): skull, face, ears and wet, swept-back hair in locks, built like the body from blended round shapes. The face
 * looks along +z, up is +y, the origin is the middle of the skull. Eyes, brows and lips are painted in the shader (surfer-paint.js). */
import { cone, ellipsoid, blend, smin, smax, meshOf, openness } from './body.js';
import { mulberry32 } from './noise.js';

const THREE = window.THREE;
const v = (x, y, z) => new THREE.Vector3(x, y, z);

function faceField() {
  const f = blend([
    [ellipsoid(0, 0.018, -0.012, 0.078, 0.095, 0.097), 0.01],                    // the skull
    [ellipsoid(0, -0.04, 0.018, 0.06, 0.068, 0.066), 0.04],                      // the jaw
    [cone(v(0, -0.095, 0.052), v(0.022, -0.084, 0.04), 0.02, 0.02), 0.03],       // the chin
    [cone(v(0.018, 0.026, 0.074), v(0.05, 0.02, 0.056), 0.014, 0.012), 0.02],    // the brow
    [ellipsoid(0.044, -0.024, 0.05, 0.024, 0.02, 0.022), 0.025],                 // the cheek
    [cone(v(0, 0.012, 0.08), v(0, -0.03, 0.1), 0.0075, 0.0105), 0.014],          // the nose
    [ellipsoid(0.0085, -0.034, 0.09, 0.0085, 0.007, 0.01), 0.01],
    [ellipsoid(0, -0.06, 0.079, 0.024, 0.0065, 0.011), 0.008], [ellipsoid(0, -0.071, 0.076, 0.019, 0.007, 0.011), 0.007],      // the lips
    [cone(v(0, -0.05, -0.02), v(0, -0.14, -0.012), 0.05, 0.05), 0.03],           // into the neck
  ]);
  const socket = ellipsoid(0.032, -0.001, 0.094, 0.018, 0.012, 0.016), ear = ellipsoid(0.079, -0.012, -0.006, 0.0085, 0.029, 0.018), hollow = ellipsoid(0.09, -0.01, 0.002, 0.007, 0.017, 0.009);
  return (x, y, z) => { const a = Math.abs(x); return smin(smax(f(a, y, z), -socket(a, y, z), 0.014), smax(ear(a, y, z), -hollow(a, y, z), 0.006), 0.008); };
}

/** hang = m the locks fall below the back of the head, out = how far the tips flick away from it */
const STYLES = { short: { hang: 0.085, out: 0.05 }, long: { hang: 0.26, out: 0.05 }, bun: { hang: -0.01, out: -0.02, bun: true } };
function hairField(style) {
  const S = STYLES[style] || STYLES.short, rnd = mulberry32(23), parts = [];
  const cap = ellipsoid(0, 0.02, -0.017, 0.088, 0.103, 0.104);
  // the cap ends at the hairline: a slanted cut from the forehead to behind the ears
  const scalp = (x, y, z) => smax(cap(x, y, z), 0.77 * z - 0.64 * y - 0.012 - 0.25 * Math.max(0, Math.abs(x) - 0.045), 0.012);
  // a point over the scalp: th round the head from the parting (- right, + left), ps from the forehead to the nape
  const at = (th, ps, k) => v(0.09 * k * Math.sin(th) * Math.sin(ps), 0.02 + 0.104 * k * Math.cos(th) * Math.sin(ps), -0.017 + 0.106 * k * Math.cos(ps));
  const N = S.bun ? 9 : 13, part = 0.35;
  for (let i = 0; i < N; i++) {
    // thick locks fall away from a side parting, some lie on top of the others
    const u = i / (N - 1) * 2 - 1, th = (u + (rnd() - 0.5) * 0.12) * 1.75, side = Math.abs(u), layer = i % 2, lift = S.bun ? 0.01 : 0.03 + 0.05 * layer + 0.05 * rnd();
    const r = 0.021 + rnd() * 0.007, from = part + (th - part) * 0.6;
    const a = at(from, 0.62 + side * 0.55, 0.98), b = at(from + (th - from) * 0.5, 1.15 + side * 0.25, 1 + lift * 1.3), c = at(th, 1.95 + rnd() * 0.2, 1 + lift), d = at(th * 0.88, 2.5, 1 + lift * 0.7);
    const len = S.hang * (0.55 + 0.75 * rnd()), tip = d.clone().add(v(d.x * S.out * 9 + (rnd() - 0.5) * 0.035, -len, -S.out * (0.2 + rnd() * 1.1)));
    const m = d.clone().lerp(tip, 0.5).add(v(0, S.bun ? 0 : -0.012, S.bun ? 0 : 0.014));
    parts.push([cone(a, b, 0.011, r), 0.007], [cone(b, c, r, r * 1.05), 0.007], [cone(c, d, r * 1.05, r), 0.007]);
    if (!S.bun) parts.push([cone(d, m, r, r * 0.75), 0.007], [cone(m, tip, r * 0.75, 0.005), 0.005]);
  }
  if (S.bun) parts.push([ellipsoid(0, 0.045, -0.142, 0.044, 0.042, 0.036), 0.02]);
  else {
    // a few strands over the forehead and the temples
    for (const [x, dx, l] of [[0.034, 0.016, 0.034], [-0.012, -0.03, 0.026], [-0.05, -0.022, 0.05]]) { const a = v(x, 0.098, 0.052), b = v(x + dx * 0.6, 0.082, 0.087 - Math.abs(x + dx) * 0.25), c = v(x + dx * 1.7, 0.084 - l, 0.093 - Math.abs(x + dx * 1.7) * 0.45); parts.push([cone(a, b, 0.014, 0.0095), 0.008], [cone(b, c, 0.0095, 0.003), 0.004]); }
  }
  const locks = blend(parts);
  const join = (locksF) => (x, y, z) => smin(scalp(x, y, z), locksF(x, y, z), 0.01), field = join(locks);
  field.near = (x, y, z, r) => join(locks.near(x, y, z, r));
  return field;
}

const cache = {};
/** position, normal, aPaint = (0 skin / 1 hair, how loose the hair is, 0, openness) */
export function headGeometry(style, coarse = 1) {
  const key = style + coarse;
  if (cache[key]) return cache[key];
  const pos = [], nrm = [], idx = [], paint = [], face = faceField(), hair = hairField(style);
  const add = (m, isHair) => {
    const base = pos.length / 3;
    for (let i = 0; i < m.pos.length; i += 3) {
      const p = m.pos.slice(i, i + 3), n = m.nrm.slice(i, i + 3);
      pos.push(...p); nrm.push(...n);
      paint.push(isHair ? 1 : 0, isHair ? Math.min(1, Math.max(0, (0.02 - p[1]) / 0.28)) * (p[2] < 0.02 ? 1 : 0) : 0, 0, isHair ? openness(m.fields[i / 3], p, n) : openness((x, y, z) => Math.min(m.fields[i / 3](x, y, z), hair(x, y, z)), p, n));
    }
    for (const k of m.idx) idx.push(base + k);
  };
  add(meshOf(face, [-0.11, -0.16, -0.13], [0.11, 0.13, 0.13], 0.0085 * coarse), false);
  add(meshOf(hair, [-0.17, -0.38, -0.22], [0.17, 0.16, 0.14], 0.0085 * coarse), true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 4));
  g.setIndex(idx);
  cache[key] = g;
  return g;
}
