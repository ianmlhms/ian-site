/* Things built on and beside the trails (all vertex-colour, merged into a handful of meshes, painted with the shared lighting):
 *   static for every trail   signposts (generic, no logos: a post, a rounded board in the grade colour and a symbol), wooden bridges (planks, beams, rails, buried abutments),
 *                            roots across the path, boardwalk planks, mud / rock-slab patches (ribbons on the surface with a polygon offset)
 *   for the active trail     the start gate, the finish arch with its chequered banner, the checkpoint flags (the next one is bright, passed ones are dim)
 *   free ride                the viewpoint markers (a small fox, "Roudi", on a flag pole; found ones disappear)
 * Heights come from the physics surface (so nothing floats or sinks), decks from decks.js. */
import { Builder, V3, M, tube } from './geo-builder.js';
import { createSolidMaterial } from './solid-material.js';
import { rootCentres } from './trail-features.js';
import { DECK, deckAt } from './decks.js';
import { turnAhead } from './junctions.js';
import { PAINT_LIGHT_GLSL } from './light-glsl.js';

const THREE = window.THREE;
const GRADE = { green: [0.25, 0.75, 0.35], blue: [0.24, 0.55, 1.0], red: [0.9, 0.28, 0.25], black: [0.12, 0.12, 0.14] };
const WOOD = [0.5, 0.36, 0.22], WOOD_DARK = [0.34, 0.24, 0.15], WOOD_LIGHT = [0.62, 0.47, 0.3], PAINT_WHITE = [0.94, 0.92, 0.84], STONE = [0.5, 0.48, 0.44];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const DIR_AHEAD = 16, FORK_AHEAD = 9;     // m: how far ahead a sign looks to say left or right (a fork: this far behind it)
const RIBBON_LIFT = 0.03, PATCH_ALONG = 2, PATCH_ACROSS = 6, PATCH_FRAY = 4, PLANKS = 4;      // pieces of a mud or slab patch per metre along and across the trail, planks per metre of a plank path: fine enough for the steps of a rock slab (coarser, the ground came through in straight-edged patches)
const TAPE_RED = [0.78, 0.1, 0.08], TAPE_WHITE = [0.92, 0.9, 0.84], TAPE_H = 0.72, TAPE_SEGMENTS = 8, TAPE_SAG = 0.07;

const START_CLEAR = 12;          // m
/** Nobody turns off behind the start line, and the camera of the start card stands there: no barrier in its picture. */
function behindStart(trail, x, z) {
  const [ax, az] = trail.centre[0], [bx, bz] = trail.centre[4], dx = x - ax, dz = z - az;
  return Math.hypot(dx, dz) < START_CLEAR && dx * (bx - ax) + dz * (bz - az) < 0;
}
/** The barrier across a wrong branch: two posts and a sagging red-white striped tape between them (never on the trail: `a`/`b` already stand a little way
 *  into the wrong branch, see junctions.js). */
function barrierTape(b, a, bb, groundY) {
  const ya = groundY(a.x, a.z), yb = groundY(bb.x, bb.z);
  beam(b, V3(a.x, ya - 0.15, a.z), V3(a.x, ya + 1.0, a.z), 0.07, 0.07, WOOD_DARK);
  beam(b, V3(bb.x, yb - 0.15, bb.z), V3(bb.x, yb + 1.0, bb.z), 0.07, 0.07, WOOD_DARK);
  const pts = [];
  for (let k = 0; k <= TAPE_SEGMENTS; k++) {
    const t = k / TAPE_SEGMENTS, sag = Math.sin(Math.PI * t) * TAPE_SAG;
    pts.push(V3(a.x + (bb.x - a.x) * t, (ya + TAPE_H) * (1 - t) + (yb + TAPE_H) * t - sag, a.z + (bb.z - a.z) * t));
  }
  for (let k = 0; k < TAPE_SEGMENTS; k++) beam(b, pts[k], pts[k + 1], 0.15, 0.025, k % 2 === 0 ? TAPE_RED : TAPE_WHITE, V3(0, 1, 0));
}

