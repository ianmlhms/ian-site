/* Lokféierer: car parks of a real station (TS.stationParking.build, called by station-surround-mesh.js).
 * The patch knows where the asphalt is (class map) and where the lanes run (OSM service roads).  Along every lane with free asphalt beside it: marked bays with parked cars, kerbs at their
 * back, now and then a planted island instead of a car, lamps.  Nothing is moved: where the map shows no room there is no bay. */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const T = THREE;

  const LANES = ['service', 'residential', 'living_street', 'unclassified'];
  const ROADS = LANES.concat(['primary', 'secondary', 'tertiary', 'trunk', 'motorway_link', 'primary_link', 'secondary_link', 'tertiary_link', 'pedestrian']);
  const ASPHALT_CLASS = 0;
  const NEAR_X = 78;                 // car parks further from the track than this are not seen
  const PARKING_REACH = 110;         // m from a parking sign of the map
  const PLATFORM_X = 7;
  const CELL = 0.5;
  const ACROSS = { step: 2.5, depth: 5 }; const ALONG = { step: 5.6, depth: 2.3 };
  const ISLAND_EVERY = 9;
  const MIN_RUN = 3;
  const MAX_CARS = { high: 90, medium: 70, low: 24 };
  const FILLED = 0.62;
  const LIFT = 0.2;                  // over the terrain: on top of the painted ground (0.15)
  const PAINTS = ['#c9ccce', '#e8e8e4', '#3a3f45', '#5d666e', '#8d979e', '#27406b', '#7c2a2b', '#6b7f8c', '#b9ae98', '#2f4a3d', '#1f2226'];
  const LINE = [0.72, 0.72, 0.68]; const KERB = [0.47, 0.46, 0.43]; const SOIL = [0.1, 0.16, 0.05]; const STEEL = [0.2, 0.22, 0.24]; const LAMP = [0.85, 0.83, 0.75];

  const hash = (a, b) => { let h = Math.imul(Math.round(a * 9) | 0, 374761393) + Math.imul(Math.round(b * 9) | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  /* the batch interface parkedCar() of infra.js draws into, on the mesh builder of the patch */
  function carBatch(mb) {
    const v = new T.Vector3(); const n = new T.Vector3(); const nm = new T.Matrix3();
    return {
      geom(g, m, color) {
        nm.getNormalMatrix(m); const p = g.attributes.position; const q = g.attributes.normal; const base = mb.count;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); n.fromBufferAttribute(q, i).applyMatrix3(nm).normalize(); mb.vert(v.x, v.y, v.z, n.x, n.y, n.z, color, 0, 0); }
        if (g.index) for (let i = 0; i < g.index.count; i++) mb.i.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) mb.i.push(base + i);
      },
      box(x, y, z, sx, sy, sz, color, yaw) { mb.box(x, y, z, sx, sy, sz, color, yaw); },
    };
  }

  /* -> bays: { x, z, yaw (of the lane, patch frame), side, along, depth, step, kind: 'car' | 'island' | 'free', first, last } in the patch frame */
  function layout(data, maxX) {
    const signs = (data.poi || []).filter((p) => p.t === 'parking');
    if (!signs.length || !data.classGrid) return [];
    const nx = Math.ceil((2 * NEAR_X) / CELL); const ext = TS.stationSurround.EXT_Z; const nz = Math.ceil((2 * ext) / CELL);
    const taken = new Uint8Array(nx * nz);
    const ix = (x, z) => { const i = Math.floor((x + NEAR_X) / CELL); const k = Math.floor((z + ext) / CELL); return i < 0 || k < 0 || i >= nx || k >= nz ? -1 : k * nx + i; };
    const disc = (x, z, r) => { for (let dx = -r; dx <= r; dx += CELL) for (let dz = -r; dz <= r; dz += CELL) if (dx * dx + dz * dz <= r * r) { const i = ix(x + dx, z + dz); if (i >= 0) taken[i] = 1; } };
    const walk = (pts, step, fn) => { let left = 0; for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i]; const [bx, bz] = pts[i + 1]; const l = Math.hypot(bx - ax, bz - az); if (l < 1e-6) continue; let u = left; for (; u <= l; u += step) fn(ax + ((bx - ax) * u) / l, az + ((bz - az) * u) / l, (bx - ax) / l, (bz - az) / l); left = u - l; } };
    const roads = (data.roads || []).filter((r) => r.pts && r.pts.length > 1 && !r.bridge);
    roads.forEach((r) => { const half = ROADS.includes(r.cls) ? (r.w || 5) / 2 : 0.8; walk(r.pts, CELL, (x, z) => { if (Math.abs(x) < NEAR_X) disc(x, z, half); }); });
    (data.poi || []).forEach((p) => { if (p.t !== 'parking' && p.t !== 'tree') disc(p.x, p.z, 1.6); });
    const isFree = (x, z) => { const i = ix(x, z); return Math.abs(x) > PLATFORM_X && Math.abs(x) < maxX && i >= 0 && !taken[i] && TS.stationSurround.classAt(data.classGrid, x, z) === ASPHALT_CLASS; };
    const bays = [];
    [ACROSS, ALONG].forEach((size) => roads.forEach((r) => {
      if (!LANES.includes(r.cls)) return;
      const half = (r.w || 5) / 2 + 0.55;      // the grid marks a lane up to half a metre too wide
      [-1, 1].forEach((side) => {
        let run = [];
        const close = () => {
          if (run.length >= MIN_RUN) run.forEach((b, i) => {
            const end = i === 0 || i === run.length - 1;
            const kind = size === ACROSS && run.length > 6 && (end || i % ISLAND_EVERY === 4) ? 'island' : hash(b.x, b.z) < FILLED ? 'car' : 'free';
            bays.push(Object.assign(b, { kind, first: i === 0, last: i === run.length - 1 }));
            for (let u = -size.step / 2 + 0.25; u < size.step / 2; u += CELL) for (let v = -size.depth / 2; v <= size.depth / 2; v += CELL) { const k = ix(b.x + b.tx * u - b.tz * v, b.z + b.tz * u + b.tx * v); if (k >= 0) taken[k] = 1; }
          });
          run = [];
        };
        walk(r.pts, size.step, (px, pz, tx, tz) => {
          const o = side * (half + size.depth / 2); const x = px - tz * o; const z = pz + tx * o;
          if (run.length && Math.abs(Math.hypot(x - run[run.length - 1].x, z - run[run.length - 1].z) - size.step) > 0.3) close();
          const ok = signs.some((s) => Math.hypot(s.x - x, s.z - z) < PARKING_REACH) && [-0.46, 0, 0.46].every((a) => [-0.48, -0.25, 0, 0.25, 0.48].every((d) => isFree(x + tx * a * size.step - tz * d * size.depth, z + tz * a * size.step + tx * d * size.depth)));
          if (ok) run.push({ x, z, tx, tz, side, step: size.step, depth: size.depth, across: size === ACROSS }); else close();
        });
        close();
      });
    }));
    return bays;
  }

  /* o: { data, world(x, z), groundY(wx, wz), MB, quality, maxX } -> { group, trees: [{ x, y, z }], tris, dispose } or null */
  function build(o) {
    const bays = layout(o.data, o.maxX);
    if (!bays.length) return null;
    const paint = new o.MB(); const solid = new o.MB(); const cars = new o.MB(); const batch = carBatch(cars); const trees = [];
    const quota = MAX_CARS[o.quality] || MAX_CARS.medium;
    const parked = new Set(bays.filter((b) => b.kind === 'car').sort((a, b) => Math.abs(a.x) + Math.abs(a.z) * 0.3 - Math.abs(b.x) - Math.abs(b.z) * 0.3).slice(0, quota));
    bays.forEach((b, n) => {
      /* patch point: u along the lane, v away from it (0 = middle of the bay) */
      const at = (u, v) => { const k = v * b.side; const w = o.world(b.x + b.tx * u - b.tz * k, b.z + b.tz * u + b.tx * k); return { x: w.x, z: w.z, y: o.groundY(w.x, w.z) + LIFT }; };
      const strip = (u0, v0, u1, v1, half) => {                // a painted line on the ground
        const a = at(u0, v0); const c = at(u1, v1); const l = Math.hypot(c.x - a.x, c.z - a.z) || 1; const nx = (-(c.z - a.z) / l) * half; const nz = ((c.x - a.x) / l) * half;
        const ids = [[a, 1], [c, 1], [c, -1], [a, -1]].map(([p, s]) => paint.vert(p.x + nx * s, p.y + 0.02, p.z + nz * s, 0, 1, 0, LINE, 0, 0));
        paint.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      };
      const c0 = at(0, 0); const e = at(1, 0); const yaw = Math.atan2(-(e.z - c0.z), e.x - c0.x);          // local +x = along the lane
      const hs = b.step / 2; const hd = b.depth / 2;
      strip(-hs, -hd, -hs, hd, 0.055); if (b.last) strip(hs, -hd, hs, hd, 0.055);
      if (!b.across) strip(-hs, -hd, hs, -hd, 0.05);
      const back = at(0, hd + 0.12); solid.box(back.x, back.y + 0.02, back.z, b.step, 0.2, 0.16, KERB, yaw);
      if (b.kind === 'island') {
        const m = at(0, 0.1); solid.box(m.x, m.y + 0.02, m.z, b.step - 0.5, 0.24, b.depth - 0.5, KERB, yaw); solid.box(m.x, m.y + 0.06, m.z, b.step - 0.8, 0.24, b.depth - 0.8, SOIL, yaw);
        if (n % 2) trees.push({ x: m.x, y: m.y, z: m.z }); else {
          const arm = at(0, -hd + 0.9);
          solid.box(m.x, m.y + 2.9, m.z, 0.12, 5.8, 0.12, STEEL, yaw); solid.box((m.x + arm.x) / 2, m.y + 5.8, (m.z + arm.z) / 2, 0.1, 0.08, hd, STEEL, yaw); solid.box(arm.x, m.y + 5.74, arm.z, 0.28, 0.1, 0.7, LAMP, yaw);
        }
      } else if (parked.has(b)) {
        const shift = (hash(b.z, b.x) - 0.5) * 0.3; const p = at(shift, shift); const turn = b.across ? Math.PI / 2 : 0;
        const hex = new T.Color(PAINTS[Math.floor(hash(b.x + 3, b.z) * PAINTS.length)]);
        TS.parkedCar(batch, p.x, p.y - 0.03, p.z, yaw + turn + (hash(b.x, b.z + 5) < 0.5 ? Math.PI : 0), [hex.r, hex.g, hex.b]);
      }
    });
    const group = new T.Group(); group.name = 'station-parking';
    const mats = [
      new T.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), new T.MeshLambertMaterial({ vertexColors: true }),
      TS.paint.mirror(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 }), 0.55, true),
    ];
    let tris = 0;
    [paint, solid, cars].forEach((mb, i) => {
      if (mb.empty) return;
      const mesh = new T.Mesh(mb.geometry(), mats[i]); mesh.receiveShadow = true; mesh.castShadow = i > 0; mesh.renderOrder = i === 0 ? 2 : 0; group.add(mesh); tris += mb.i.length / 3;
    });
    return { group, trees, tris, dispose() { group.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); mats.forEach((m) => m.dispose()); } };
  }

  TS.stationParking = Object.freeze({ build, layout });
})();
