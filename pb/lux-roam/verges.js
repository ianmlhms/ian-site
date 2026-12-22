import { wallQuads } from './retaining-walls.js';
// Metre-scale detail for the area near the player. Keep only the offsets
// into the packed stream for each cell. The geometry is rebuilt on demand.
export function verges(data) {
  const d = new DataView(data),
    cells = new Map();
  function read(i, fn) {
    const tag = d.getUint8(i),
      type = tag >> 5,
      hi = d.getUint8(i + 5);
    let x = d.getUint16(i + 1, true) / 2 + (hi & 3) * 32768,
      z = d.getUint16(i + 3, true) / 2 + (hi >> 2) * 32768;
    i += 6;
    for (let n = tag & 31; n > 0; n--, i += 2) {
      const X = x + d.getInt8(i) * 0.5,
        Z = z + d.getInt8(i + 1) * 0.5;
      if (x !== X || z !== Z) fn(type, x, z, X, Z);
      x = X;
      z = Z;
    }
    return i;
  }
  const cell = (x, z) => Math.floor(x / 250) * 4096 + Math.floor(z / 250);
  let offset = 0;
  function add(type, x, z, X, Z) {
    const k = cell((x + X) * 0.5, (z + Z) * 0.5);
    if (!cells.has(k)) cells.set(k, []);
    const list = cells.get(k);
    if (list.at(-1) !== offset) list.push(offset);
  }
  while (offset < data.byteLength) offset = read(offset, add);
  function each(k, fn) {
    const list = cells.get(k);
    if (list)
      for (const id of list)
        read(id, (type, x, z, X, Z) => {
          if (cell((x + X) * 0.5, (z + Z) * 0.5) === k) fn(type, x, z, X, Z);
        });
  }
  function paint(g, s) {
    const widths = [0, 1.7, 4.2, 2.4, 3.8, 1.3, 1.8, 0.85];
    const colors = ['', '#00ed00', '#00fa00', '#0000ee', '#000075', '#009200', '#a60000', '#bb0000'];
    function path(type, x, z, X, Z) {
      if (Math.abs(x + X - 2 * s.x) > 290 || Math.abs(z + Z - 2 * s.z) > 290) return;
      g.beginPath();
      g.moveTo(x, z);
      g.lineTo(X, Z);
      g.strokeStyle = colors[type];
      g.lineWidth = widths[type];
      g.stroke();
    }
    for (let i = Math.floor((s.x - 146) / 250); i <= (s.x + 146) / 250; i++)
      for (let j = Math.floor((s.z - 146) / 250); j <= (s.z + 146) / 250; j++) each(i * 4096 + j, path);
  }
  return { each, paint };
}

function wall(batch, x, z, X, Z, world, walls) {
  const l = Math.hypot(X - x, Z - z),
    nx = (Z - z) / l,
    nz = (x - X) / l;
  const pts = [];
  const n = Math.ceil(l / 4);
  for (let i = 0; i <= n; i++) {
    const u = x + ((X - x) * i) / n,
      v = z + ((Z - z) * i) / n;
    const q = world.near(u, v);
    if ((q && q.dist < q.e.w + 0.85) || world.inTube(u, v)) return;
    const base = world.bed(u, v);
    const a = world.bed(u + nx, v + nz),
      b = world.bed(u - nx, v - nz);
    pts.push({
      x: u,
      z: v,
      top: Math.max(base + 1.05, a, b),
      bottom: Math.min(a, b, base) - 0.1,
      nx,
      nz,
      depth: 0.46,
    });
  }
  for (const { q, color, part } of wallQuads({ pts })) {
    const c =
      part === 'top'
        ? 0xd5ccba
        : part === 'back' || part === 'bank'
          ? 0x99978a
          : color.reduce((v, k) => (v << 8) | Math.floor(k * 255), 0);
    batch.quad(...q, c);
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    walls.push([a.x, a.z, b.x, b.z, 0.34, Math.min(a.bottom, b.bottom), Math.max(a.top, b.top)]);
  }
}
export function frontage(batch, k, world, transport, walls, bushes) {
  world.verges.each(k, (kind, x, z, X, Z) => {
    if (kind < 6) return;
    if (transport.keepClear((x + X) * 0.5, (z + Z) * 0.5)) return;
    if (kind === 7) {
      wall(batch, x, z, X, Z, world, walls);
      return;
    }
    const l = Math.hypot(x - X, z - Z),
      n = Math.ceil(l / 2.5);
    for (let i = 0; i < n; i++) {
      const u = x + ((X - x) * (i + 0.5)) / n,
        v = z + ((Z - z) * (i + 0.5)) / n;
      const q = world.near(u, v);
      if ((q && q.dist < q.e.w + 1.15) || world.inTube(u, v)) continue;
      bushes.push([
        u,
        world.bed(u, v) - 0.11,
        v,
        Math.atan2(Z - z, X - x),
        l / n + 1.2,
        1.62 + 0.23 * Math.cos(x * z),
        1.2,
      ]);
    }
  });
}