/** An oriented box from point a to point b (centre line of its top face), `w` wide, `h` thick below the line. Flat-shaded. */
function beam(b, a, c, w, h, color, up = V3(0, 1, 0)) {
  const along = V3(c.x - a.x, c.y - a.y, c.z - a.z), len = along.length();
  if (len < 1e-5) return;
  along.divideScalar(len);
  let side = up.clone().cross(along);
  if (side.lengthSq() < 1e-8) side = V3(1, 0, 0).cross(along);
  side.normalize();
  const u = along.clone().cross(side).normalize();
  const hw = w / 2;
  const corner = (p, sx, sy) => V3(p.x + side.x * hw * sx + u.x * (sy > 0 ? 0 : -h), p.y + side.y * hw * sx + u.y * (sy > 0 ? 0 : -h), p.z + side.z * hw * sx + u.z * (sy > 0 ? 0 : -h));
  const P = [corner(a, -1, 1), corner(a, 1, 1), corner(a, 1, -1), corner(a, -1, -1), corner(c, -1, 1), corner(c, 1, 1), corner(c, 1, -1), corner(c, -1, -1)];
  const faces = [[0, 1, 5, 4, u], [3, 7, 6, 2, u.clone().negate()], [1, 2, 6, 5, side], [0, 4, 7, 3, side.clone().negate()], [0, 3, 2, 1, along.clone().negate()], [4, 5, 6, 7, along]];
  for (const [i0, i1, i2, i3, n] of faces) {
    const shade = n === u ? 1.0 : 0.82;
    b.addArrays([P[i0].x, P[i0].y, P[i0].z, P[i1].x, P[i1].y, P[i1].z, P[i2].x, P[i2].y, P[i2].z, P[i3].x, P[i3].y, P[i3].z], [n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z], [0, 2, 1, 0, 3, 2], () => mul(color, shade));
  }
}
const box = (b, cx, cy, cz, sx, sy, sz, yaw, color) => b.add(new THREE.BoxGeometry(1, 1, 1), M(cx, cy, cz, sx, sy, sz, -yaw), () => color);

/* Bare sandstone and mud on the trail: ribbons with a ragged edge (the noise eats into them), painted like the ground around them. uv.x = across (0 .. 1), uv.y = 1 for mud. */
const PATCH_VERTEX = `
  varying vec3 vWorld; varying vec2 vUv; varying float vDist;
  void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vUv = uv; vec4 mv = viewMatrix * wp; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }
`;
const PATCH_FRAGMENT = `
  precision highp float; varying vec3 vWorld; varying vec2 vUv; varying float vDist;
  uniform sampler2D uRock, uDirt, uNoise;
  ${PAINT_LIGHT_GLSL}
  void main(){
    vec2 P = vWorld.xz;
    vec4 n1 = texture2D(uNoise, P * 0.09), n2 = texture2D(uNoise, P * 0.33 + 0.4);
    float inside = 1.0 - abs(vUv.x * 2.0 - 1.0) + (n1.b - 0.5) * 0.7 + (n2.g - 0.5) * 0.45;
    if (inside < 0.32) discard;
    float edge = smoothstep(0.32, 0.5, inside);
    vec3 rock = texture2D(uRock, vec2(P.x * 0.8 - P.y * 0.6, P.x * 0.6 + P.y * 0.8) * 0.36).rgb;
    float l = dot(rock, vec3(0.3, 0.59, 0.11));
    rock = mix(vec3(l), rock, 0.35) * vec3(0.96, 0.95, 0.92) * (0.72 + 0.5 * n1.g);
    rock *= 1.0 - 0.5 * (1.0 - smoothstep(0.012, 0.03, abs(n1.r - 0.5)));                    // cracks
    vec3 dirt = texture2D(uDirt, P * 0.5).rgb;
    vec3 mud = mix(vec3(dot(dirt, vec3(0.3, 0.59, 0.11))), dirt, 0.5) * vec3(0.52, 0.46, 0.42) * (0.75 + 0.5 * n2.g);
    vec3 albedo = mix(rock, mud, vUv.y) * (0.62 + 0.38 * edge) * (1.0 - 0.25 * uWet);
    vec3 N = normalize(vec3((n2.g - 0.5) * 0.5, 1.0, (n2.b - 0.5) * 0.5));
    vec3 col = paintLightW(albedo, N, mix(1.0, 0.8, uCloud * 0.6), 1.0, vWorld);
    vec3 V = normalize(cameraPosition - vWorld);
    float wet = vUv.y * smoothstep(0.5, 0.62, n1.g * 0.6 + n2.r * 0.4) * edge;              // standing water in the mud
    col = mix(col, uAirColor * 0.8, wet * (0.2 + 0.6 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0)));
    gl_FragColor = vec4(applyFogW(pow(col, vec3(0.97)), vDist, vWorld.y), 1.0);
  }
`;

