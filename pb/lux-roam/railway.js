// Adapted from Lokféierer infra.js (rail bed, catenary, warning crosses,
// furniture, station signs) and stations-lu-b.js (glassRoofShelter).
// Geometry is grouped by 250 m cell. The station patches are in sites.py.
import { discard } from './discard.js';
import { KL } from './kart.js';
import { mix } from './world.js';
const L = KL.lm,
  T = THREE;
const col = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const steel = col('#79868b'),
  concrete = col('#aea9a2'),
  edge = col('#f3e7ad'),
  white = col('#f6f7fa'),
  coal = col('#42424b');
const WIRE = col('#645d56'),
  WOOD = col('#63564e'),
  BED = col('#776e66');
const RAIL_X = 0.7175,
  SLAB = 1.4, // m: platform over a road
  FINE = 1.75, // m between two cuts where the ground falls away
  BANK = 3, // m: a higher drop gets a wall
  ABUTMENT = 1.7; // m between a road and the wall under the track
function canvasTex(key, w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
function signTexture(name, kind) {
  return canvasTex(
    'sign:' + kind + ':' + name,
    1024,
    160,
    (c, w, h) => {
      c.fillStyle = kind === 'tram' ? '#14513f' : '#12365e';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f3f1ea';
      c.fillRect(6, 6, w - 12, 5);
      c.fillRect(6, h - 11, w - 12, 5);
      let size = 96;
      c.font = '700 ' + size + 'px "Helvetica Neue", Arial, sans-serif';
      while (c.measureText(name).width > w - 90 && size > 30) {
        size -= 4;
        c.font = '700 ' + size + 'px "Helvetica Neue", Arial, sans-serif';
      }
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#f7f6f1';
      c.fillText(name, w / 2, h / 2 + 3);
    },
    { clampU: true, clampV: true },
  );
}

function addBench(batch, x, y, z) {
  const wood = col('#8a5a30');
  const frame = col('#2e3033');
  batch.box(x, y + 0.45, z, 0.45, 0.05, 1.8, wood);
  batch.box(x + 0.2, y + 0.8, z, 0.05, 0.4, 1.8, wood);
  [-0.8, 0.8].forEach((dz) => batch.box(x, y + 0.22, z + dz, 0.4, 0.44, 0.06, frame));
}

function fittings(B, group, f, name) {
  const F = L.frame(f),
    X = (x) => x,
    H = 0,
    WHITE = white;
  const vc = {
    box(x, y, z, w, h, d, c) {
      L.box(B, f, x, y - h / 2, z, w, h, d, 0, c);
    },
    between(a, b, w, c) {
      L.bar(B, F(...a), F(...b), w, c);
    },
  };
  const glass = () => B;
  const quadO = (g, a, b, c, d) => g.quad(F(...a), F(...b), F(...c), F(...d), [0.47, 0.66, 0.72]);
  function glassRoofShelter(l, z, wd, len) {
    const fr = col('#6a2b3a');
    const post = col('#b6b9bb');
    const brick = col('#9b4f3b');
    const lm = l + wd / 2;
    const hint = [X(lm), H + 1, z];
    [-1, 1].forEach((d) =>
      [0, 1].forEach((e) => {
        vc.box(X(l + e * wd), H + 1.3, z + (d * len) / 2, 0.14, 2.6, 0.14, post);
      }),
    );
    const yE = H + 2.7,
      yP = H + 4.0;
    const g = glass();
    quadO(
      g,
      [X(l - 0.3), yE, z - len / 2],
      [X(l - 0.3), yE, z + len / 2],
      [X(lm), yP, z + len / 2],
      [X(lm), yP, z - len / 2],
      [hint[0], hint[1] - 5, hint[2]],
      WHITE,
    );
    quadO(
      g,
      [X(l + wd + 0.3), yE, z - len / 2],
      [X(l + wd + 0.3), yE, z + len / 2],
      [X(lm), yP, z + len / 2],
      [X(lm), yP, z - len / 2],
      [hint[0], hint[1] - 5, hint[2]],
      WHITE,
    );
    [-1, 1].forEach((d) => {
      vc.between([X(l - 0.3), yE, z + (d * len) / 2], [X(lm), yP, z + (d * len) / 2], 0.1, fr, 0.1);
      vc.between([X(l + wd + 0.3), yE, z + (d * len) / 2], [X(lm), yP, z + (d * len) / 2], 0.1, fr, 0.1);
    });
    vc.box(X(lm), yP, z, 0.12, 0.12, len, fr);
    vc.box(X(l - 0.3), yE, z, 0.12, 0.12, len, fr);
    vc.box(X(l + wd + 0.3), yE, z, 0.12, 0.12, len, fr);
    [0.3, wd - 0.3].forEach((e) => vc.box(X(l + e), H + 0.5, z, 0.3, 1.0, len - 0.4, brick));
    for (let i = 0; i < 5; i++)
      vc.box(X(l + 0.3), H + 0.5 + i * 0.2, z, 0.1, 0.12, len - 0.5, col('#8b3a3f'));
  }
  glassRoofShelter(-1.06, 0, 2.12, 8.2);
  addBench(vc, 0, 0, 0);
  for (const d of [-1, 1]) {
    vc.box(0.17, 1.56, 6.6 + d * 1.25, 0.1, 3.15, 0.1, steel);
    vc.box(0.17, 2.65, 6.6, 0.15, 0.65, 3.55, coal);
  }
  const sign = new T.Mesh(
    new T.PlaneGeometry(3.55, 0.64),
    new T.MeshBasicMaterial({ map: signTexture(name, 'rail'), side: T.DoubleSide }),
  );
  sign.position.set(...F(0.07, 2.65, 6.6));
  sign.rotation.y = f.yaw - Math.PI / 2;
  group.add(sign);
  for (const z of [-18, 18]) {
    vc.box(0, 2.3, z, 0.11, 4.6, 0.11, steel);
    vc.box(0, 4.62, z, 0.5, 0.15, 0.35, white);
  }
}
function crossing(B, world, [x, z]) {
  const q = world.near(x, z);
  if (!q || q.dist > 3.5 || q.e.bridge || q.e.tube) return;
  const f = { x, z, y: q.h, yaw: -q.e.h },
    F = L.frame(f);
  for (const s of [-1, 1]) {
    const u = -s * 4.8,
      v = s * (q.e.w + 0.69);
    const post = (y, w, h, d, c) => L.box(B, f, u, y, v, w, h, d, 0, c);
    post(-1, 0.16, 4.1, 0.16, white);
    post(0.34, 0.17, 0.52, 0.17, col('#c8242b'));
    post(2.2, 0.25, 0.73, 0.6, coal);
    for (const d of [-1, 1]) {
      L.bar(B, F(u, 3, v - 0.55 * d), F(u, 4, v + 0.55 * d), 0.14, d > 0 ? col('#d12a20') : white);
      L.sphere(B, f, u - 0.14 * s, 2.62, v + 0.15 * d, 0.12, 6, [0.45, 0.08, 0.08]);
    }
    post(0.86, 0.5, 0.43, 0.45, concrete);
    for (let i = 0; i < 8; i++)
      L.box(B, f, u + 1 * s, 1.1 + i * 0.54, v, 0.11, 0.54, 0.15, 0, i % 2 ? white : [0.89, 0.1, 0.1]);
  }
}
// `level` gives the height of the closest track, or -Infinity far from one.
function platform(B, group, world, [name, ring], level) {
  // Build the surveyed ring at local rail height. Furniture follows its long axis.
  // The ground is no guide: beside a road under the line it sinks to that road.
  const height = (x, z) => Math.max(world.bed(x, z) + 0.77, level(x, z) + 0.62);
  const pts = ring.map(([x, z]) => new T.Vector2(x, z));
  // Flat over an underpass, not hanging into it.
  let roof = -Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    for (let t = 0; t < 1; t += 0.05)
      roof = Math.max(roof, world.tunnelRoof(mix(ring[j][0], ring[i][0], t), mix(ring[j][1], ring[i][1], t)));
  const top = ring.map(([x, z]) => [x, Math.max(height(x, z), roof + 0.05), z]);
  const tri = T.ShapeUtils.triangulateShape(pts, []);
  for (const [a, b, c] of tri) B.tri(top[a], top[b], top[c], concrete);
  let best = 0,
    yaw = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = top[i],
      b = top[(i + 1) % top.length],
      dx = b[0] - a[0],
      dz = b[2] - a[2];
    // The wall ends in the ground, or as a thin slab over a road.
    const foot = ([x, y, z]) => {
        const q = world.near(x, z),
          open = q && !q.e.tube && q.dist < q.e.w + 2 && y - q.h > 4,
          low = open ? y - SLAB : Math.min(y - 2.1, world.bed(x, z) - 0.2);
        const roof = world.tunnelRoof(x, z);
        return { open: open || roof > -Infinity, y: Math.min(y, Math.max(low, roof)) };
      },
      at = (t) => a.map((p, k) => p + (b[k] - p) * t),
      n = Math.ceil(Math.hypot(dx, dz)) || 1; // 1 m: less than the margin beside a road or tube
    for (let k = 0; k < n; k++) {
      const p = at(k / n),
        q = at((k + 1) / n),
        f = foot(p),
        g = foot(q);
      // Upright beside the road, along the ground elsewhere.
      if (f.open !== g.open) f.y = g.y = Math.min(f.y, g.y);
      B.quad(p, q, [q[0], g.y, q[2]], [p[0], f.y, p[2]], steel);
    }
    if (Math.hypot(dx, dz) > best) {
      best = Math.hypot(dx, dz);
      yaw = Math.atan2(-dz, dx);
    }
    L.bar(B, a, b, 0.105, edge);
  }
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const u = ring.map(([x, z]) => x * c - z * s),
    v = ring.map(([x, z]) => x * s + z * c);
  const centre = (w) => (Math.min(...w) + Math.max(...w)) / 2;
  const x = centre(u) * c + centre(v) * s,
    z = -centre(u) * s + centre(v) * c;
  const q = world.near(x, z);
  if (!q || q.dist > q.e.w + 1.5)
    fittings(B, group, { x, z, y: height(x, z), yaw: yaw + Math.PI / 2 }, name);
}
function segment(B, world, line, close) {
  const { x, z, dx, dz, flags, len, d } = line;
  const at = (u, v, h) => [x + dx * u - dz * v, h, z + dz * u + dx * v];
  const yAt = (u) => {
    const [X, , Z] = at(u, 0, 0),
      y = mix(line.ya, line.yb, u / len);
    if (flags & 2) return y;
    const q = world.near(X, Z, y);
    // Set the rails into the asphalt at a level crossing.
    return q && !q.e.bridge && !q.e.tube && q.dist < q.e.w + 1 && Math.abs(q.h - y) < 0.7 ? q.h - 0.115 : y;
  };
  // What holds the ballast up where the ground falls away, mostly beside a road under the line.
  const roofAt = (u, v) => {
    const [X, , Z] = at(u, v, 0);
    return world.tunnelRoof(X, Z);
  };
  const support = (u, y) => {
    if (flags & 2) return { deck: true };
    const sides = [-1, 1].map((side) => {
      const [X, , Z] = at(u, side * 2.7, 0),
        q = world.near(X, Z),
        // Nothing may reach down into a tunnel.
        roof = roofAt(u, side * 2.7),
        fall = y - 0.55 - Math.max(world.bed(X, Z) - 0.4, roof);
      return {
        bored: roof > -Infinity,
        fall: fall > 0.8 ? fall : 0,
        room: roofAt(u, side * (2.7 + BANK * 1.5)) > -Infinity ? 0 : q ? q.dist - q.e.w : Infinity,
        under: q && !q.e.tube && q.dist < q.e.w + ABUTMENT && y - q.h > 4,
      };
    });
    const [X, , Z] = at(u, 0, 0),
      q = world.near(X, Z);
    const bored = sides.some((o) => o.bored) || roofAt(u, 0) > -Infinity;
    return {
      bored,
      deck: !bored && (sides.some((o) => o.under) || (q && !q.e.tube && q.dist < q.e.w + ABUTMENT && y - q.h > 4)),
      held: sides.some((o) => o.fall),
      sides,
    };
  };
  let start = 0,
    a = yAt(0),
    from = support(0, a);
  const gauge = flags & 32 ? 0.5 : RAIL_X;
  while (start < len) {
    let end = Math.min(start + 7, len),
      b = yAt(end),
      to = support(end, b);
    if (!(flags & 2) && (from.deck || from.held || to.deck || to.held) && end - start > FINE) {
      end = start + FINE;
      b = yAt(end);
      to = support(end, b);
    }
    const deck = from.deck && to.deck;
    const strip = (lo, hi, h, k, tint) =>
      B.quad(at(start, lo, a + h), at(start, hi, a + k), at(end, hi, b + k), at(end, lo, b + h), tint);
    // A bank of ballast in open land, a wall beside a road.
    const hold = (side, p, q) => {
      const [o1, o2] = [p, q].map(({ sides }) => sides?.[(side + 1) / 2] || { fall: 0, room: 0 });
      const most = o1.bored === o2.bored ? Infinity : Math.min(o1.fall, o2.fall);
      const foot = (u, y, o) => {
        const fall = Math.min(o.fall, most),
          out = fall < BANK && o.room > fall * 1.5 + 1 ? fall * 1.5 : 0;
        return { p: at(u, side * (2.7 + out), y - 0.55 - fall), wall: fall && !out };
      };
      const f = foot(start, a, o1),
        g = foot(end, b, o2);
      B.quad(at(start, side * 2.7, a - 0.55), at(end, side * 2.7, b - 0.55), g.p, f.p, f.wall || g.wall ? concrete : BED);
    };
    if (!(flags & 2) && from.deck !== to.deck && !from.bored && !to.bored) {
      // The abutment.
      const [u, y] = from.deck ? [end, b] : [start, a],
        low = Math.max(...(from.deck ? to : from).sides.map((o) => o.fall)) + 0.55;
      B.quad(at(u, -2.7, y), at(u, 2.7, y), at(u, 2.7, y - low), at(u, -2.7, y - low), concrete);
    }
    strip(-2, 2, 0, 0, BED);
    if (deck) strip(-2, 2, -1.6, -1.6, steel);
    for (const side of [-1, 1]) {
      strip(side * 2, side * 2.7, 0, -0.55, BED);
      if (deck) strip(side * 2, side * 2, 0.24, -1.62, concrete);
      else if (from.held || to.held) hold(side, from, to);
      const v = side * gauge;
      strip(v - 0.062, v + 0.062, 0.24, 0.24, white);
      if (close) strip(v, v, 0.23, 0, coal);
    }
    if (close) {
      for (let u = Math.ceil((d + start) / 1.08) * 1.08 - d; u < end; u += 1.08) {
        const y = mix(a, b, (u - start) / (end - start)) + 0.06;
        B.quad(at(u, -1.32, y), at(u, 1.32, y), at(u + 0.22, 1.32, y), at(u + 0.22, -1.32, y), WOOD);
      }
    }
    if (flags & 16 && !(flags & 8)) {
      strip(-0.027, 0.027, 5.78, 5.78, WIRE);
      strip(0, 0, 5.78, 5.84, WIRE);
      const u = Math.ceil((d + start) / 54) * 54 - d;
      if (u < end) {
        const y = mix(a, b, (u - start) / (end - start));
        const [X, , Z] = at(u, 3.2, y),
          q = world.near(X, Z);
        if (!q || q.dist > q.e.w + 1) {
          B.box(X, y - 0.8, Z, 0.28, 7.65, 0.23, 0, steel);
          L.bar(B, at(u, 3.2, y + 6.6), at(u, -0.28, y + 6.1), 0.115, steel);
          L.bar(B, at(u, 3.2, y + 4.4), at(u, 0.2, y + 6.1), 0.1, steel);
          L.bar(B, at(u, 0, y + 6.2), at(u, 0, y + 5.78), 0.16, concrete);
        }
      }
    }
    start = end;
    a = b;
    from = to;
  }
}
export function railway(scene, world, day, tracks, stops, crossings, platforms) {
  const cells = new Map(),
    active = new Map();
  const key = (i, j) => i * 4096 + j;
  function cell(x, z) {
    const i = Math.floor(x / 250),
      j = Math.floor(z / 250),
      k = key(i, j);
    if (!cells.has(k))
      cells.set(k, { x: i * 250 + 125, z: j * 250 + 125, lines: [], crossings: [], platforms: [] });
    return cells.get(k);
  }
  // Rail height at the closest track, up to 13 m away.
  function level(x, z) {
    let best = 13,
      y = -Infinity;
    for (const i of [-125, 125])
      for (const j of [-125, 125])
        for (const e of cells.get(key(Math.floor((x + i) / 250), Math.floor((z + j) / 250)))?.lines || []) {
          const u = Math.max(0, Math.min(e.len, (x - e.x) * e.dx + (z - e.z) * e.dz)),
            d = Math.hypot(x - e.x - u * e.dx, z - e.z - u * e.dz);
          if (d < best) {
            best = d;
            y = mix(e.ya, e.yb, u / e.len);
          }
        }
    return y;
  }
  for (const [flags, p, ys] of tracks) {
    if (flags & 5) continue; // tram tracks have their own builder, underground rail is hidden
    let d = 0;
    for (let i = 2; i < p.length; i += 2) {
      const x = p[i - 2] / 10,
        z = p[i - 1] / 10,
        X = p[i] / 10,
        Z = p[i + 1] / 10;
      const len = Math.hypot(X - x, Z - z);
      if (len < 0.05) continue;
      cell((x + X) / 2, (z + Z) / 2).lines.push({
        x,
        z,
        dx: (X - x) / len,
        dz: (Z - z) / len,
        len,
        flags,
        d,
        ya: ys[i / 2 - 1] / 20,
        yb: ys[i / 2] / 20,
      });
      d += len;
    }
  }
  for (const point of crossings) cell(...point).crossings.push(point);
  const centres = [];
  for (const a of platforms) {
    const pts = a[1],
      x = pts.reduce((a, p) => a + p[0], 0) / pts.length,
      z = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    // The hub patch includes tram platforms. Lux Drive already draws them.
    if (stops.some(([k, , X, Z]) => k === 'tram_stop' && Math.hypot(X - x, Z - z) < 35)) continue;
    cell(x, z).platforms.push(a);
    centres.push([x, z]);
  }
  for (const [kind, name, x, z] of stops) {
    if (kind === 'tram_stop' || !name || centres.some(([u, v]) => Math.hypot(u - x, v - z) < 245)) continue;
    // Heritage stops without a surveyed patch. Use the closest track for alignment.
    let line,
      d = 75;
    for (const e of cell(x, z).lines) {
      const r = Math.hypot(x - e.x, z - e.z);
      if (r < d) {
        line = e;
        d = r;
      }
    }
    if (!line) continue;
    const { dx, dz } = line;
    const foot = [
      [-20, 2],
      [-20, 5],
      [20, 5],
      [20, 2],
    ].map(([u, v]) => [line.x + dx * u - dz * v, line.z + dz * u + dx * v]);
    cell(x, z).platforms.push([name, foot]);
    centres.push([x, z]);
  }
  function drop(k, g) {
    scene.remove(g);
    g.traverse((o) => {
      if (o.isMesh) discard(o);
      if (o.material?.map) {
        o.material.map.dispose();
        o.material.dispose();
      }
    });
    active.delete(k);
  }
  function update({ x, z }) {
    const i = Math.floor(x / 250),
      j = Math.floor(z / 250),
      queue = [];
    for (const [k, g] of active) if (Math.hypot(x - cells.get(k).x, z - cells.get(k).z) > 625) drop(k, g);
    for (let a = i - 2; a <= i + 2; a++)
      for (let b = j - 2; b <= j + 2; b++) {
        const k = key(a, b),
          c = cells.get(k);
        if (!c) continue;
        const r = Math.hypot(c.x - x, c.z - z);
        if (r > 500) continue;
        const close = r < 260;
        if (!active.has(k) || (close && !active.get(k).userData.close)) queue.push({ c, k, r, close });
      }
    if (!queue.length) return;
    const { c, k, close } = queue.sort((a, b) => a.r - b.r)[0];
    if (active.has(k)) drop(k, active.get(k));
    const group = new T.Group(),
      B = new KL.Batch();
    for (const line of c.lines) segment(B, world, line, close);
    for (const p of c.platforms) platform(B, group, world, p, level);
    for (const p of c.crossings) crossing(B, world, p);
    if (B.i.length) group.add(B.toMesh(day.solid));
    group.userData.close = close;
    group.name = 'CFL ' + k;
    scene.add(group);
    active.set(k, group);
  }
  return { update, active, centres };
}
