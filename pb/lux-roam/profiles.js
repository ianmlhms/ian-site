import { roundabouts, flatten, alongside } from './roundabouts.js';
// Road and pavement meshes, fitted objects, tyres and traffic use the
// same piecewise-linear profile. t runs from the graph start to the end.
const clamp = (t) => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a + (b - a) * t;
const other = (e, n) => (n === e.a ? e.b : e.a);
export function roadHeight(e, t) {
  const p = e.rise;
  return mix(e.a.y, e.b.y, p ? clamp((t * e.len - p.from) / (p.to - p.from)) : t);
}
export function gradeAt(e, t) {
  const p = e.rise;
  if (p && (t * e.len < p.from || t * e.len > p.to)) return 0;
  return (e.b.y - e.a.y) / (p ? p.to - p.from : e.len);
}
// Carry the approach shoulder into both arms of a fork. The rail
// otherwise begins abruptly in the outside lane when a three-lane
// carriageway splits into two narrower one-way roads.
export function roadWidth(e, t) {
  const p = e.shoulder;
  if (!p) return e.w;
  return e.w + p.start * clamp(1 - (t * e.len) / p.length) + p.end * clamp(1 - ((1 - t) * e.len) / p.length);
}
// Half the width where two road pieces meet. A wider road narrows over a few
// car lengths, also when the map changes the width within two metres.
const TAPER = 0.12,
  MOST_SHARED = 16,
  FORK_SHARED = 6;