/** A patch on the trail: `rows` of points from its left to its right edge (V3, all rows equally long). */
function sheet(b, rows, mud) {
  const pos = [], nor = [], idx = [], uvs = [], n = rows[0].length;
  rows.forEach((row, i) => row.forEach((p, k) => { uvs.push(Math.min(k, n - 1 - k) / (n - 1) * Math.min(1, i / PATCH_FRAY, (rows.length - 1 - i) / PATCH_FRAY), mud);      // 0 = the edge, 0.5 = the middle: it frays out at its ends as at its sides
    pos.push(p.x, p.y, p.z); nor.push(0, 1, 0); }));
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k, c = a + n; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  b.addArrays(pos, nor, idx, () => STONE, uvs);
}

/** A merged static mesh that only draws the pieces near the camera. The world-wide props (signposts, junction tape, bridges, roots) are one mesh each so the draw-call count
 *  stays flat, but a single mesh cannot be frustum-culled in parts: all of it was drawn every frame. Each piece records its centre and its slice of the index buffer
 *  (`add`); `refresh(x, z)` rewrites the index buffer to the slices within `radius` metres whenever the camera has moved REFRESH_STEP, still one draw call. */
const REFRESH_STEP = 14;
function rangedParts(builder, radius) {
  const parts = [];
  let mesh = null, full = null, lastX = 1e12, lastZ = 1e12;
  return {
    /** Build the pieces with `fn(builder)` and remember them as one culling unit centred on (x, z). */
    builder,
    /** Record that everything added to the builder since index offset `a` is one piece centred on (x, z). */
    mark(x, z, a) { const n = builder.idx.length - a; if (n > 0) parts.push({ x, z, a, n }); },
    add(x, z, fn) { const a = builder.idx.length; fn(builder); const n = builder.idx.length - a; if (n > 0) parts.push({ x, z, a, n }); },
    finish(material, name, scene, meshes) {
      const geometry = builder.build();
      full = Uint32Array.from(builder.idx);
      geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(full.length), 1));
      geometry.index.setUsage(THREE.DynamicDrawUsage);
      geometry.setDrawRange(0, 0);
      mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.name = name; scene.add(mesh); meshes.push(mesh);
      return mesh;
    },
    refresh(x, z, force = false) {
      if (!mesh || (!force && Math.hypot(x - lastX, z - lastZ) < REFRESH_STEP)) return;
      lastX = x; lastZ = z;
      const out = mesh.geometry.index.array, r2 = radius * radius;
      let w = 0;
      for (const p of parts) {
        const dx = p.x - x, dz = p.z - z;
        if (dx * dx + dz * dz > r2) continue;
        out.set(full.subarray(p.a, p.a + p.n), w); w += p.n;
      }
      mesh.geometry.setDrawRange(0, w);
      mesh.geometry.index.needsUpdate = true;
    },
  };
}

