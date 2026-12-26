/* The ground: real heights (LiDAR) as an adaptive mesh, near (+-4 km, 16 m) and far (+-15 km, 120 m). Forest is part of the same skin: it stands up by its
 * real tree height and wears painted crowns. The airfield itself is flat (y = 0) and is painted by flat.js. */
import { clamp, patch } from './core.js';
import { POOL_GLSL } from './pools.js';

const NEAR_HALF = 4096, FAR_HALF = 15360;

/* right-triangulated irregular network over a (2^k + 1) grid: no cracks, small triangles only where the land needs them */
function rtin(h, n, allowed) {
  const err = new Float32Array(n * n), size = n - 1, at = (x, y) => y * n + x;
  const levels = Math.log2(size) * 2, tris = size * size * 2 - 2, first = tris - size * size;
  const corner = (i, out) => {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) bx = by = cx = size; else ax = ay = cy = size;
    while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; }
    out[0] = ax; out[1] = ay; out[2] = bx; out[3] = by;
  };
  const c = [0, 0, 0, 0];
  for (let i = tris - 1; i >= 0; i--) {
    corner(i, c); const [ax, ay, bx, by] = c, mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx, m = at(mx, my);
    let e = Math.max(err[m], Math.abs((h[at(ax, ay)] + h[at(bx, by)]) / 2 - h[m]) * allowed(mx, my));
    if (i < first) e = Math.max(e, err[at((ax + cx) >> 1, (ay + cy) >> 1)], err[at((bx + cx) >> 1, (by + cy) >> 1)]);
    err[m] = e;
  }
  if (!Number.isFinite(levels)) throw new Error('terrain: grid size');
  const index = [], used = new Int32Array(n * n).fill(-1), verts = [], put = (x, y) => { const k = at(x, y); if (used[k] < 0) { used[k] = verts.length; verts.push(k); } return used[k]; };
  const flat = new Float32Array(h);
  /* nodes that did not make it into the mesh get the height of the mesh, so everything put on the ground really stands on it */
  const settle = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) <= 1) return;
    flat[at(mx, my)] = (flat[at(ax, ay)] + flat[at(bx, by)]) / 2; settle(cx, cy, ax, ay, mx, my); settle(bx, by, cx, cy, mx, my);
  };
  const walk = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[at(mx, my)] > 1) { walk(cx, cy, ax, ay, mx, my); walk(bx, by, cx, cy, mx, my); } else { index.push(put(ax, ay), put(bx, by), put(cx, cy)); settle(ax, ay, bx, by, cx, cy); }
  };
  walk(0, 0, size, size, size, 0); walk(size, size, 0, 0, 0, size);
  return { index, verts, flat };
}

