import { distance, angle, route, other, clamp } from './world.js';
import { controls } from './markings.js';
const signed = (h) => Math.atan2(Math.sin(h), Math.cos(h));
export function navigation(world) {
  let nodes = [],
    at = 1,
    remaining = [],
    seconds = [],
    edges = [],
    turns = [],
    retry = 0,
    deviation = 0,
    via = -1;
  // Count the ways out of a roundabout up to the one the route takes.
  function exitOf(i, from) {
    let exit = 0,
      k = i;
    while (k < nodes.length - 1 && edges[k].round) {
      k++;
      if (nodes[k].out.some((e) => !e.round && (e.kind < 8 || e === edges[k]))) exit++;
    }
    if (k >= nodes.length - 1) return { name: '', diff: 0 };
    return { exit, name: edges[k].name, diff: signed(angle(nodes[k], nodes[k + 1]) - from) };
  }
  function plan(path) {
    nodes = path;
    at = 1;
    retry = deviation = 0;
    edges = [];
    remaining = [];
    seconds = [];
    turns = [];
    via = nodes.indexOf(world.places.Kirchberg);
    remaining[path.length - 1] = seconds[path.length - 1] = 0;
    for (let i = path.length - 2; i >= 0; i--) {
      const a = path[i],
        b = path[i + 1];
      const e = a.out.find((edge) => other(edge, a) === b);
      if (!e) throw Error('Illegal route edge');
      edges[i] = e;
      remaining[i] = remaining[i + 1] + e.len;
      seconds[i] = seconds[i + 1] + (e.len * 3.6) / (e.limit * 0.82) + (controls(b, e) ? 5 : 0);
      if (edges[i + 1]) {
        let k = i + 2;
        while (k < path.length - 1 && distance(b, path[k]) < 8) k++;
        const from = angle(a, b),
          to = angle(b, path[k]),
          diff = signed(to - from);
        const round = !e.round && edges[i + 1].round;
        if (round || (!e.round && b.degree > 2 && Math.abs(diff) > 0.46)) {
          const ring = round ? exitOf(i + 1, from) : { name: edges[i + 1].name, diff };
          turns[i + 1] = {
            i: i + 1,
            key: round ? 'round' : Math.abs(diff) > 2.58 ? 'reverse' : diff < 0 ? 'left' : 'right',
            ...ring,
          };
        }
      }
    }
  }
  function update(s, q, dt) {
    if (nodes.length < 2) return false;
    let best = Infinity,
      index = at;
    for (let i = Math.max(1, at - 2); i < Math.min(nodes.length, at + 16); i++) {
      const a = nodes[i - 1],
        b = nodes[i],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const t = clamp(((s.x - a.x) * dx + (s.z - a.z) * dz) / edges[i - 1].len ** 2);
      const d = Math.hypot(s.x - a.x - t * dx, s.z - a.z - t * dz, s.y - 0.42 - a.y - t * (b.y - a.y));
      if (d < best) {
        best = d;
        index = i;
      }
    }
    at = index;
    if (at < nodes.length - 1 && distance(s, nodes[at]) < 1.6) at++;
    retry -= dt;
    deviation = best > (q?.e.w || 4) + 8 ? deviation + dt : 0;
    if (deviation > 1.3 && retry <= 0 && q && q.dist < q.e.w + 2) {
      const goal = nodes.at(-1),
        v = via >= at ? world.places.Kirchberg : goal;
      const { e } = q;
      const start = e.one || Math.cos(s.heading - e.h) > 0 ? e.b : e.a;
      try {
        const tail = route(world, start, v, undefined, other(e, start));
        if (v !== goal) tail.push(...route(world, v, goal).slice(1));
        plan([other(e, start), ...tail]);
        retry = 4;
        return true;
      } catch {
        retry = 4;
      }
    }
    return false;
  }
  function cue(s) {
    if (nodes.length < 2) return { key: 'straight', diff: 0, metres: 0, left: 0, time: 0 };
    const toNode = distance(s, nodes[at]),
      left = toNode + remaining[at];
    const time = seconds[at] + (toNode * 3.6) / edges[at - 1].limit;
    let i = at;
    while (i < nodes.length - 1 && !turns[i]) i++;
    const turn = turns[i] || { key: 'arrival', i, diff: 0 };
    const metres = Math.max(0, left - remaining[i]);
    let k = at;
    while (k < nodes.length - 1 && distance(s, nodes[k]) < Math.max(14, Math.abs(s.speed) * 1.25)) k++;
    return {
      ...turn,
      metres,
      left,
      time,
      diff: metres < 150 && turn.key !== 'arrival' ? turn.diff : signed(angle(s, nodes[k]) - s.heading),
    };
  }
  return {
    plan,
    update,
    cue,
    get path() {
      return nodes;
    },
    get index() {
      return at;
    },
    get total() {
      return Math.max(0, (remaining[0] || 0) - (nodes.spawn?.metres || 0));
    },
  };
}
