/* Injected by Playwright only. A feedback driver reads the route, traffic
 * and vehicle state. Its sole outputs are keydown / keyup events. There is
 * no substitution of velocity, position or yaw and no resetting en route. */
window.createDriver = async function (name) {
  const { lane, laneAt, signal, waitLine } = await import('/pb/lux-roam/traffic.js');
  const { stopLine, controls } = await import('/pb/lux-roam/markings.js');
  const { world, ai, car, path } = roam;
  const s = car.state;
  const clamp = (x) => Math.max(0, Math.min(1, x)),
    signed = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const edges = path.slice(1).map((b, i) => {
    const a = path[i],
      e = a.out.find((e) => e.b === b || (!e.one && e.a === b));
    return { e, a, b, h: Math.atan2(b.z - a.z, b.x - a.x), len: e.len };
  });
  let total = 0;
  for (const [i, v] of edges.entries()) {
    v.start = total;
    total += v.len;
    v.end = total;
    v.dx = Math.cos(v.h);
    v.dz = Math.sin(v.h);
    v.turn = edges[i + 1] ? signed(edges[i + 1].h - v.h) : 0;
    v.lat = lane(v.e, name === 'A1');
    v.in = laneAt(v.e, v.a, name === 'A1');
    v.out = laneAt(v.e, v.b, name === 'A1');
    const next = edges[i + 1];
    const bend = Math.abs(v.turn);
    const length = Math.max(2, Math.min(v.len, next?.len || 50));
    v.corner =
      bend > 0.42
        ? Math.max(3, Math.min(9, 5 / Math.sqrt(bend)))
        : Math.sqrt((4.5 * length) / Math.max(0.0001, bend));
    if (v.e.round) v.corner = 5.1;
    if (name === 'A1' && bend < 0.13) v.corner = 37;
  }
  // A right turn from a wide one-way road reaches its corner several
  // metres before the centreline junction. Look through that corner along
  // the actual lanes rather than aiming for the middle of the junction.
  for (const [i, v] of edges.entries()) {
    const prev = edges[i - 1];
    const p = { x: v.a.x - v.dz * v.in, z: v.a.z + v.dx * v.in };
    if (prev) {
      const t = prev.turn,
        denom = 1 + Math.cos(t);
      const r = (v.in + prev.out) / 2;
      const k = denom > 0.5 ? r / denom : r;
      p.x = v.a.x - (v.dz + prev.dz) * k;
      p.z = v.a.z + (v.dx + prev.dx) * k;
      prev.target = p;
    }
    v.source = p;
    v.target = { x: v.b.x - v.dz * v.out, z: v.b.z + v.dx * v.out };
  }
  for (const v of edges) {
    v.laneLen = Math.hypot(v.target.x - v.source.x, v.target.z - v.source.z);
  }
  let at = 0,
    m = 0,
    stopped = 0,
    desired = 0,
    reason = '',
    keystrokes = 0;
  const down = new Set(),
    trace = [];
  function key(code, on) {
    if (on === down.has(code)) return;
    if (on) down.add(code);
    else down.delete(code);
    keystrokes++;
    window.dispatchEvent(
      new KeyboardEvent(on ? 'keydown' : 'keyup', {
        code,
        key: code === 'Space' ? ' ' : code.slice(3).toLowerCase(),
        bubbles: true,
        cancelable: true,
      }),
    );
  }
  function release() {
    for (const k of down) key(k, false);
  }
  function position() {
    let best = Infinity,
      index = at,
      d = m;
    for (let i = Math.max(0, at - 2); i < Math.min(edges.length, at + 12); i++) {
      const { a, dx, dz, len, start, h } = edges[i];
      const u = len * clamp(((s.x - a.x) * dx + (s.z - a.z) * dz) / len);
      const dist =
        Math.hypot(s.x - a.x - dx * u, s.z - a.z - dz * u) +
        Math.max(0, m - start - u - 2) * 0.6 +
        1.15 * (1 - Math.cos(s.heading - h));
      if (dist < best) {
        best = dist;
        index = i;
        d = start + u;
      }
    }
    at = index;
    m = d;
  }
  function point(ahead) {
    let i = at;
    const now = edges[at],
      a = now.source,
      b = now.target;
    let u =
      ahead +
      clamp(((s.x - a.x) * (b.x - a.x) + (s.z - a.z) * (b.z - a.z)) / Math.max(0.01, now.laneLen ** 2)) *
        now.laneLen;
    while (i < edges.length - 1 && u > edges[i].laneLen) u -= edges[i++].laneLen;
    const { source, target, laneLen } = edges[i];
    const t = u / Math.max(0.01, laneLen);
    return { x: source.x + (target.x - source.x) * t, z: source.z + (target.z - source.z) * t };
  }
  // Round a sharp turn the lanes are no guide: search a way for the whole car,
  // past the walls that are really there, with the wheels it really has.
  const SHARP = 1.6,
    AHEAD = 11; // m before the turn
  let way = null,
    tried = -9;
  function sharpTurn() {
    for (let i = at; i < edges.length - 1 && edges[i].end - m < AHEAD; i++) {
      let k = i + 1;
      while (k < edges.length - 1 && edges[k].end - edges[i].end < 5) k++;
      if (Math.abs(signed(edges[k].h - edges[i].h)) > SHARP) return { i, k };
    }
    return null;
  }
  function search({ k }, room) {
    const goal = edges[k],
      R = 3.95,
      STEP = 0.6;
    const free = (x, z, h) =>
      [1.27, 0, -1.27].every(
        (f) => !roam.collider.solid(x + Math.cos(h) * f, z + Math.sin(h) * f, room, s.y - 0.4),
      );
    const arrived = ({ x, z, h }) => {
      const u = (x - goal.a.x) * goal.dx + (z - goal.a.z) * goal.dz,
        side = (z - goal.a.z) * goal.dx - (x - goal.a.x) * goal.dz;
      return u > Math.min(6, goal.len * 0.7) && Math.abs(side) < goal.e.w - 0.6 && Math.cos(h - goal.h) > 0.93;
    };
    const seen = new Set();
    let front = [{ x: s.x, z: s.z, h: s.heading, from: null }];
    for (let level = 0; level < 90 && front.length; level++) {
      const next = [];
      for (const c of front)
        for (const turn of [0, -0.5, 0.5, -1, 1]) {
          const mid = c.h + (turn * STEP) / R / 2,
            h = c.h + (turn * STEP) / R,
            x = c.x + Math.cos(mid) * STEP,
            z = c.z + Math.sin(mid) * STEP;
          const id = [x / 0.45, z / 0.45, signed(h) / 0.17].map(Math.round).join();
          if (seen.has(id) || Math.hypot(x - s.x, z - s.z) > 34) continue;
          seen.add(id);
          if (!free(x, z, h)) continue;
          const q = { x, z, h, from: c };
          if (arrived(q)) {
            const list = [];
            for (let v = q; v; v = v.from) list.unshift(v);
            return list;
          }
          next.push(q);
        }
      front = next;
    }
    return null;
  }
  function corner() {
    const sharp = way ? null : sharpTurn();
    if (sharp && m - tried > 1.5 && s.speed < 4) {
      tried = m;
      way = search(sharp, 1.25) || search(sharp, 1);
      if (!way) console.log('@no way', edges[at].e.id, m.toFixed(1));
    }
    if (!way) return null;
    let best = 0;
    way.forEach((q, i) => {
      if (Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(way[best].x - s.x, way[best].z - s.z)) best = i;
    });
    if (best > way.length - 4) {
      way = null;
      return null;
    }
    const next = (i) => way[Math.min(way.length - 1, best + i)];
    return { ...next(4), far: next(9) };
  }
  // On a lane for one car at a time, keep right while somebody comes the other way.
  let shift = 0,
    single = false;
  function aside(p) {
    const { e, dx, dz, lat } = edges[at];
    const meets =
      !e.one &&
      e.w <= 2.9 &&
      ai.cars.some((c) => {
        const ahead = (c.x - s.x) * dx + (c.z - s.z) * dz;
        return c.e && ahead > -5 && ahead < 45 && Math.abs((c.z - s.z) * dx - (c.x - s.x) * dz) < 6 && Math.cos(c.h - s.heading) < -0.4;
      });
    single = meets && e.w < 1.6;
    shift += ((meets ? Math.max(0, e.w - 0.75 - lat) : 0) - shift) * 0.08;
    return { x: p.x - dz * shift, z: p.z + dx * shift };
  }
  function drive(dt) {
    position();
    const v = Math.max(0, s.speed),
      now = roam.trip.elapsed;
    const cur = edges[at],
      e = cur.e;
    const look = Math.max(4.9, 3.8 + 0.51 * v);
    const planned = corner(),
      p = planned || aside(point(look));
    const err = signed(Math.atan2(p.z - s.z, p.x - s.x) - s.heading);
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    const angle = Math.atan2(5.38 * Math.sin(err), Math.max(1.8, d));
    const limit = Math.min(0.63 / (1 + v / 13), Math.atan(26.7 / Math.max(v * v, 1)));
    const command = (angle - s.steer * 0.68) / limit;
    let speed = Math.min(name === 'A1' ? 36.18 : 24, (e.limit / 3.6) * (name === 'A1' ? 1.004 : 0.91));
    reason = 'cruise';
    const cap = (u, why) => {
      if (u < speed) {
        speed = Math.max(0, u);
        reason = why;
      }
    };
    for (let i = at; i < edges.length; i++) {
      const edge = edges[i],
        ahead = edge.end - m;
      cap(Math.sqrt(edge.corner ** 2 + Math.max(0, ahead - (Math.abs(edge.turn) > 1.2 ? AHEAD : 3.5)) * 9), 'bend');
      if (edges[i + 1])
        cap(Math.sqrt((edges[i + 1].e.limit / 3.6) ** 2 + Math.max(0, ahead - 3) * 9), 'limit');
      if (controls(edge.b, edge.e) && ahead > 0 && ahead < 85) {
        const lamp = signal(edge.b, now);
        const line = ahead - stopLine(edge.b, edge.e);
        const gap = Math.max(0, line - 3.4);
        if (line > 0 && (lamp === 'red' || (lamp === 'amber' && v * v <= 12 * gap + 3)))
          cap(Math.sqrt(gap * 8), 'red');
      }
      if (ahead > Math.max(42, (v * v) / 8 + 20)) break;
    }
    // Give way to the ring of a roundabout and on a bigger road.
    for (let i = at; i < edges.length - 1 && edges[i].end - m < 24 + (v * v) / 8 && stopped < 12; i++) {
      const n = edges[i].b,
        from = edges[i].e,
        to = edges[i + 1].e,
        gap = edges[i].end - m - (to.round ? n.w + 3 : waitLine(n, edges[i].a, from) + 2.2);
      if (from.round || gap < -2.5 || !(to.round || (n.degree > 2 && to.kind < from.kind))) continue;
      const comes = ai.cars.some((c) => {
        if (!c.e || c.e === from || (to.round && !c.e.round) || Math.abs(c.y - n.y) > 2.5) return false;
        const x = n.x - c.x,
          z = n.z - c.z;
        return Math.hypot(x, z) < 6 + 3 * c.v && x * Math.cos(c.h) + z * Math.sin(c.h) > -2;
      });
      if (comes) cap(Math.sqrt(8 * Math.max(0, gap)), 'give way');
      break;
    }
    if (single) cap(9, 'single lane');
    if (planned) cap(ai.collide(planned.far.x, planned.far.z, 1.5, s.y) ? 0 : 2.8, 'corner');
    else if (sharpTurn()) cap(3.2, 'corner');
    if (Math.abs(err) > 0.23) cap(Math.max(3.2, 6 / Math.sqrt(Math.abs(err))), 'steer');
    for (const c of ai.cars) {
      if (!c.e) continue;
      const x = c.x - s.x,
        z = c.z - s.z,
        dx = Math.cos(s.heading),
        dz = Math.sin(s.heading);
      const ahead = dx * x + dz * z,
        offset = z * dx - x * dz;
      const cos = Math.cos(c.h - s.heading);
      if (ahead < 0 || ahead > Math.max(20, v * 3.4) || Math.abs(offset) > 22) continue;
      let follow = false;
      for (let i = at; i < edges.length && edges[i].start - m < Math.max(30, v * 3.4); i++) {
        const edge = edges[i];
        if (c.e !== edge.e || c.b !== edge.b) continue;
        const next = edges[i + 1]?.e;
        const merge = next && (next.round || next.lanes < c.e.lanes) && edge.end - m < Math.max(22, 2.4 * v);
        if (merge || Math.abs(lane(c.e, c.passing) - edge.lat) < 2.25) follow = true;
        break;
      }
      if (!follow) {
        if (Math.abs(c.y - s.y) > 2.35) continue;
        const sideways = Math.sin(c.h - s.heading);
        const side = offset + sideways * c.v * Math.min(ahead / Math.max(2, v), 1.2);
        const reach = 2.12 + 0.5 * (c.length - c.width) * Math.abs(sideways);
        if (Math.abs(offset) > reach && Math.abs(side) > reach && offset * side > 0) continue;
        if (cos < -0.9 && Math.abs(offset) > 1.85) continue;
        // Face to face in a turn: after a while somebody has to finish it.
        if (cos < -0.5 && c.v < 0.1 && stopped > 6 && Math.abs(offset) > 0.7) continue;
      }
      const pace = Math.max(0, c.v * (follow ? 1 : cos));
      const gap = ahead - c.length * 0.5 - 5.15 - pace * 0.96;
      cap(Math.min(Math.sqrt(Math.max(0, pace * pace + gap * 7)), Math.max(0, pace + gap * 0.55)), 'queue');
    }
    const brake = v > speed + 0.38;
    key('KeyW', v < speed - 0.21 && !brake);
    key('KeyS', brake && v > 1.3);
    key('Space', speed < 0.1 && v <= 1.4);
    key('KeyA', command < -0.055);
    key('KeyD', command > 0.055);
    desired = speed;
    stopped = v < 0.55 ? stopped + dt : 0;
    if (!trace.length || now - trace.at(-1)[0] > 0.4) {
      trace.push([
        +now.toFixed(2),
        at,
        +m.toFixed(1),
        +s.x.toFixed(1),
        +s.z.toFixed(1),
        +s.y.toFixed(1),
        +s.speed.toFixed(1),
        +err.toFixed(2),
        +speed.toFixed(1),
        reason,
        [...down].join('+'),
      ]);
      if (trace.length > 32) trace.shift();
    }
  }
  return {
    drive,
    release,
    trace,
    edges,
    get at() {
      return at;
    },
    get progress() {
      return m;
    },
    get wanted() {
      return desired;
    },
    get stopped() {
      return stopped;
    },
    get keys() {
      return keystrokes;
    },
    get reason() {
      return reason;
    },
  };
};
