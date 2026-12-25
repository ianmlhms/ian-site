/* Living details in the world, all cheap and instanced:
 *  - soaring birds in distant flocks over surrounding woods (strictly far from the runway)
 *  - an articulated 7-car tram riding the real rails and stopping at the airport tram stop
 *  - people watching planes and strolling on the viewing terrace (only when item:terrace is owned)
 * Zero per-frame allocations in update(). */
import { hash, mulberry32, patch } from './core.js';
import { PAT, Solid } from './solid.js';

const BIRDS = { low: 10, medium: 18, high: 26 };
const TERRACE_PEOPLE = { low: 10, medium: 20, high: 28 };
const TRAM_COLOURS = [0x8f7bb5, 0x7fa0c4, 0x86b9b2, 0xc9b36a, 0xd19a6a, 0xc77a86, 0x9a86b8];
const JACKETS = [0xd6455a, 0x2f6fa3, 0xe8a828, 0x3b7d52, 0x6c5694, 0xd46a3a, 0x3b444c, 0xc9c6bc, 0x2c8a8a, 0x9b3b4e];

/* Distant bird flocks: each flock stays strictly over surrounding woods (|z| >= 700 m, never near runway/approach). */
const FLOCKS = [
  { cx: -960, cy: 96, cz: -1160, r: 145, speed: 12.5, dir: 1 },
  { cx: 880, cy: 110, cz: 940, r: 165, speed: 13.5, dir: -1 },
  { cx: 1740, cy: 118, cz: -1120, r: 150, speed: 13.0, dir: 1 },
];