export function joinWidths(nodes, edges) {
  const flexible = (n) => n.degree === 2 && !n.tubes;
  for (const n of nodes) if (n.degree === 2) n.join = (n.first.w + n.second.w) / 2;
  for (let round = 0, moved = true; moved && round < 40; round++) {
    moved = false;
    for (const e of edges) {
      const wa = e.a.join || e.w,
        wb = e.b.join || e.w,
        most = Math.min(wa, wb) + TAPER * e.len,
        n = wa > wb ? e.a : e.b;
      if (Math.max(wa, wb) <= most + 0.01 || !flexible(n)) continue;
      n.join = most;
      moved = true;
    }
  }
}
export function resolveRoads(nodes, edges, bins) {
  // The ramps and the motorway may share a strip for 50 m after
  // a fork. Fit a common gradient along that strip to prevent a step
  // when changing lanes. Keep surveyed landmark decks and tunnel mouths fixed.
  const atNode = (n) => bins.get(Math.floor(n.x / 50) * 4096 + Math.floor(n.z / 50));
  const flexible = (n) => n.degree === 2 && !n.tubes && !n.first.landmark && !n.second.landmark;
  const adjust = (n, delta) => {
    const cap = n.first.bridge || n.second.bridge ? 0.24 : 3;
    n.y += Math.min(cap, Math.max(-cap, delta));
  };
  for (const e of edges) {
    if (!e.one || e.kind > 1 || e.tube || e.bridge || e.round) continue;
    for (const n of [e.a, e.b]) {
      if (n.degree < 3) continue;
      if (e.w < n.w) {
        const across = n === e.a ? atNode(n) : n.out;
        const wide = across.find(
          (q) =>
            (n === e.a ? q.b : q.a) === n && q.one && q.kind <= 1 && q.w > e.w && Math.cos(e.h - q.h) > 0.91,
        );
        if (wide) {
          e.shoulder ??= { start: 0, end: 0, length: Math.min(48, e.len) };
          e.shoulder[n === e.a ? 'start' : 'end'] = Math.min(4, wide.w - e.w);
        }
      }
      for (const q of n === e.a ? n.out : atNode(n)) {
        if (q.id <= e.id || !q.one || q.kind > 1 || q.tube || q.bridge || q.round) continue;
        if ((n === e.a ? q.a : q.b) !== n || Math.cos(e.h - q.h) < 0.87) continue;
        const a = other(e, n),
          b = other(q, n);
        const first = flexible(a),
          second = flexible(b);
        if (!first && !second) continue;
        const y = a.y - n.y,
          z = b.y - n.y;
        const slope =
          first && second
            ? (e.len * y + q.len * z) / (e.len ** 2 + q.len ** 2)
            : first
              ? z / q.len
              : y / e.len;
        if (first) adjust(a, slope * e.len - y);
        if (second) adjust(b, slope * q.len - z);
      }
    }
  }
  // At intersections the carriageways meet at the same height. Keep
  // each approach level across the junction and put the slope outside
  // it. Very short links share the nearly horizontal junction grade.
  const rings = roundabouts(edges),
    inRing = new Set(rings.flatMap((r) => r.nodes)),
    nearRing = new Set(rings.flatMap((r) => [...r.nodes, ...r.arms.flatMap((e) => [e.a, e.b])]));
  // Metres from a junction on which a road lies over its neighbours. A lane
  // that leaves at a narrow angle needs more than its width. shortcut: only near
  // roundabouts, widen to all junctions if steps show up at other forks.
  const shared = (e, n) => {
    const least = n.w * 1.1 + 0.6;
    if (!nearRing.has(n)) return least;
    const h = n === e.a ? e.h : e.h + Math.PI;
    return Math.max(
      least,
      ...atNode(n)
        .filter((q) => q !== e && !q.tube && (q.a === n || q.b === n))
        .map((q) => {
          const turn = Math.cos(h - (q.a === n ? q.h : q.h + Math.PI));
          return turn < 0.3 ? 0 : Math.min(inRing.has(n) ? MOST_SHARED : FORK_SHARED, (e.w + q.w) / Math.sqrt(1.0001 - turn * turn));
        }),
    );
  };
  const allowed = new Float32Array(edges.reduce((most, e) => Math.max(most, e.id), 0) + 1);
  for (const e of edges) {
    const { a, b, len } = e;
    allowed[e.id] = len * 0.135;
    if (e.tube || e.bridge || e.round || (a.degree <= 2 && b.degree <= 2)) continue;
    if (e.kind < 2 && !inRing.has(a) && !inRing.has(b)) continue;
    const from = a.degree > 2 ? shared(e, a) : 0;
    const to = len - (b.degree > 2 ? shared(e, b) : 0);
    if (to - from < 3) {
      allowed[e.id] = len * 0.009;
    } else {
      e.rise = { from, to };
      allowed[e.id] = (to - from) * 0.135;
    }
  }
  // Compute both grade-limited envelopes before taking their mean.
  // This distributes small DEM errors between the hilltop and the valley.
  const floor = new Float64Array(nodes.length).fill(NaN), // the height before the first change
    // Nodes to look at again, in a ring, each of them once. As a Set it left 60 MB of waste.
    changed = new Uint32Array(nodes.length),
    listed = new Uint8Array(nodes.length),
    pinned = new Set();
  let first = 0,
    many = 0;
  const change = ({ i }) => {
    if (listed[i]) return;
    listed[i] = 1;
    changed[(first + many++) % nodes.length] = i;
  };
  function limit(direction) {
    const relax = (a, b, step) => {
      if (pinned.has(b)) return;
      const cap = a.y + direction * step;
      if ((b.y - cap) * direction > 0.00001) {
        if (Number.isNaN(floor[b.i])) floor[b.i] = b.y;
        b.y = cap;
        change(b);
      }
    };
    for (const { a, b, id } of edges) {
      if ((a.y - b.y) * direction < 0) relax(a, b, allowed[id]);
      else relax(b, a, allowed[id]);
    }
    let n;
    const pass = (e) => {
      if (e.a === n) relax(n, e.b, allowed[e.id]);
      if (e.b === n) relax(n, e.a, allowed[e.id]);
    };
    while (many) {
      n = nodes[changed[first]];
      first = (first + 1) % nodes.length;
      many--;
      listed[n.i] = 0;
      bins.each(Math.floor(n.x / 50) * 4096 + Math.floor(n.z / 50), pass);
    }
  }
  limit(1);
  // Restore the original survey while retaining each lowered value.
  for (const n of nodes) {
    const y = floor[n.i];
    if (Number.isNaN(y)) continue;
    floor[n.i] = n.y;
    n.y = y;
  }
  limit(-1);
  for (const n of nodes) if (!Number.isNaN(floor[n.i])) n.y = (n.y + floor[n.i]) / 2;
  // The arms take up what a level roundabout moves.
  for (const ring of rings) {
    flatten(ring);
    for (const n of ring.level) pinned.add(n);
    for (const e of ring.close) allowed[e.id] *= 0.42;
  }
  limit(1);
  limit(-1);
  for (const ring of rings) alongside(ring, pinned, allowed, roadHeight);
  limit(1);
  limit(-1);

  // The city survey updates surface roads after the DEM grade pass.
  // Leave room under each entire crossing, including its outer lanes.
  // Only lower actual underpasses. Building passages retain their datum.
  const adjacent = new Map(),
    ceilings = new Map(),
    crossings = new Set();
  for (const e of edges) {
    // Opposite carriageways meet at one OSM node. Flare a single-lane
    // branch towards the verge so that both cars fit through the throat.
    if (e.one && !e.round && e.b.degree > 2) {
      for (const q of e.b.out) {
        if (!q.one || q.round || Math.cos(e.h - q.h) > -0.925) continue;
        if (e.lanes === 1) e.flareB = true;
        if (q.lanes === 1) q.flareA = true;
      }
    }
    if (!e.tube || e.layer >= 0) continue;
    for (const n of [e.a, e.b]) {
      if (!adjacent.has(n)) adjacent.set(n, []);
      adjacent.get(n).push(e);
    }
    const dx = (e.b.x - e.a.x) / e.len,
      dz = (e.b.z - e.a.z) / e.len;
    let ceiling = Infinity;
    const steps = Math.ceil(e.len / 3);
    for (let k = 0; k <= steps; k++) {
      const x = mix(e.a.x, e.b.x, k / steps),
        z = mix(e.a.z, e.b.z, k / steps);
      for (const q of bins.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50)) || []) {
        if (q.tube || q.layer < 0 || q.a === e.a || q.a === e.b || q.b === e.a || q.b === e.b) continue;
        const qx = q.b.x - q.a.x,
          qz = q.b.z - q.a.z;
        const u = clamp(((x - q.a.x) * qx + (z - q.a.z) * qz) / (q.len * q.len));
        const d = Math.hypot(x - q.a.x - u * qx, z - q.a.z - u * qz);
        if (d > q.w + e.w + 0.9) continue;
        if (d < 1.6 && Math.abs(dx * qz - dz * qx) > q.len * 0.22) crossings.add(e);
        ceiling = Math.min(ceiling, roadHeight(q, u) - 6.25);
      }
    }
    if (Number.isFinite(ceiling)) ceilings.set(e, ceiling);
  }
  for (const e of crossings) {
    for (const n of [e.a, e.b]) {
      for (const q of adjacent.get(n)) crossings.add(q);
      if (n.y > ceilings.get(e)) {
        n.y = ceilings.get(e);
        change(n);
      }
    }
  }
  // Carry any additional clearance down the approaches.
  limit(1);
}