export function createProps({ scene, env, textures, surface, trails, decks, junctions = [] }) {
  const mat = createSolidMaterial(env);
  const decalMat = new THREE.ShaderMaterial({ uniforms: { ...env.uniforms, uRock: { value: textures.sandstone }, uDirt: { value: textures.dirt } }, vertexShader: PATCH_VERTEX, fragmentShader: PATCH_FRAGMENT, side: THREE.DoubleSide });
  decalMat.polygonOffset = true; decalMat.polygonOffsetFactor = -3; decalMat.polygonOffsetUnits = -3;
  const meshes = [];
  const addMesh = (builder, material = mat, name = '') => { const m = new THREE.Mesh(builder.build(), material); m.frustumCulled = false; m.name = name; scene.add(m); meshes.push(m); return m; };
  const groundY = (x, z) => surface.height(x, z);
  const deckScratch = { deck: null, along: 0, top: 0, slope: 0 };
  /** Ground for the gate and arch: the terrain, or the top of a stone bridge deck (a finish ON the Schiessentuempel footbridge stands on the deck, narrower than the deck). */
  const gateY = (x, z) => { const g = surface.height(x, z); const hit = deckAt(decks, x, z, 1e9, deckScratch); return hit && hit.deck.kind === 'stone' && hit.top > g ? hit.top : g; };

  // ------------------------------------------------------------ signposts
  /** A flat painted shape on a sign: polygon points (u to the rider's right, v up) `out` metres in front of the post, seen by the rider who comes along `yaw`. */
  function plate(b, p, cy, pts, out, color) {
    const bx = Math.cos(p.yaw), bz = Math.sin(p.yaw), pos = [], nor = [], idx = [];
    for (const [u, v] of pts) { pos.push(p.x - bx * out - bz * u, cy + v, p.z - bz * out + bx * u); nor.push(-bx, 0, -bz); }
    for (const tri of THREE.ShapeUtils.triangulateShape(pts.map(([u, v]) => new THREE.Vector2(u, v)), [])) idx.push(...tri);
    b.addArrays(pos, nor, idx, () => color);
  }
  const disc = (cu, cv, r, n = 10) => Array.from({ length: n }, (_, k) => [cu + Math.cos(k / n * 6.2832) * r, cv + Math.sin(k / n * 6.2832) * r]);
  const rounded = (w, h, r) => [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sy, q]) => [0, 1, 2].map((k) => { const a = (q + k / 2) * Math.PI / 2; return [sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r]; }));
  const ARROW = [[-0.045, -0.13], [0.045, -0.13], [0.045, 0.01], [0.115, 0.01], [0, 0.145], [-0.115, 0.01], [-0.045, 0.01]];
  const turned = (pts, a) => pts.map(([u, v]) => [u * Math.cos(a) + v * Math.sin(a), v * Math.cos(a) - u * Math.sin(a)]);
  const PLATE_OUT = 0.085;
  /** A round wooden post with a painted plate: `dir` the arrow the way the trail goes (p.turn, radians to the right) over the bike mark (a triangle and two wheels), checkpoints
   *  their number of dots, start and finish a broad board. No logos. */
  function sign(b, p, grade) {
    const y0 = groundY(p.x, p.z) - 0.25, gc = GRADE[grade] || GRADE.green, bx = Math.cos(p.yaw), bz = Math.sin(p.yaw);
    const board = (cy, w, h, color) => { box(b, p.x - bx * 0.066, cy, p.z - bz * 0.066, 0.024, h * 0.94, w * 0.94, p.yaw, mul(WOOD, 0.8)); plate(b, p, cy, rounded(w, h, 0.045), PLATE_OUT, color); };
    b.add(new THREE.CylinderGeometry(0.052, 0.062, 1.95, 7), M(p.x, y0 + 0.9, p.z), (v) => mul(WOOD_DARK, 0.9 + 0.25 * Math.max(0, v.y - y0 - 1.2)));
    b.add(new THREE.ConeGeometry(0.075, 0.07, 7), M(p.x, y0 + 1.9, p.z), () => WOOD_LIGHT);
    if (p.k === 'dir') {
      const steps = Math.round(Math.max(-1.6, Math.min(1.6, p.turn || 0)) / (Math.PI / 4));                // straight on, half or full left / right
      board(y0 + 1.62, 0.36, 0.36, gc); plate(b, p, y0 + 1.62, turned(ARROW, steps * Math.PI / 4), PLATE_OUT + 0.006, PAINT_WHITE);
      board(y0 + 1.31, 0.36, 0.2, PAINT_WHITE);
      plate(b, p, y0 + 1.29, disc(-0.075, -0.02, 0.044), PLATE_OUT + 0.006, gc); plate(b, p, y0 + 1.29, disc(0.075, -0.02, 0.044), PLATE_OUT + 0.006, gc);
      plate(b, p, y0 + 1.29, [[-0.055, 0.035], [0.055, 0.035], [0, 0.095]], PLATE_OUT + 0.006, gc);
    } else if (p.k === 'start' || p.k === 'finish') {
      board(y0 + 1.5, 0.78, 0.5, PAINT_WHITE);
      if (p.k === 'start') { plate(b, p, y0 + 1.5, [[-0.35, -0.2], [0.35, -0.2], [0.35, 0.2], [-0.35, 0.2]], PLATE_OUT + 0.006, gc); plate(b, p, y0 + 1.5, ARROW.map(([u, v]) => [u * 1.25, v * 1.25]), PLATE_OUT + 0.012, PAINT_WHITE); }
      else for (let i = 0; i < 6; i++) for (let k = i % 2; k < 4; k += 2) { const u = -0.33 + i * 0.11, v = -0.2 + k * 0.1; plate(b, p, y0 + 1.5, [[u, v], [u + 0.11, v], [u + 0.11, v + 0.1], [u, v + 0.1]], PLATE_OUT + 0.006, [0.1, 0.1, 0.1]); }
    } else {                                                             // checkpoint: a round plate with n dots
      plate(b, p, y0 + 1.55, disc(0, 0, 0.23, 16), PLATE_OUT, gc); plate(b, p, y0 + 1.55, disc(0, 0, 0.185, 16), PLATE_OUT + 0.006, PAINT_WHITE);
      const n = Math.min(5, p.n); for (let k = 0; k < n; k++) plate(b, p, y0 + 1.55, disc((k - (n - 1) / 2) * 0.07, 0, 0.028, 8), PLATE_OUT + 0.012, gc);
    }
  }
  const SIGN_RADIUS = 260, TAPE_RADIUS = 200, BRIDGE_RADIUS = 280, ROOT_RADIUS = 200, PATCH_RADIUS = 130;
  let postParts = null, barrierParts = null, bridgeParts = null, rootParts = null, patchParts = null, junctionBranches = 0;
  /** The world-wide pieces (signposts, junction tape, bridges, roots, boardwalks, patches of every trail) cost a second on a school iPad: the game builds them behind the start card (buildWorld), not before it. */
  function buildPosts() {
  if (postParts) return;
  postParts = rangedParts(new Builder(), SIGN_RADIUS);
  for (const t of trails) for (const p of t.posts) { const q = p.k === 'dir' ? { ...p, turn: turnAhead(t, p, DIR_AHEAD) } : p; postParts.add(p.x, p.z, (b) => sign(b, q, t.grade)); }

  // ------------------------------------------------------------ junctions: an arrow sign before every fork, red-white barrier tape across every wrong branch
  const trailOf = new Map(trails.map((t) => [t.id, t]));
  barrierParts = rangedParts(new Builder(), TAPE_RADIUS);
  for (const j of junctions) {
    const trail = trailOf.get(j.trailId), grade = (trail && trail.grade) || 'green';
    const { yaw } = j.approach;
    const rx = -Math.sin(yaw), rz = Math.cos(yaw);                         // the arrow board stands to the right of the trail, like every other signpost
    const sp = { k: 'dir', x: j.approach.x + rx * 2.1, z: j.approach.z + rz * 2.1, yaw, n: 0, turn: trail ? turnAhead(trail, j.approach, Math.hypot(j.x - j.approach.x, j.z - j.approach.z) + FORK_AHEAD) : 0 };
    postParts.add(sp.x, sp.z, (b) => sign(b, sp, grade));
    for (const br of j.branches) {
      const mx = (br.postA.x + br.postB.x) / 2, mz = (br.postA.z + br.postB.z) / 2;
      if (trail && behindStart(trail, mx, mz)) continue;
      barrierParts.add(mx, mz, (b) => barrierTape(b, br.postA, br.postB, groundY)); junctionBranches++;
    }
  }
  postParts.finish(mat, 'signposts', scene, meshes);
  barrierParts.finish(mat, 'junction barriers', scene, meshes);

  }
  function buildBridges() {
  if (bridgeParts) return;
  // ------------------------------------------------------------ bridges
  bridgeParts = rangedParts(new Builder(), BRIDGE_RADIUS);
  const bridges = bridgeParts.builder;
  for (const d of decks) {
    if (d.kind === 'stone') continue;                                    // the arch footbridge is drawn by bridge-model.js
    const a0 = bridges.idx.length;
    const ax = d.ux, az = d.uz, rx = -az, rz = ax;                       // along and right (x east, z south)
    const hw = d.w / 2;
    const at = (u, side, lift = 0) => { const t = u / d.len; return V3(d.x0 + ax * u + rx * side, d.topA + (d.topB - d.topA) * t + lift, d.z0 + az * u + rz * side); };
    const planks = Math.round(d.len / 0.22);
    for (let k = 0; k < planks; k++) {
      const u0 = (k / planks) * d.len + 0.01, u1 = ((k + 1) / planks) * d.len - 0.01;
      beam(bridges, at(u0, 0), at(u1, 0), d.w, 0.06, mul(WOOD, 0.88 + 0.16 * ((k * 7) % 5) / 5), V3(0, 1, 0));
    }
    for (const s of [-hw + 0.12, 0, hw - 0.12]) beam(bridges, at(0, s, -0.06), at(d.len, s, -0.06), 0.16, 0.22, WOOD_DARK);   // the beams under the planks
    for (const s of [-1, 1]) {                                          // rails and posts
      const side = s * (hw - 0.05);
      beam(bridges, at(0, side, 0.95), at(d.len, side, 0.95), 0.07, 0.07, WOOD_LIGHT);
      beam(bridges, at(0, side, 0.5), at(d.len, side, 0.5), 0.05, 0.05, WOOD);
      const nPost = Math.max(2, Math.round(d.len / 1.6) + 1);
      for (let k = 0; k < nPost; k++) { const u = (k / (nPost - 1)) * d.len; beam(bridges, at(u, side, 1.0), at(u, side, -0.2), 0.1, 0.1, WOOD_DARK); }
    }
    for (const u of [0.15, d.len - 0.15]) {                              // the abutments are buried: no gap, nothing floats
      const c = at(u, 0);
      const y = groundY(c.x, c.z);
      box(bridges, c.x, (c.y - 0.1 + y - DECK.sink) / 2, c.z, 0.55, c.y - 0.1 - (y - DECK.sink), d.w + 0.5, Math.atan2(az, ax), STONE);
    }
    bridgeParts.mark(d.x0 + ax * d.len / 2, d.z0 + az * d.len / 2, a0);
  }
  bridgeParts.finish(mat, 'bridges', scene, meshes);

  }
  function buildRoots() {
  if (rootParts) return;
  // ------------------------------------------------------------ roots, boardwalks, mud, slabs
  rootParts = rangedParts(new Builder(), ROOT_RADIUS);
  const roots = rootParts.builder, walks = new Builder();
  patchParts = rangedParts(new Builder(), PATCH_RADIUS);
  const decals = patchParts.builder;
  for (const t of trails) {
    for (const f of t.features) {
      const i0 = f.i0, i1 = f.i1;
      const frame = (i) => { const a = t.centre[Math.max(0, i - 1)], c = t.centre[Math.min(t.count - 1, i + 1)]; const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: t.centre[i][0], z: t.centre[i][1], tx: dx / l, tz: dz / l, rx: -dz / l, rz: dx / l }; };
      if (f.k === 'roots') {
        for (const r of rootCentres(f)) {
          const i = Math.min(t.count - 1, Math.max(0, Math.round(i0 + r.u)));
          const fr = frame(i);
          const turn = (r.turn - 0.5) * 0.9;
          const pts = [], radii = [];
          const half = 1.45;
          for (let k = 0; k <= 7; k++) {
            const s = -half + (2 * half * k) / 7;
            const x = fr.x + fr.rx * s + fr.tx * s * turn, z = fr.z + fr.rz * s + fr.tz * s * turn;
            const arch = Math.sin(Math.PI * k / 7) ** 0.6;
            pts.push(V3(x, groundY(x, z) + 0.012 + 0.07 * r.size * arch, z)); radii.push(0.035 * r.size * (0.5 + arch));
          }
          const tb = tube(pts, radii, 5, true);
          const a0 = roots.idx.length;
          roots.addArrays(tb.pos, tb.nor, tb.idx, (v, n) => mul([0.36, 0.26, 0.17], 0.85 + 0.3 * (n.y * 0.5 + 0.5)));
          rootParts.mark(fr.x, fr.z, a0);
        }
      } else if (f.k === 'boardwalk') {
        for (let i = i0; i < i1 - 1; i += 1) {
          const a = frame(i), c = frame(i + 1), p = V3(a.x, groundY(a.x, a.z) + 0.06, a.z), q = V3(c.x, groundY(c.x, c.z) + 0.06, c.z);
          for (let k = 0; k < PLANKS; k++) beam(walks, p.clone().lerp(q, (k + 0.04) / PLANKS), p.clone().lerp(q, (k + 0.96) / PLANKS), 2.0, 0.07, mul(WOOD, 0.8 + 0.3 * (((i * PLANKS + k) * 13) % 7) / 7));
        }
        for (const s of [-1, 1]) for (let i = i0; i < i1 - 2; i += 4) { const a = frame(i), c = frame(Math.min(i1, i + 4)); const sa = s * 1.05; beam(walks, V3(a.x + a.rx * sa, groundY(a.x + a.rx * sa, a.z + a.rz * sa) + 0.02, a.z + a.rz * sa), V3(c.x + c.rx * sa, groundY(c.x + c.rx * sa, c.z + c.rz * sa) + 0.02, c.z + c.rz * sa), 0.1, 0.1, WOOD_DARK); }
      } else if (f.k === 'mud' || f.k === 'slab') {
        const rows = [], cut = decals.idx.length;
        const width = f.k === 'mud' ? 1.35 : 1.5;                             // (the ragged edge eats about a third)
        const edge = (i) => { const fr = frame(i), wob = 0.85 + 0.3 * Math.sin(i * 0.9 + f.x); return [fr.x - fr.rx * width * wob, fr.z - fr.rz * width * wob, fr.x + fr.rx * width * (2 - wob), fr.z + fr.rz * width * (2 - wob)]; };
        for (let i = i0; i < i1; i++) {
          const a = edge(i), c = edge(i + 1);
          for (let m = 0; m < PATCH_ALONG + (i === i1 - 1 ? 1 : 0); m++) {
            const [lx, lz, rx, rz] = a.map((v, k) => v + (c[k] - v) * m / PATCH_ALONG);
            rows.push(Array.from({ length: PATCH_ACROSS + 1 }, (_, k) => { const x = lx + (rx - lx) * k / PATCH_ACROSS, z = lz + (rz - lz) * k / PATCH_ACROSS; return V3(x, groundY(x, z) + RIBBON_LIFT, z); }));
          }
        }
        if (rows.length > 1) sheet(decals, rows, f.k === 'mud' ? 1 : 0);
        const mid = frame(Math.round((i0 + i1) / 2)); patchParts.mark(mid.x, mid.z, cut);
      }
    }
  }
  rootParts.finish(mat, 'roots', scene, meshes); addMesh(walks, mat, 'boardwalks'); patchParts.finish(decalMat, 'trail patches', scene, meshes);
  }

  // ------------------------------------------------------------ the active trail: gate, arch, flags
  let gateMesh = null, flagMesh = null;
  const dispose = (m) => { if (!m) return; scene.remove(m); m.geometry.dispose(); const i = meshes.indexOf(m); if (i >= 0) meshes.splice(i, 1); };
  function frameAt(t, i) { const a = t.centre[Math.max(0, i - 1)], c = t.centre[Math.min(t.count - 1, i + 1)]; const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: t.centre[i][0], z: t.centre[i][1], yaw: Math.atan2(dz, dx), rx: -dz / l, rz: dx / l, tx: dx / l, tz: dz / l }; }
  function gate(b, t, i, finish) {
    const f = frameAt(t, i);
    const onDeck = deckAt(decks, f.x, f.z, 1e9, deckScratch);
    const onStone = onDeck && onDeck.deck.kind === 'stone';
    const half = onStone ? Math.max(0.6, onDeck.deck.w / 2 - 0.3) : finish ? 2.6 : 2.1, h = finish ? 3.7 : 3.3;
    const gc = GRADE[t.grade];
    for (const s of [-1, 1]) {
      const x = f.x + f.rx * half * s, z = f.z + f.rz * half * s, y = gateY(x, z);
      beam(b, V3(x, y - 0.4, z), V3(x, y + h, z), 0.28, 0.28, WOOD_DARK);
      box(b, x, y + h + 0.05, z, 0.5, 0.1, 0.5, f.yaw, WOOD_LIGHT);
    }
    const ya = gateY(f.x + f.rx * half, f.z + f.rz * half) + h - 0.15, yb = gateY(f.x - f.rx * half, f.z - f.rz * half) + h - 0.15;
    const left = V3(f.x - f.rx * half, yb, f.z - f.rz * half), right = V3(f.x + f.rx * half, ya, f.z + f.rz * half);
    beam(b, left, right, 0.16, 0.16, WOOD);
    const cols = finish ? 14 : 8;                                         // the banner: chequered for the finish, stripes in the grade colour for the start
    for (let k = 0; k < cols; k++) {
      const p0 = left.clone().lerp(right, k / cols), p1 = left.clone().lerp(right, (k + 1) / cols);
      for (let row = 0; row < (finish ? 2 : 1); row++) {
        const dark = finish ? (k + row) % 2 === 0 : k % 2 === 0;
        const c = finish ? (dark ? [0.08, 0.08, 0.08] : [0.96, 0.96, 0.94]) : (dark ? gc : mul(gc, 0.6));
        const off = -(row * 0.34) - 0.08;
        const back = f.yaw;
        beam(b, V3(p0.x, p0.y + off, p0.z), V3(p1.x, p1.y + off, p1.z), 0.03, 0.34, c, V3(Math.cos(back), 0, Math.sin(back)));
      }
    }
  }
  function setActiveTrail(t) {
    dispose(gateMesh); gateMesh = null;
    if (!t) return;
    const b = new Builder();
    gate(b, t, t.gate.index, false);
    gate(b, t, t.arch.index, true);
    gateMesh = addMesh(b, mat, 'gate and arch');
  }
  function setFlags(t, nextIndex) {
    dispose(flagMesh); flagMesh = null;
    if (!t || !t.cps.length) return;
    const b = new Builder();
    t.cps.forEach((cp, k) => {
      const f = frameAt(t, cp.index);
      const x = f.x - f.rx * 2.2, z = f.z - f.rz * 2.2, y = groundY(x, z);
      const state = k < nextIndex ? 0 : k === nextIndex ? 2 : 1;
      const col = state === 0 ? [0.5, 0.5, 0.5] : state === 2 ? [1.0, 0.82, 0.2] : [0.3, 0.8, 0.45];
      const h = state === 2 ? 3.2 : 2.4;
      beam(b, V3(x, y - 0.3, z), V3(x, y + h, z), 0.07, 0.07, WOOD_LIGHT);
      beam(b, V3(x, y + h - 0.12, z), V3(x + f.tx * 0.9 + f.rx * 0.3, y + h - 0.32, z + f.tz * 0.9 + f.rz * 0.3), 0.03, 0.6, col, V3(f.rx, 0, f.rz));
    });
    flagMesh = addMesh(b, mat, 'checkpoint flags');
  }

  // ------------------------------------------------------------ viewpoint markers (Roudi the fox on a flag pole)
  let vpMesh = null;
  function setViewpoints(list, found) {
    dispose(vpMesh); vpMesh = null;
    const b = new Builder();
    const fox = [0.95, 0.5, 0.15], white = [0.98, 0.96, 0.92];
    list.forEach((v, i) => {
      if (found && found.has(i)) return;
      const y = groundY(v.x, v.z);
      beam(b, V3(v.x, y - 0.2, v.z), V3(v.x, y + 2.6, v.z), 0.06, 0.06, WOOD_LIGHT);
      beam(b, V3(v.x, y + 2.55, v.z), V3(v.x + 0.9, y + 2.4, v.z + 0.2), 0.03, 0.5, [1.0, 0.62, 0.15], V3(0, 0, 1));
      b.add(new THREE.SphereGeometry(0.2, 8, 6), M(v.x + 0.5, y + 0.22, v.z, 1.2, 1, 0.9), () => fox);
      b.add(new THREE.SphereGeometry(0.13, 8, 6), M(v.x + 0.68, y + 0.45, v.z), () => fox);
      b.add(new THREE.ConeGeometry(0.05, 0.12, 4), M(v.x + 0.68, y + 0.6, v.z + 0.06), () => fox);
      b.add(new THREE.ConeGeometry(0.05, 0.12, 4), M(v.x + 0.68, y + 0.6, v.z - 0.06), () => fox);
      b.add(new THREE.SphereGeometry(0.09, 6, 5), M(v.x + 0.27, y + 0.2, v.z, 1.6, 0.8, 0.8), () => white);
      b.add(new THREE.TorusGeometry(0.9, 0.04, 6, 20), M(v.x, y + 1.6, v.z, 1, 1, 1, 0, Math.PI / 2, 0), () => [1.0, 0.9, 0.35]);
    });
    if (b.vertexCount === 0) return;
    vpMesh = addMesh(b, mat, 'viewpoints');
  }

  /** Called every frame with the camera position: the world-wide props draw only what is near it. */
  const worldSteps = [buildPosts, buildBridges, buildRoots];            // three pieces, so the game can spread them over the start card
  function buildWorld() { for (const step of worldSteps) step(); }
  function update(x, z) { if (postParts) { postParts.refresh(x, z); barrierParts.refresh(x, z); } if (bridgeParts) bridgeParts.refresh(x, z); if (rootParts) { rootParts.refresh(x, z); patchParts.refresh(x, z); } }
  return { setActiveTrail, setFlags, setViewpoints, update, buildWorld, worldSteps, meshes, material: mat, get junctionBranches() { return junctionBranches; }, dispose() { for (const m of [...meshes]) dispose(m); mat.dispose(); decalMat.dispose(); } };
}