/** Soaring birds in distant flocks: 1 instanced draw call, 4 triangles per bird, vertex-shader wing flap. */
export function buildBirds(THREE, { quality }) {
  const maxN = BIRDS[quality] ?? BIRDS.medium;
  // Simple crisp V-wing silhouette pointing along +x, wings along +-z
  const pos = new Float32Array([
    0.72, 0.03, 0.0,   -0.25, 0.06, 0.0,   -0.12, 0.08, -1.05,
    0.72, 0.03, 0.0,   -0.12, 0.08, 1.05,  -0.25, 0.06, 0.0,
    -0.25, 0.06, 0.0,  -0.78, 0.02, 0.0,   -0.12, 0.08, -1.05,
    -0.25, 0.06, 0.0,  -0.12, 0.08, 1.05,  -0.78, 0.02, 0.0,
  ]);
  const nor = new Float32Array(pos.length);
  const wing = new Float32Array(pos.length / 3);
  for (let i = 0; i < wing.length; i++) { nor[i * 3 + 1] = 1; wing[i] = Math.abs(pos[i * 3 + 2]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));

  const uTime = { value: 0 };
  const phaseArr = new Float32Array(maxN);
  const rnd = mulberry32(419);
  const birds = [];
  for (let i = 0; i < maxN; i++) {
    const f = FLOCKS[i % FLOCKS.length];
    phaseArr[i] = rnd() * 6.283;
    birds.push({
      flock: f,
      angle: rnd() * Math.PI * 2,
      angVel: (f.speed / f.r) * (0.86 + rnd() * 0.28) * f.dir,
      rad: f.r * (0.72 + rnd() * 0.56),
      yOff: (rnd() - 0.5) * 26,
      bobPhase: rnd() * 6.283,
      scale: 1.55 + rnd() * 0.75,
    });
  }
  g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phaseArr, 1));

  const material = patch(new THREE.MeshLambertMaterial({ color: 0x2c333b, side: THREE.DoubleSide }), { uTime }, {
    vertexPars: 'attribute float aWing; attribute float aPhase; uniform float uTime;',
    vertex: 'float cyc = sin(uTime * 0.55 + aPhase); float flapOn = smoothstep(-0.15, 0.35, cyc); float flap = sin(uTime * 7.8 + aPhase * 3.1) * 0.42 * flapOn + 0.10 * (1.0 - flapOn); transformed.y += aWing * flap;',
  }, 'findel-birds');
  material.defines = { ATM_ACTOR: 1 };

  const mesh = new THREE.InstancedMesh(g, material, maxN);
  mesh.name = 'birds'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), p = new THREE.Vector3(), s = new THREE.Vector3();
  let t = 0;
  return {
    meshes: [mesh],
    quality(qName) { mesh.count = Math.min(maxN, BIRDS[qName] ?? maxN); },
    update(dt) {
      t = (t + dt) % 10000;
      uTime.value = t;
      const n = mesh.count;
      for (let i = 0; i < n; i++) {
        const b = birds[i], f = b.flock;
        b.angle = (b.angle + b.angVel * dt) % (Math.PI * 2);
        const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
        const x = f.cx + ca * b.rad;
        const z = f.cz + sa * b.rad;
        const y = f.cy + b.yOff + Math.sin(t * 0.65 + b.bobPhase) * 4.5;
        const heading = b.angle + (f.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        const bank = f.dir > 0 ? -0.24 : 0.24;
        m.compose(p.set(x, y, z), q.setFromEuler(e.set(bank, -heading, 0)), s.set(b.scale, b.scale, b.scale));
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { g.dispose(); material.dispose(); mesh.dispose(); },
  };
}

/* Chain the real tram rail segments in data.tram starting at the airport stop (855..958, -650.4) going northeast. */
function buildTramRoute(data, groundY) {
  const segs = (data.tram || []).map((t, idx) => {
    const pts = [];
    for (let i = 0; i < t.length; i += 2) pts.push([t[i] * 0.2, t[i + 1] * 0.2]);
    return { idx, pts };
  });
  const near = segs.filter((s) => s.pts.length >= 2 && s.pts.some(([x, z]) => x > 840 && x < 1300 && z > -1350 && z < -645));
  // Try every segment near the west end of the airport platform and keep the longest continuous rail chain
  const starts = near.filter((s) => s.pts.some(([x, z]) => x > 850 && x < 925 && Math.abs(z + 650.5) < 3.5));
  let bestPts = null, bestLen = 0;
  for (const st of starts) {
    const used = new Set([st.idx]);
    const pts = st.pts.map((p) => [p[0], p[1]]);
    if (pts[pts.length - 1][0] < pts[0][0]) pts.reverse();
    let dx = pts[pts.length - 1][0] - pts[0][0], dz = pts[pts.length - 1][1] - pts[0][1];
    let dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    for (let step = 0; step < 36; step++) {
      const cur = pts[pts.length - 1];
      let best = null, bestScore = 1e9;
      for (const s of near) {
        if (used.has(s.idx)) continue;
        for (const rev of [false, true]) {
          const cand = rev ? [...s.pts].reverse() : s.pts;
          const d = Math.hypot(cand[0][0] - cur[0], cand[0][1] - cur[1]);
          if (d > 6) continue;
          const vx = cand[1][0] - cand[0][0], vz = cand[1][1] - cand[0][1], vl = Math.hypot(vx, vz) || 1;
          const dot = (vx / vl) * dx + (vz / vl) * dz;
          if (dot < 0.2) continue;
          const score = d - dot * 2;
          if (score < bestScore) { bestScore = score; best = { idx: s.idx, cand }; }
        }
      }
      if (!best) break;
      used.add(best.idx);
      for (let i = 1; i < best.cand.length; i++) pts.push([best.cand[i][0], best.cand[i][1]]);
      const a = pts[pts.length - 2], b = pts[pts.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      dx = (b[0] - a[0]) / l; dz = (b[1] - a[1]) / l;
    }
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (len > bestLen) { bestLen = len; bestPts = pts; }
  }
  const pts = bestPts && bestLen > 200 ? bestPts : [[865, -650.4], [960, -650.4], [1060, -704], [1130, -851], [1182, -1047], [1260, -1120]];
  const at = [0], ys = [groundY(pts[0][0], pts[0][1]) + 0.34];
  for (let i = 1; i < pts.length; i++) {
    at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    ys.push(groundY(pts[i][0], pts[i][1]) + 0.34);
  }
  // Keep airport stop platform level aligned with extras.js tramStop()
  const stopY = Math.max(groundY(880, -655), groundY(930, -655)) + 0.35;
  for (let i = 0; i < pts.length; i++) if (at[i] < 85) ys[i] = stopY;
  return { pts, at, ys, long: at[at.length - 1] };
}

/** Articulated 7-car airport tram that approaches along the real rails, stops at the airport platform, waits, and departs. */
export function buildTram(THREE, { data, slots, groundY, material }) {
  const route = buildTramRoute(data, groundY);
  const CARS = 7, STEP = 6.65;
  const q = new Solid(THREE, slots); q.seed = 2;
  // Unit car centred at (0, 0, 0) pointing along +x: colourful lower body (tinted by instanceColor), untinted (seed 254) glass and roof
  q.box(0, 0, 6.3, 2.65, 0.15, 1.22, 0xffffff, 0, { roof: null });
  q.seed = 254;
  q.box(0, 0, 6.3, 2.62, 1.22, 2.68, 0x8ea2a8, PAT.glass, { roof: null });
  q.box(0, 0, 6.32, 2.66, 2.68, 3.25, 0xe4e6e4, 0, { roof: 0xb6bab8 });
  // Dark windscreen / coupler ends so coupled car gaps never glow like headlights at night
  q.quad([3.16, 0.45, 1.05], [3.16, 0.45, -1.05], [3.16, 2.55, -1.05], [3.16, 2.55, 1.05], 0x262e34);
  q.quad([-3.16, 0.45, -1.05], [-3.16, 0.45, 1.05], [-3.16, 2.55, 1.05], [-3.16, 2.55, -1.05], 0x262e34);
  const geo = q.build(material).geometry;

  const mesh = new THREE.InstancedMesh(geo, material, CARS);
  mesh.name = 'tram'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const c = new THREE.Color();
  for (let k = 0; k < CARS; k++) mesh.setColorAt(k, c.setHex(TRAM_COLOURS[k]));

  // Align front car so the 7-car train (40 m long) stops dead-centre beside the airport tram stop (x 872..938)
  let stopS = 24;
  for (let i = 1; i < route.pts.length; i++) {
    const a = route.pts[i - 1], b = route.pts[i];
    if (a[0] <= 884 && b[0] >= 884 && Math.abs(a[1] + 650.5) < 4) {
      stopS = route.at[i - 1] + (route.at[i] - route.at[i - 1]) * ((884 - a[0]) / Math.max(0.1, b[0] - a[0]));
      break;
    }
  }
  const farS = Math.max(stopS + 160, route.long - 65), span = farS - stopS;
  const CYCLE = 104; // s: 0..38 arrive, 38..56 dwell at airport stop, 56..94 depart, 94..104 wait off-screen
  const smooth = (u) => u * u * (3 - 2 * u);
  let clock = 24; // start arriving shortly after launch so the player sees it pull into the stop

  const m = new THREE.Matrix4(), quat = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const out = { x: 0, y: 0, z: 0, h: 0, pitch: 0 };
  function sample(s) {
    const clamped = Math.max(0, Math.min(route.long - 0.01, s));
    let seg = 1;
    while (seg < route.at.length - 1 && route.at[seg] < clamped) seg++;
    const a = route.pts[seg - 1], b = route.pts[seg], l = route.at[seg] - route.at[seg - 1] || 1;
    const f = (clamped - route.at[seg - 1]) / l;
    out.x = a[0] + (b[0] - a[0]) * f;
    out.z = a[1] + (b[1] - a[1]) * f;
    out.y = route.ys[seg - 1] + (route.ys[seg] - route.ys[seg - 1]) * f;
    out.h = Math.atan2(b[1] - a[1], b[0] - a[0]);
    out.pitch = Math.atan2(route.ys[seg] - route.ys[seg - 1], l);
  }

  /* for world/life: when it stands at the platform, people get in and out */
  const info = { cycle: 0, stopped: false, since: 0, left: 0 };

  return {
    meshes: [mesh], info,
    update(dt) {
      if (clock + dt >= CYCLE) info.cycle++;
      clock = (clock + dt) % CYCLE;
      info.stopped = clock >= 38 && clock < 56; info.since = clock - 38; info.left = 56 - clock;
      let lead;
      if (clock < 38) lead = farS - span * smooth(clock / 38);
      else if (clock < 56) lead = stopS;
      else if (clock < 94) lead = stopS + span * smooth((clock - 56) / 38);
      else lead = farS;
      for (let k = 0; k < CARS; k++) {
        sample(lead + k * STEP);
        m.compose(p.set(out.x, out.y, out.z), quat.setFromEuler(e.set(0, -out.h, out.pitch)), one);
        mesh.setMatrixAt(k, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { geo.dispose(); mesh.dispose(); },
  };
}

/** People watching the planes and strolling on the viewing terrace (extras.js item:terrace, x 684..728, z -541.5..-530.5, y = 11.15). */
export function buildTerracePeople(THREE, { slots, quality, material }) {
  const maxN = TERRACE_PEOPLE[quality] ?? TERRACE_PEOPLE.medium;
  // Compact painted person (~18 tris): untinted trousers & head (seed 254), coloured jacket torso (tinted by instanceColor)
  const q = new Solid(THREE, slots);
  q.seed = 254; q.box(0, 0, 0.28, 0.36, 0.0, 0.82, 0x3b4450, 0, { roof: null });
  q.seed = 4;   q.box(0, 0, 0.34, 0.44, 0.82, 1.44, 0xffffff, 0, { roof: 0xffffff });
  q.seed = 254; q.box(0, 0, 0.24, 0.24, 1.44, 1.72, 0xe8c4a6, 0, { roof: 0x5c4636 });
  const geo = q.build(material).geometry;

  const mesh = new THREE.InstancedMesh(geo, material, maxN);
  mesh.name = 'terracePeople'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const rnd = mulberry32(907);
  const c = new THREE.Color();
  const people = [];
  const DECK_Y = 11.15;
  for (let i = 0; i < maxN; i++) {
    const walker = i % 5 >= 3; // 60% rail watchers, 40% deck strollers
    const x0 = 686.5 + rnd() * 39;
    const z0 = walker ? -539.8 + rnd() * 2.4 : -531.35 - rnd() * 0.9;
    people.push({
      walker,
      x: x0,
      z: z0,
      minX: 686.0,
      maxX: 726.0,
      dir: rnd() > 0.5 ? 1 : -1,
      speed: 0.75 + rnd() * 0.55,
      phase: rnd() * 6.283,
      scale: 0.88 + rnd() * 0.22,
    });
    mesh.setColorAt(i, c.setHex(JACKETS[Math.floor(hash(i, 31) * JACKETS.length)]));
  }

  const m = new THREE.Matrix4(), quat = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), p = new THREE.Vector3(), s = new THREE.Vector3();
  let t = 0;
  return {
    meshes: [mesh],
    quality(qName) { mesh.count = Math.min(maxN, TERRACE_PEOPLE[qName] ?? maxN); },
    update(dt) {
      const shown = slots.value('item:terrace');
      mesh.visible = shown > 0.01;
      if (!mesh.visible) return;
      t = (t + dt) % 1000;
      const grow = shown * (2 - shown);
      const n = mesh.count;
      for (let i = 0; i < n; i++) {
        const u = people[i];
        let heading, bob = 0;
        if (u.walker) {
          u.x += u.dir * u.speed * dt;
          if (u.x > u.maxX) { u.x = u.maxX; u.dir = -1; }
          else if (u.x < u.minX) { u.x = u.minX; u.dir = 1; }
          heading = u.dir > 0 ? 0 : Math.PI;
          bob = Math.abs(Math.sin(t * 5.2 + u.phase)) * 0.07;
        } else {
          // Looking south (+z, heading PI/2) toward the parked planes on the apron, gently glancing around
          heading = Math.PI / 2 + Math.sin(t * 0.55 + u.phase) * 0.35;
          bob = Math.max(0, Math.sin(t * 1.4 + u.phase) - 0.85) * 0.25;
        }
        const sc = u.scale * grow;
        m.compose(p.set(u.x, DECK_Y + bob, u.z), quat.setFromEuler(e.set(0, -heading, 0)), s.set(sc, sc, sc));
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { geo.dispose(); mesh.dispose(); },
  };
}