function normals(THREE, h, n, step, tone) {
  const d = new Uint8Array(n * n * 4);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
    const x0 = Math.max(0, i - 1), x1 = Math.min(n - 1, i + 1), y0 = Math.max(0, j - 1), y1 = Math.min(n - 1, j + 1);
    const gx = (h[j * n + x1] - h[j * n + x0]) / ((x1 - x0) * step), gz = (h[y1 * n + i] - h[y0 * n + i]) / ((y1 - y0) * step), l = 1 / Math.hypot(gx, 1, gz);
    d[o] = (0.5 - gx * l * 0.5) * 255; d[o + 1] = l * 255; d[o + 2] = (0.5 - gz * l * 0.5) * 255; d[o + 3] = clamp(tone[j * n + i] / 6) * 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

const PARS = /* glsl */`uniform sampler2D uLand, uShape, uNoise, uCrown; uniform vec4 uMap; varying vec3 vW; vec4 gShape; vec4 gCrown; vec3 gDetailN;`;
const COLOUR = /* glsl */`{
  vec2 p = vW.xz; float dist = distance(cameraPosition, vW);
  // Multi-angle rotated noise avoids any visible grid repetition across wide fields
  vec2 r1 = mat2(0.80, 0.60, -0.60, 0.80) * p;
  vec2 r2 = mat2(0.92, -0.39, 0.39, 0.92) * p;
  vec4 n1 = texture2D(uNoise, p * 0.0017 + vec2(0.11, 0.37));
  vec4 n2 = mix(texture2D(uNoise, r1 * 0.0145), texture2D(uNoise, r2 * 0.0049 + 0.23), 0.35 + 0.65 * smoothstep(240.0, 1200.0, dist));
  vec4 n3 = texture2D(uNoise, r2 * 0.037 + 0.61);
  vec2 warp = (n2.gb - 0.5) * 6.5 + (n1.gb - 0.5) * 4.5;
  vec2 uv = (p + warp * uMap.w) * uMap.x + 0.5;
  vec3 c = texture2D(uLand, uv).rgb;

  // Detect real field boundaries / hedgerows from neighbouring land map samples so fields have 3D edges from 200-600 m
  float stepUv = (uMap.w > 2.0 ? 28.0 : 12.0) * uMap.x;
  vec3 cX = texture2D(uLand, uv + vec2(stepUv, 0.0)).rgb;
  vec3 cZ = texture2D(uLand, uv + vec2(0.0, stepUv)).rgb;
  float dxC = length(cX - c), dzC = length(cZ - c);
  float hedge = smoothstep(0.045, 0.16, dxC + dzC) * (1.0 - smoothstep(1400.0, 6500.0, dist));

  gShape = texture2D(uShape, (p * uMap.x + 0.5) * uMap.y + uMap.z);
  float near = 1.0 - smoothstep(320.0, 1600.0, dist);
  float midView = 1.0 - smoothstep(900.0, 4800.0, dist);
  float forest = smoothstep(0.10, 0.035, c.b) * smoothstep(0.30, 0.16, c.g);
  float canopyH = gShape.a;
  float up = smoothstep(0.10, 0.34, canopyH);
  c = mix(c, vec3(0.048, 0.118, 0.028) * (0.80 + 0.40 * n1.r), up * (1.0 - forest));
  forest = max(forest, up);

  // Multi-scale forest crowns + shaded tree-line skirt along forest edges so woods read as raised 3D masses
  gCrown = texture2D(uCrown, p * 0.0076 + n1.rg * 0.12);
  vec4 cr2 = texture2D(uCrown, r1 * 0.0137 + n1.gr * 0.10);
  vec4 big = texture2D(uCrown, r2 * 0.0031 + 0.37);
  vec4 fine = texture2D(uNoise, r1 * 0.17);
  gCrown = mix(gCrown, cr2, 0.40);
  float forestEdge = forest * smoothstep(0.55, 0.08, canopyH) + (1.0 - forest) * smoothstep(0.02, 0.15, canopyH) * 0.75;
  float edgeAO = 1.0 - 0.36 * clamp(forestEdge, 0.0, 1.0) * (0.55 + 0.45 * (1.0 - gCrown.b));
  vec3 crownTint = mix(vec3(0.84, 0.96, 0.88), vec3(1.22, 1.08, 0.78), gCrown.a * gCrown.a);
  vec3 wood = c * mix(0.62, 1.38, gCrown.b) * mix(0.82, 1.22, big.b) * edgeAO * (1.0 + (fine.b - 0.5) * 0.48 * near) * crownTint;

  // Open fields: gentle per-patch crop furrows, hedgerow border shading, and subtle rolling relief (never flat)
  float fAng = floor(n1.r * 4.0) * 0.7854 + 0.25;
  vec2 fDir = vec2(cos(fAng), sin(fAng));
  float fCoord = dot(p, fDir) * 0.42;
  float fw = fwidth(fCoord);
  float low = 1.0 - smoothstep(90.0, 260.0, dist);      // from the air the furrows would be stripes over the whole land
  float furrow = sin(fCoord + (n2.g - 0.5) * 1.6) * (1.0 - smoothstep(0.35, 1.4, fw)) * low;
  float isArable = smoothstep(0.06, 0.20, c.r + c.g - c.b * 1.4) * (1.0 - forest);
  vec3 open = c * (0.87 + 0.24 * n2.r + 0.10 * (n3.g - 0.5) * midView) * (1.0 + (fine.b - 0.5) * 0.28 * near);
  open *= 1.0 + furrow * 0.055 * isArable;
  open *= mix(vec3(1.0), vec3(1.07, 1.02, 0.86), smoothstep(0.45, 0.80, n1.g) * 0.75);
  // Darken hedgerows & field borders slightly (like tree-lined lanes and grass banks)
  vec3 hedgeCol = mix(open * 0.62, vec3(0.055, 0.115, 0.038), 0.45);
  open = mix(open, hedgeCol, hedge * (1.0 - forest) * 0.62);

  // Per-pixel micro-normal contribution for both fields (hedgerows + furrows + soil) and forest crowns
  vec2 hGrad = vec2(dxC - dzC * 0.3, dzC + dxC * 0.3);
  vec2 fieldBump = (fDir * cos(fCoord) * 0.14 * isArable * (1.0 - smoothstep(0.35, 1.4, fw)) * low + (n2.rg - 0.5) * 0.26 + hGrad * 1.8 * hedge) * midView;
  vec2 woodBump = (gCrown.rg - 0.5) * 1.55 + (big.rg - 0.5) * 0.65;
  gDetailN = vec3(mix(fieldBump.x, woodBump.x, forest), 0.0, mix(fieldBump.y, woodBump.y, forest));

  vec3 mixd = mix(open, wood, forest);
  diffuseColor.rgb = mix(vec3(dot(mixd, vec3(0.3, 0.6, 0.1))), mixd, 0.82) * vec3(1.0, 0.91, 0.98);
  gCrown.a = forest;
}`;
const NORMAL = /* glsl */`{
  vec3 w = normalize(vec3(gShape.r * 2.0 - 1.0, max(gShape.g, 0.05), gShape.b * 2.0 - 1.0));
  w = normalize(w + gDetailN);
  normal = normalize((viewMatrix * vec4(w, 0.0)).xyz);
}`;

export function createTerrain(THREE, { data, noise, crown, quality, pools }) {
  const { nearN: N, nearStep: S, farN: F, farStep: G } = data.grid, own = [], meshes = [];
  const loose = { low: 3.8, medium: 1.65, high: 0.85 }[quality] ?? 1.65;
  const airDist = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - 2100), Math.max(0, Math.abs(z + 150) - 550));
  const skin = new Float32Array(N * N); for (let i = 0; i < skin.length; i++) skin[i] = data.nearH[i] + data.nearC[i];
  const near = rtin(skin, N, (i, j) => 1 / (loose * (0.7 + airDist(i * S - NEAR_HALF, j * S - NEAR_HALF) * 0.0046)));
  const farSkin = new Float32Array(F * F); for (let i = 0; i < farSkin.length; i++) farSkin[i] = data.farH[i] + data.farC[i];
  const inNear = (x, z, m) => Math.abs(x) < NEAR_HALF - m && Math.abs(z) < NEAR_HALF - m;
  const far = rtin(farSkin, F, (i, j) => { const x = i * G - FAR_HALF, z = j * G - FAR_HALF; const rim = NEAR_HALF - Math.max(Math.abs(x), Math.abs(z)); return rim > 700 ? 0 : rim > -130 ? 1e6 : 1 / (loose * (3.4 + Math.hypot(x, z) * 0.0009)); });

  const build = (net, n, step, half, land, tone, warp) => {
    const pos = new Float32Array(net.verts.length * 3), nor = new Float32Array(net.verts.length * 3);
    net.verts.forEach((k, v) => {
      const x = (k % n) * step - half, z = Math.floor(k / n) * step - half; let y = net.flat[k];
      if (half === FAR_HALF) { const d = NEAR_HALF - Math.max(Math.abs(x), Math.abs(z)); if (d > 0) y -= 6 + d * 0.4; }      // dives under the near ground
      pos.set([x, y, z], v * 3); nor[v * 3 + 1] = 1;
    });
    let index = net.index;
    if (half === FAR_HALF) index = index.filter((_, i, a) => { const t = i - i % 3; return ![0, 1, 2].some((q) => inNear(pos[a[t + q] * 3], pos[a[t + q] * 3 + 2], 200)); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(index);
    const shape = normals(THREE, net.flat, n, step, tone); land.anisotropy = 8;
    const m = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), { ...pools.uniforms, uLand: { value: land }, uShape: { value: shape }, uNoise: { value: noise }, uCrown: { value: crown }, uMap: { value: new THREE.Vector4(1 / (half * 2), (n - 1) / n, 0.5 / n, warp) } },
      { vertexPars: 'varying vec3 vW;', vertex: 'vW = transformed;', fragmentPars: `${POOL_GLSL} ${PARS}`, colour: COLOUR, normal: NORMAL, emissive: 'totalEmissiveRadiance += diffuseColor.rgb * poolAt(vW.xz);' }, 'findel-terrain');
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = half === FAR_HALF ? 'far' : 'near'; own.push(g, m, shape); meshes.push(mesh); return mesh;
  };
  build(near, N, S, NEAR_HALF, data.land, data.nearC, 1); const farMesh = build(far, F, G, FAR_HALF, data.landFar, data.farC, 4); farMesh.renderOrder = 1; farMesh.receiveShadow = false;

  /* the bare ground (without the forest on it) for groundY: where there is no forest it is exactly the mesh */
  const bare = Float32Array.from(near.flat, (v, k) => (data.nearC[k] > 0 ? data.nearH[k] : v));
  const sample = (h, n, step, half, x, z) => {
    const u = clamp((x + half) / step, 0, n - 1.001), v = clamp((z + half) / step, 0, n - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
  };
  return {
    meshes, triangles: (near.index.length + far.index.length) / 3,
    groundY: (x, z) => (Math.abs(x) < NEAR_HALF && Math.abs(z) < NEAR_HALF ? sample(bare, N, S, NEAR_HALF, x, z) : sample(data.farH, F, G, FAR_HALF, x, z)),
    dispose: () => own.forEach((o) => o.dispose()),
  };
}
