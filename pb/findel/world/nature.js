/* What lives around the buildings: single trees, parked cars, cars that drive on the real roads, windsocks. All instanced. */
import { hash, mulberry32, patch } from './core.js';
import { PAT, Solid } from './solid.js';

const TREES = { low: 900, medium: 1700, high: 3400 }, PARKED = { low: 300, medium: 650, high: 1400 }, MOVING = { low: 24, medium: 80, high: 110 };
const CAR_COLOURS = [0xf2f3f1, 0xd9dcdd, 0x9ea5a9, 0x5b6268, 0x26292c, 0x26292c, 0x7f1d1d, 0x23466f, 0x35556b, 0xb9b3a5, 0xc7362c, 0x3d5a45];
const nearAirport = (x, z) => Math.hypot(Math.max(0, Math.abs(x - 200) - 900), Math.max(0, Math.abs(z + 500) - 350));

/** a crown of five sides with round normals, trunk of three; 26 triangles */
function treeShape(THREE) {
  const pos = [], nor = [], kind = [], index = [], rows = [[0.28, 0.5], [0.42, 0.98], [0.72, 0.82], [1, 0]], SEG = 5;
  rows.forEach(([y, r], j) => { for (let i = 0; i < SEG; i++) { const a = (i + j * 0.5) / SEG * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = new THREE.Vector3(c * r, (y - 0.55) * 1.7, s * r).normalize(); pos.push(c * r, y, s * r); nor.push(n.x, n.y, n.z); kind.push(1); } });
  for (let j = 0; j < 3; j++) for (let i = 0; i < SEG; i++) { const a = j * SEG + i, b = j * SEG + (i + 1) % SEG, c = a + SEG, d = b + SEG; index.push(a, c, b); if (j < 2) index.push(b, c, d); }
  const t = pos.length / 3; for (const [y, r] of [[-0.1, 0.09], [0.36, 0.06]]) for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); nor.push(Math.cos(a), 0, Math.sin(a)); kind.push(0); }
  for (let i = 0; i < 3; i++) { const a = t + i, b = t + (i + 1) % 3; index.push(a, a + 3, b, b, a + 3, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aCrown', new THREE.Float32BufferAttribute(kind, 1)); g.setIndex(index); return g;
}

export function buildTrees(THREE, { data, groundY, noise, crown, quality, size }) {
  const snow = { value: 0 }, shape = treeShape(THREE), cells = new Map(), list = [];
  for (let i = 0; i < data.trees.n; i++) { const g = (f) => data.trees.get(i, f); list.push([g(0) / 4, g(1) / 4, g(2) / 10, g(3) / 10, g(4)]); }
  list.sort((a, b) => nearAirport(a[0], a[1]) - nearAirport(b[0], b[1])); list.length = Math.min(list.length, TREES[quality] ?? TREES.medium);
  for (const t of list) { const k = `${Math.round(t[0] / size)},${Math.round(t[1] / size)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t); }
  const material = patch(new THREE.MeshLambertMaterial(), { uNoise: { value: noise }, uCrown: { value: crown }, uSnow: snow }, {
    vertexPars: 'attribute float aCrown; varying float vCrown; varying vec3 vL; varying vec3 vAt;', vertex: 'vCrown = aCrown; vL = position; vAt = (instanceMatrix * vec4(position, 1.0)).xyz;',
    fragmentPars: 'uniform sampler2D uNoise, uCrown; uniform float uSnow; varying float vCrown; varying vec3 vL; varying vec3 vAt; vec4 gLeaf;',
    colour: `vec2 q = vAt.xz * 0.045 + vAt.y * vec2(0.043, 0.057); gLeaf = texture2D(uCrown, q); vec4 fine = texture2D(uNoise, q * 5.0);
      vec3 leaf = diffuseColor.rgb * mix(0.55, 1.30, smoothstep(0.25, 1.0, vL.y)) * mix(0.70, 1.25, gLeaf.b) * (0.85 + 0.35 * fine.b); leaf = mix(leaf, vec3(0.80, 0.85, 0.92), uSnow * smoothstep(0.35, 0.75, vL.y + 0.5 * (gLeaf.b - 0.5) + 0.25 * (fine.b - 0.5)) * 0.92); diffuseColor.rgb = mix(vec3(0.085, 0.062, 0.043), leaf, step(0.5, vCrown));`,
    normal: 'normal = normalize(normal + (viewMatrix * vec4((gLeaf.r - 0.5) * 1.4, 0.0, (gLeaf.g - 0.5) * 1.4, 0.0)).xyz * step(0.5, vCrown));',
  }, 'findel-tree');
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), meshes = [];
  for (const cell of cells.values()) {
    const mesh = new THREE.InstancedMesh(shape, material, cell.length); mesh.name = 'trees'; mesh.castShadow = quality !== 'low';
    cell.forEach(([x, z, h, r, seed], i) => {
      const fir = seed & 256, k = hash(seed, x | 0); mesh.setMatrixAt(i, m.compose(p.set(x, groundY(x, z), z), q.setFromAxisAngle(up, k * 6.28), s.set(r * (fir ? 0.72 : 1), h * (fir ? 1.12 : 1), r * (fir ? 0.72 : 1))));
      c.setHSL(fir ? 0.36 : 0.255 + k * 0.045 - (k > 0.93 ? 0.13 : 0), fir ? 0.30 : 0.44, fir ? 0.15 : 0.19 + k * 0.07); mesh.setColorAt(i, c);
    });
    mesh.computeBoundingSphere(); meshes.push(mesh);
  }
  const full = meshes.map((o) => o.count), built = TREES[quality] ?? TREES.medium;
  /* a slower device drops the trees that are farthest away; a faster one keeps what was built */
  return { meshes, update(dt, env) { snow.value = env.snow; }, quality(q) { meshes.forEach((o, i) => { o.count = Math.ceil(full[i] * Math.min(1, (TREES[q] ?? built) / built)); o.castShadow = q !== 'low'; }); }, dispose() { shape.dispose(); material.dispose(); for (const o of meshes) o.dispose(); } };
}

export function buildCars(THREE, { slots, flat, groundY, quality, material }) {
  const shape = (lamps) => {
    const q = new Solid(THREE, slots); q.seed = 1; const W = 0.92, col = 0xffffff, glass = 0x1c252c;
    const side = (z, f) => { const o = (a) => (f ? a : a.reverse()); q.quad(...o([[-2.15, 0.3, z], [2.15, 0.3, z], [2.15, 0.85, z], [-2.15, 0.95, z]]), col); q.quad(...o([[-1.7, 0.92, z * 0.97], [1.1, 0.88, z * 0.97], [0.35, 1.45, z * 0.82], [-1.3, 1.45, z * 0.82]]), glass); };
    side(W, true); side(-W, false); q.quad([2.15, 0.3, W], [2.15, 0.3, -W], [2.15, 0.85, -W], [2.15, 0.85, W], lamps ? 0xfff2cf : 0xc9cdcf, lamps ? PAT.lamp : 0); q.quad([-2.15, 0.3, -W], [-2.15, 0.3, W], [-2.15, 0.95, W], [-2.15, 0.95, -W], lamps ? 0xc01410 : 0x7a1512, lamps ? PAT.lamp : 0);
    q.quad([1.1, 0.88, W], [2.15, 0.85, W], [2.15, 0.85, -W], [1.1, 0.88, -W], col); q.quad([-2.15, 0.95, W], [-1.7, 0.92, W], [-1.7, 0.92, -W], [-2.15, 0.95, -W], col);
    q.quad([1.1, 0.88, W * 0.97], [1.1, 0.88, -W * 0.97], [0.35, 1.45, -W * 0.82], [0.35, 1.45, W * 0.82], glass); q.quad([-1.7, 0.92, -W * 0.97], [-1.7, 0.92, W * 0.97], [-1.3, 1.45, W * 0.82], [-1.3, 1.45, -W * 0.82], glass); q.quad([-1.3, 1.45, W * 0.82], [0.35, 1.45, W * 0.82], [0.35, 1.45, -W * 0.82], [-1.3, 1.45, -W * 0.82], col);
    return q.build(material).geometry;
  };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
  const place = (mesh, i, x, y, z, h, pitch = 0) => mesh.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromEuler(e.set(0, -h, pitch)), one)), paint = (mesh, i, seed) => mesh.setColorAt(i, c.setHex(CAR_COLOURS[Math.floor(seed * CAR_COLOURS.length) % CAR_COLOURS.length]));
  const far = (c) => Math.hypot(c[0] - 750, c[1] + 800) * (0.75 + 0.5 * c[3]), still = [...flat.cars].sort((a, b) => far(a) - far(b)).slice(0, PARKED[quality] ?? PARKED.medium);
  const parked = new THREE.InstancedMesh(shape(false), material, still.length); parked.name = 'cars'; parked.frustumCulled = false; still.forEach(([x, z, h, seed], i) => { place(parked, i, x, groundY(x, z) + 0.32, z, h); paint(parked, i, seed); });

  /* moving: each car keeps to the right on one road and turns up again at its start */
  const roads = flat.paths.filter((r) => r.kind <= 6).map((r) => { const at = [0]; for (let i = 1; i < r.pts.length; i++) at.push(at[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1])); return { ...r, at, long: at[at.length - 1], y: r.pts.map(([x, z], i) => (r.ys ? r.ys[i] : groundY(x, z) + 0.36)) }; }).filter((r) => r.long > 120 && nearAirport(...r.pts[0]) < 2200);
  const weight = roads.map((r) => r.long * (r.kind < 2 ? 5 : 1)), total = weight.reduce((a, b) => a + b, 0), rnd = mulberry32(5), n = total ? MOVING[quality] ?? MOVING.medium : 0, cars = [];
  for (let i = 0; i < n; i++) { let k = rnd() * total, r = 0; while (r < roads.length - 1 && (k -= weight[r]) > 0) r++; const road = roads[r]; cars.push({ road, s: rnd() * road.long, v: road.kind < 2 ? 27 + rnd() * 9 : 12 + rnd() * 5, back: road.kind >= 2 && rnd() > 0.5, seg: 1 }); }
  const moving = new THREE.InstancedMesh(shape(true), material, Math.max(1, n)); moving.count = n; moving.name = 'cars moving'; moving.frustumCulled = false; moving.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cars.forEach((_, i) => paint(moving, i, hash(i, 77)));
  return {
    meshes: [parked, moving],
    quality(q) { parked.count = Math.min(still.length, PARKED[q] ?? PARKED.medium); },
    update(dt) {
      for (let i = 0; i < n; i++) {
        const o = cars[i], r = o.road; o.s += o.v * dt; if (o.s >= r.long) { o.s %= r.long; o.seg = 1; } const s = o.back ? r.long - o.s : o.s;
        if (o.back) { if (o.seg === 1 && s > r.at[1]) o.seg = r.at.length - 1; while (o.seg > 1 && r.at[o.seg - 1] > s) o.seg--; } else while (o.seg < r.at.length - 1 && r.at[o.seg] < s) o.seg++;
        const a = r.pts[o.seg - 1], b = r.pts[o.seg], l = r.at[o.seg] - r.at[o.seg - 1] || 1, f = (s - r.at[o.seg - 1]) / l, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, d = o.back ? -1 : 1, off = r.kind < 2 ? (i % 2 ? 1.9 : -1.9) : r.w / 4 * d;
        place(moving, i, a[0] + (b[0] - a[0]) * f - uz * off, r.y[o.seg - 1] + (r.y[o.seg] - r.y[o.seg - 1]) * f, a[1] + (b[1] - a[1]) * f + ux * off, Math.atan2(uz * d, ux * d), Math.atan2((r.y[o.seg] - r.y[o.seg - 1]) * d, l));
      }
      moving.instanceMatrix.needsUpdate = true;
    },
    dispose() { for (const o of [parked, moving]) { o.geometry.dispose(); o.dispose(); } },
  };
}

const SOCKS = [[-1723, 111], [-189, 117], [-722, -231], [1673, 110]];
export function buildSocks(THREE, { slots, chunk, material }) {
  for (const [x, z] of SOCKS) { const s = chunk(x, z); s.seed = 1; for (let k = 0; k < 4; k++) s.tube(x, z, 0.32 - k * 0.04, 0.28 - k * 0.04, k * 2.1, (k + 1) * 2.1, k % 2 ? 0xf2f2ee : 0xc8392f, { seg: 5 }); s.tube(x, z, 5, 5, 0, 0.12, 0xf2f2ee, { seg: 14, cap: 0x839454 }); }
  const q = new Solid(THREE, slots); q.seed = 1; const N = 5, L = 4.6;
  for (let k = 0; k < N; k++) { const r = (i) => 0.75 - 0.42 * i / N; for (let i = 0; i < 7; i++) { const P = (j, a) => { const w = -a / 7 * Math.PI * 2; return [j / N * L, Math.sin(w) * r(j), Math.cos(w) * r(j)]; }; q.quad(P(k, i), P(k + 1, i), P(k + 1, i + 1), P(k, i + 1), k % 2 ? 0xf4f4ef : 0xd2402f); } }
  const mesh = new THREE.InstancedMesh(q.build(material).geometry, material, SOCKS.length); mesh.name = 'socks'; mesh.frustumCulled = false; mesh.castShadow = true;
  const m = new THREE.Matrix4(), o = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1); let t = 0;
  return {
    meshes: [mesh],
    update(dt, env) { t = (t + dt) % 1000; SOCKS.forEach(([x, z], i) => { const lift = Math.min(1, env.windKt / 16), flap = Math.sin(t * 2.3 + i * 2) * 0.06 + Math.sin(t * 5.1 + i) * 0.03; m.compose(p.set(x, 8.2, z), o.setFromEuler(e.set(0, -(env.windDir + flap), -1.35 * (1 - lift) - 0.08 + flap)), one); mesh.setMatrixAt(i, m); }); mesh.instanceMatrix.needsUpdate = true; },
    dispose() { mesh.geometry.dispose(); mesh.dispose(); },
  };
}
