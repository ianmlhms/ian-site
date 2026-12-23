// Roundabouts as one plane with a slight tilt. With the heights of the terrain
// alone, the lanes and arms that lie side by side meet with a step.
const TILT = 0.022,
  ARM = 90, // m of each arm on which its lanes get one height
  APART = 7, // m between two lanes that still share a height
  SAME = 2.8, // m, more than this apart in height is a bridge
  NEAR = 25; // m of each arm with a gentle slope
const clamp = (t) => Math.max(0, Math.min(1, t));
function beside(e, x, z) {
  const { a, b, len } = e,
    dx = b.x - a.x,
    dz = b.z - a.z,
    t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (len * len));
  return { t, dist: Math.hypot(x - a.x - t * dx, z - a.z - t * dz) };
}
// Too far away for a closer look, which would leave an object behind each time.
const far = ({ a, len }, n, most) => Math.abs(n.x - a.x) > len + most || Math.abs(n.z - a.z) > len + most;
// Every roundabout: the nodes and roads of the ring, those of its arms, and
// `level`, all nodes at the height of the ring. Surveyed ones keep their heights.
export function roundabouts(edges) {
  const inRing = new Map(),
    found = [];
  const link = (map, n, e) => map.set(n, [...(map.get(n) || []), e]);
  for (const e of edges) if (e.round) for (const n of [e.a, e.b]) link(inRing, n, e);
  const seen = new Set();
  for (const first of inRing.keys()) {
    if (seen.has(first)) continue;
    const nodes = new Set([first]),
      ring = new Set();
    for (const n of nodes)
      for (const e of inRing.get(n)) {
        ring.add(e);
        nodes.add(e.a).add(e.b);
      }
    for (const n of nodes) seen.add(n);
    if ([...ring].some((e) => e.landmark)) continue;
    const x = [...nodes].reduce((sum, n) => sum + n.x, 0) / nodes.size,
      z = [...nodes].reduce((sum, n) => sum + n.z, 0) / nodes.size,
      radius = Math.max(...[...nodes].map((n) => Math.hypot(n.x - x, n.z - z)));
    found.push({ nodes: [...nodes], ring: [...ring], x, z, radius, arms: [] });
  }
  // The roads around them, in one pass over the country.
  const cells = new Map(),
    SIZE = 400;
  for (const r of found)
    for (let i = Math.floor((r.x - r.radius - ARM) / SIZE); i <= (r.x + r.radius + ARM) / SIZE; i++)
      for (let j = Math.floor((r.z - r.radius - ARM) / SIZE); j <= (r.z + r.radius + ARM) / SIZE; j++)
        link(cells, i * 4096 + j, r);
  for (const e of edges) {
    if (e.round || e.tube || e.landmark) continue;
    const near = cells.get(Math.floor(e.a.x / SIZE) * 4096 + Math.floor(e.a.z / SIZE));
    if (near)
      for (const r of near) if (Math.hypot(e.a.x - r.x, e.a.z - r.z) < r.radius + ARM + e.len) r.arms.push(e);
  }
  for (const r of found) {
    // Only what is connected, not a motorway that passes below.
    const joined = new Set(r.nodes),
      arms = new Set();
    for (let grown = true; grown; ) {
      grown = false;
      for (const e of r.arms)
        if (!arms.has(e) && (joined.has(e.a) || joined.has(e.b))) {
          arms.add(e);
          joined.add(e.a).add(e.b);
          grown = true;
        }
    }
    r.arms = [...arms];
    // An arm whose lane touches the ring is as high as the ring beside it.
    r.touching = [];
    const close = new Set(r.nodes);
    for (const n of new Set(r.arms.flatMap((e) => [e.a, e.b]))) {
      if (inRing.has(n) || n.tubes) continue;
      let best = Infinity,
        at;
      for (const q of r.ring) {
        const { t, dist } = beside(q, n.x, n.z);
        if (dist - q.w < best) {
          best = dist - q.w;
          at = { n, q, t };
        }
      }
      if (best < n.w + 0.3 && Math.abs(at.q.a.y - n.y) < SAME) r.touching.push(at);
      if (best < NEAR) close.add(n);
    }
    r.close = r.arms.filter((e) => close.has(e.a) && close.has(e.b));
    r.level = [...r.nodes, ...r.touching.map((p) => p.n)];
  }
  return found;
}
// Puts a roundabout on the plane that fits its heights best.
export function flatten({ nodes, touching }) {
  const mean = (f) => nodes.reduce((sum, n) => sum + f(n), 0) / nodes.length;
  const x = mean((n) => n.x),
    y = mean((n) => n.y),
    z = mean((n) => n.z);
  const xx = mean((n) => (n.x - x) ** 2) + 0.01,
    zz = mean((n) => (n.z - z) ** 2) + 0.01,
    xz = mean((n) => (n.x - x) * (n.z - z)),
    xy = mean((n) => (n.x - x) * (n.y - y)),
    zy = mean((n) => (n.z - z) * (n.y - y)),
    d = xx * zz - xz * xz;
  const gx = (xy * zz - zy * xz) / d,
    gz = (zy * xx - xy * xz) / d,
    k = Math.min(1, TILT / Math.max(1e-9, Math.hypot(gx, gz)));
  for (const n of nodes) n.y = y + k * (gx * (n.x - x) + gz * (n.z - z));
  for (const { n, q, t } of touching) n.y = q.a.y + (q.b.y - q.a.y) * t;
}
// The way in and the way out lie side by side: neither may stand higher.
export function alongside({ arms }, pinned, allowed, roadHeight) {
  const pairs = [];
  for (const n of new Set(arms.flatMap((e) => [e.a, e.b]))) {
    if (pinned.has(n) || n.tubes) continue;
    for (const e of arms) {
      if (e.a === n || e.b === n || far(e, n, e.w + n.w + APART)) continue;
      const { t, dist } = beside(e, n.x, n.z);
      if (dist < e.w + n.w + APART && Math.abs(roadHeight(e, t) - n.y) < SAME) pairs.push({ n, e, t });
    }
  }
  const move = (n, d) => {
    if (!pinned.has(n)) n.y += d;
  };
  for (let k = 0; k < 60; k++) {
    for (const { n, e, t } of pairs) {
      const d = (roadHeight(e, t) - n.y) / 3;
      n.y += d;
      move(e.a, -d * (1 - t));
      move(e.b, -d * t);
    }
    // Not steeper than a road may be.
    for (const e of arms) {
      const d = e.b.y - e.a.y,
        cap = allowed[e.id],
        extra = d - Math.max(-cap, Math.min(cap, d)),
        share = pinned.has(e.a) ? 0 : pinned.has(e.b) ? 1 : 0.5;
      move(e.a, extra * share);
      move(e.b, -extra * (1 - share));
    }
  }
}
