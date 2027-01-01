// Runs in the page (stad.html?test): walks the player along streets by themselves and looks for holes, walls and dead ends.
window.pilot = (() => {
  const { world, player, orbit, floor, land, collider, inHouse } = stad;
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const WATER = 5;
  const STEP = 1 / 30;
  let near = null;
  // Every road in both directions, by node. A walker does not care about one-way streets.
  function graph() {
    if (near) return near;
    near = new Map();
    for (const e of world.edges) {
      if (stad.area.outside(e.a.x, e.a.z).d > 400) continue;
      for (const [n, m] of [[e.a, e.b], [e.b, e.a]]) {
        if (!near.has(n)) near.set(n, []);
        near.get(n).push({ e, n: m });
      }
    }
    return near;
  }
  const closest = (x, z) => [...graph().keys()].reduce((b, n) => (Math.hypot(n.x - x, n.z - z) < Math.hypot(b.x - x, b.z - z) ? n : b));
  /** Points on the right-hand pavement (or the left one) from one place to another. */
  function street(from, to, side = 1, allow = () => true) {
    const a = closest(...from),
      b = closest(...to),
      best = new Map([[a, 0]]),
      came = new Map(),
      open = new Set([a]);
    while (open.size) {
      let n = null;
      for (const q of open) if (!n || best.get(q) < best.get(n)) n = q;
      open.delete(n);
      if (n === b) break;
      for (const { e, n: m } of graph().get(n) || []) {
        if (e.kind < 2 || !allow(e)) continue;
        const d = best.get(n) + e.len * (e.tube ? 3 : 1);
        if (d < (best.get(m) ?? Infinity)) {
          best.set(m, d);
          came.set(m, { n, e });
          open.add(m);
        }
      }
    }
    const path = [];
    for (let n = b; came.has(n); n = came.get(n).n) path.unshift({ e: came.get(n).e, a: came.get(n).n, b: n });
    return path.flatMap(({ e, a, b }, i) => {
      const h = Math.atan2(b.z - a.z, b.x - a.x),
        off = side && side * (e.landmark || e.tube ? e.w - 0.7 : e.w + (e.flags & 3 ? 0.9 : -0.5)),
        at = (t) => ({ x: a.x + (b.x - a.x) * t - Math.sin(h) * off, z: a.z + (b.z - a.z) * t + Math.cos(h) * off, y: a.y + (b.y - a.y) * t, landmark: e.landmark, tube: e.tube });
      return e.len < 8 && i && i < path.length - 1 ? [at(0.5)] : [at(Math.min(0.3, 3 / e.len)), at(Math.max(0.7, 1 - 3 / e.len))];
    });
  }
  /** The points of a walk as walk.cjs describes it. */
  function way(walk) {
    if (Array.isArray(walk)) return street(...walk);
    if (walk.points) return walk.points.map(([x, z]) => ({ x, z }));
    if (walk.tube) {
      // The two ends of a tunnel that are furthest from each other, and some metres of the street on both sides.
      const ends = world.edges.filter((e) => e.tube && e.name === walk.tube).flatMap((e) => [e.a, e.b]);
      let best = [ends[0], ends[0]],
        most = -1;
      for (const a of ends) for (const b of ends) if (Math.hypot(a.x - b.x, a.z - b.z) > most) [best, most] = [[a, b], Math.hypot(a.x - b.x, a.z - b.z)];
      const all = street([best[0].x, best[0].z], [best[1].x, best[1].z], 1, (e) => e.name === walk.tube || !e.tube);
      return all;
    }
    // Both platforms of a stop from end to end, over the tracks between them.
    const on = (track, along) => {
        const stop = land.transport.network.stops[track === land.transport.network.tracks[0] ? 0 : 1].find((q) => q.name.startsWith(walk.stop)),
          at = track.at(stop.s + along, {}),
          side = (stop.z - at.z) * at.dx - (stop.x - at.x) * at.dz;
        return along ? { x: stop.x + at.dx * along, z: stop.z + at.dz * along } : { x: stop.x, z: stop.z, side };
      },
      [a, b] = land.transport.network.tracks;
    return [on(a, 0), on(a, 14), on(a, -14), on(a, 0), on(b, 0), on(b, 12)];
  }
  async function settle(x, z, y, heading = 0) {
    stad.setManual(true);
    if (!stad.playing) stad.begin({ x, z, y, heading });
    else stad.put({ x, z, y, heading });
    for (let k = 0; k < 60; k++) {
      stad.surroundings(0.03, k % 15 === 14);
      await pause(8);
    }
    stad.put({ x, z, y: y ?? undefined, heading });
  }
  /** Walks along the points. Answers { ok, metres, faults }. */
  async function follow(points, { run = true, patience = 5, near: reach = 1.3, skip = 3 } = {}) {
    const faults = [],
      fault = (what) => faults.length < 12 && faults.push(`${what} @${player.x.toFixed(1)},${player.y.toFixed(1)},${player.z.toFixed(1)}`);
    let metres = 0,
      frames = 0,
      most = 0,
      skipped = 0;
    for (const q of points) {
      let best = Infinity,
        since = 0;
      for (;;) {
        const dx = q.x - player.x,
          dz = q.z - player.z,
          d = Math.hypot(dx, dz);
        if (d < reach) break;
        if (d < best - 0.05) [best, since] = [d, 0];
        else since += STEP;
        if (since > patience) {
          if (++skipped > skip) {
            fault(`stuck ${d.toFixed(1)} m before ${q.x.toFixed(1)},${q.z.toFixed(1)}`);
            return { ok: false, metres: Math.round(metres), faults };
          }
          break; // something stands on the point itself
        }
        // Somebody who walks past what is in the way: after a moment they try beside it.
        const swing = since > 0.8 ? Math.sin(since * 1.9) * 1.5 : 0,
          off = Math.atan2(dz, dx) + swing - orbit.o.yaw,
          was = { x: player.x, y: player.y, z: player.z };
        stad.advance(STEP, false, { x: Math.sin(off), y: Math.cos(off), run });
        orbit.update(player, STEP);
        if (++frames % 5 === 0) await pause(0);
        const way = Math.hypot(player.x - was.x, player.z - was.z);
        metres += way;
        most = Math.max(most, way);
        const g = floor.ground(player.x, player.z, player.y + 0.1, player.y - 2);
        if (!Number.isFinite(player.y)) fault('NaN');
        if (!(g.y > -Infinity)) fault('no floor');
        else if (Math.abs(g.y - player.y) > 0.12) fault('floats ' + (player.y - g.y).toFixed(2));
        else if (g.kind === WATER) fault('on water');
        if (way > 0.6) fault('jump ' + way.toFixed(2));
        if (Math.abs(player.y - was.y) > 0.8) fault('drop ' + (player.y - was.y).toFixed(2));
        if (frames % 6 === 0 && inHouse(player.x, player.z, player.y + 0.5)) fault('in a house');
        if (q.landmark && player.y < q.y - 2.5) fault('under the bridge');
        const { o } = orbit;
        if (collider.solid(o.x, o.z, 0.05, o.y)) fault('camera in a wall');
        else if (floor.ready && floor.ground(o.x, o.z, o.y, o.y - 60).y === -Infinity) fault('camera under the ground');
        if (faults.length >= 12) return { ok: false, metres: Math.round(metres), faults };
      }
    }
    return { ok: !faults.length, metres: Math.round(metres), faults, skipped };
  }
  return { way, street, follow, settle, pause };
})();
