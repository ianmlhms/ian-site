// The city bus lines of Lux Drive on the roads of Lux Roam: node scripts/luxroam/buses.mjs
// Every line becomes a closed list of road nodes, matched to its old course, and its stops.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BUS_ROUTES } from '../../pb/lux-drive/bus-routes.js';
import { createBusLine } from '../../pb/lux-drive/bus-sim.js';
globalThis.fetch = async (url) => new Response(fs.readFileSync(new URL(url)));
const { load, other, angle } = await import('../../pb/lux-roam/world.js');
const world = await load();
const X0 = 32192, Z0 = 66032; // the corner of Lux Drive's map
const STEP = 20, REACH = 14, FAR = 160; // m between the samples, to a road, along the roads between two samples
const CENTRE = -3.3; // m from the front axle to the middle of the bus
const { length: size } = world.nodes;

function candidates(p) {
  const found = [];
  for (const e of world.area(p.x, p.z, 60)) {
    if (e.kind === 9) continue;
    for (const [a, b] of e.one ? [[e.a, e.b]] : [[e.a, e.b], [e.b, e.a]]) {
      const h = angle(a, b), cos = Math.cos(h), sin = Math.sin(h);
      if (cos * p.dx + sin * p.dz < 0.5) continue;
      const u = Math.max(0, Math.min(e.len, (p.x - a.x) * cos + (p.z - a.z) * sin));
      const d = Math.hypot(p.x - a.x - cos * u, p.z - a.z - sin * u);
      if (d < REACH) found.push({ e, a, b, u, d });
    }
  }
  return found.sort((p, q) => p.d - q.d).slice(0, 8);
}
// The nodes from the end of one road on, up to FAR metres, without turning round. A bus may
// turn where cars may not, so the turn bans do not count.
function spread(from) {
  const key = (a, b) => a.i * size + b.i,
    seen = new Map([[key(from.a, from.b), { a: from.a, b: from.b, d: 0, before: null }]]),
    open = [...seen.values()];
  while (open.length) {
    open.sort((p, q) => q.d - p.d);
    const s = open.pop();
    if (s.done) continue;
    s.done = true;
    for (const e of s.b.out) {
      const n = other(e, s.b);
      if (n === s.a || e.kind === 9) continue;
      const d = s.d + e.len, k = key(s.b, n);
      if (d > FAR + e.len || (seen.get(k)?.d ?? Infinity) <= d) continue;
      const step = { a: s.b, b: n, d, len: e.len, before: s };
      seen.set(k, step);
      open.push(step);
    }
  }
  return (q) => seen.get(key(q.a, q.b));
}
const lines = BUS_ROUTES.map((route) => {
  const line = createBusLine(route), p = { x: 0, z: 0, dx: 0, dz: 0 };
  const count = Math.round(line.length / STEP), gap = line.length / count;
  // One sample more than the circle has: the line closes where it began.
  let row = [];
  const rows = [];
  for (let k = 0; k <= count; k++) {
    line.at(k * gap, p);
    const here = candidates({ x: p.x + X0, z: p.z + Z0, dx: p.dx, dz: p.dz });
    assert(here.length, `line ${route.line} has a road at ${Math.round(k * gap)} m`);
    const last = rows.at(-1);
    row = here.map((c) => ({ ...c, cost: last ? Infinity : (c.d / 3) ** 2, k }));
    for (const from of last || []) {
      const way = spread(from);
      for (const to of row) {
        const same = to.e === from.e && to.a === from.a && to.u >= from.u - 3, step = same ? null : way(to);
        const net = same ? to.u - from.u : step ? from.e.len - from.u + step.d - to.e.len + to.u : null;
        if (net === null) continue;
        const cost = from.cost + (to.d / 3) ** 2 + Math.abs(net - gap);
        if (cost < to.cost) Object.assign(to, { cost, from, step, same });
      }
    }
    row = row.filter((c) => c.cost < Infinity);
    assert(row.length, `line ${route.line} finds a way at ${Math.round(k * gap)} m`);
    rows.push(row);
  }
  const chain = [];
  for (let q = rows.at(-1).reduce((a, b) => (a.cost < b.cost ? a : b)); q; q = q.from) chain.unshift(q);
  const nodes = [chain[0].a, chain[0].b];
  for (const q of chain) {
    const steps = [];
    if (q.step) for (let s = q.step; s.before; s = s.before) steps.unshift(s.b);
    nodes.push(...steps);
    q.at = nodes.length - 2; // the road from this node to the next one
  }
  const end = nodes.findLastIndex((n, i) => i && n === nodes[0] && nodes[i + 1] === nodes[1]);
  assert(end > 0, `line ${route.line} is closed`);
  nodes.length = end;
  // From metres along the old line to a road of the new one and the metres on it.
  const spot = (metres) => {
    const q = chain[Math.min(chain.length - 1, Math.floor(metres / gap))];
    let at = q.at, u = q.u + metres - q.k * gap;
    for (;;) {
      const a = nodes[at % end], b = nodes[(at + 1) % end], { len } = a.out.find((e) => other(e, a) === b);
      if (u < len) return [at % end, Math.max(0, Math.round(u * 10) / 10)];
      u -= len;
      at++;
    }
  };
  console.log('line', route.line, end, 'nodes, at most', Math.max(...chain.map((q) => q.d)).toFixed(1), 'm beside the road');
  let last = 0;
  return {
    line: route.line,
    buses: route.buses.length,
    boards: route.boards.map(([metres, ...text]) => [spot(Math.min(metres, line.length - gap))[0], ...text]),
    stops: route.stops.map(([metres, name]) => [...spot(metres + CENTRE), name]),
    nodes: nodes.map(({ i }) => { const d = i - last; last = i; return d; }),
  };
});
fs.writeFileSync('pb/lux-roam/bus-lines.js', `// GENERATED by scripts/luxroam/buses.mjs: the closed lines of the city buses. nodes: road nodes, each as the
// difference from the one before; stops: [road, m on it (the middle of the bus), name]; boards: [from road, two lines of text].
export const BUS_LINES = [
${lines.map((l) => '  ' + JSON.stringify(l)).join(',\n')}
];
`);
