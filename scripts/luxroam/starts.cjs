// Bake lane choices against the actual streamed collision grid. Then perform
// an independent browser launch and drive away from every menu location.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');
const root = process.env.C,
  dir = join(root, 'shots-r2', process.env.VIEWS || 'starts');
const bake = process.argv.includes('--bake');
const host = process.env.HOST || 'http://127.0.0.1:8743';
const names = process.argv.slice(2).filter((n) => n !== '--bake');
fs.mkdirSync(dir, { recursive: true });

async function setup() {
  roam.setManual(true);
  const { world, land, collider, car } = roam;
  const { pose, departure } = await import('/pb/lux-roam/departures.js');
  const { other, distance } = await import('/pb/lux-roam/world.js');
  const { gradeAt } = await import('/pb/lux-roam/profiles.js');
  const edges = new Map(world.edges.map((e) => [e.id, e]));
  let maxGrade = 0;
  for (const e of edges.values()) {
    const at = e.rise ? (e.rise.from + e.rise.to) / (2 * e.len) : 0.5;
    // Heights are stored to the centimetre, which counts on edges of a few metres.
    maxGrade = Math.max(maxGrade, Math.abs(gradeAt(e, at)) - 0.02 / e.len);
  }
  if (!(maxGrade < 0.1351)) throw Error('Grade outside limit ' + maxGrade);
  const back = Array.from(world.nodes, () => []);
  for (const n of world.nodes) for (const e of n.out) back[other(e, n).i].push(n);
  function visit(reverse) {
    const reached = new Set([world.places.Niederanven]);
    for (const n of reached) {
      if (reverse) for (const prev of back[n.i]) reached.add(prev);
      else for (const e of n.out) reached.add(other(e, n));
    }
    return reached;
  }
  const both = visit(false),
    incoming = visit(true);
  function main(n) {
    return both.has(n) && incoming.has(n);
  }
  for (const n of Object.values(world.places)) if (!main(n)) throw Error('Disconnected destination ' + n.i);
  const samples = [
    ['Belval', 69726, 11, false],
    ['Lycée Aline Mayrisch', 72508, 9, false],
    ['Echternach', 80013, 6, true],
  ];
  // A lane into a dead end would start the trip with a U-turn.
  function deadEnd(from, to) {
    const seen = new Set([to]);
    for (const n of seen) {
      for (const e of n.out) if (n !== to || other(e, n) !== from) seen.add(other(e, n));
      if (seen.has(from)) return false;
      if (seen.size > 400) return false;
    }
    return true;
  }
  // A junction is a poor location for spawning. Look for an uncrowded
  // through road and leave enough straight pavement to pull away.
  function candidates(name) {
    const p = world.places[name],
      views = samples.find((v) => v[0] === name);
    if (views) return [{ e: edges.get(views[1]), d: views[2], r: views[3], special: true }];
    const choices = [];
    for (const e of world.area(p.x, p.z, 340)) {
      if (
        e.round ||
        e.bridge ||
        e.tube ||
        e.kind < 2 ||
        e.len < 6 ||
        e.flags & 16 ||
        !main(e.a) ||
        !main(e.b)
      )
        continue;
      const u = ((p.x - e.a.x) * (e.b.x - e.a.x) + (p.z - e.a.z) * (e.b.z - e.a.z)) / e.len;
      for (const r of e.one ? [false] : [false, true]) {
        const to = r ? e.a : e.b,
          from = r ? e.b : e.a;
        if (!to.out.some((q) => other(q, to) !== from)) continue;
        const start = Math.min(e.len * 0.24, from.degree > 2 ? from.w + 4 : 2);
        const end = Math.min(e.len * 0.58, 16);
        const d = Math.round(100 * Math.max(start, Math.min(e.len - end, r ? e.len - u : u))) / 100;
        const point = pose(e, r, d);
        const cost =
          distance(point, p) +
          Math.max(0, 16 - e.len + d) * 1.5 +
          (e.kind > 7 ? 105 : e.kind > 6 ? 30 : 0) +
          (e.limit < 30 ? 33 : 0) +
          (e.limit > 70 ? 14 : 0) +
          (e.name ? 0 : 8) +
          (e.one ? 3 : 0) +
          (deadEnd(from, to) ? 150 : 0) +
          (Math.abs(to.y - from.y) / e.len) * 50;
        choices.push({ e, r, d, cost });
      }
    }
    return choices.sort((a, b) => a.cost - b.cost || a.e.id - b.e.id);
  }
  function inside(x, z, b) {
    const p = b.pts;
    let hit = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      if (
        p[i + 1] > z !== p[j + 1] > z &&
        x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]
      )
        hit = !hit;
    }
    return hit;
  }
  const pause = () => new Promise((r) => setTimeout(r, 4));
  let last;
  async function load(s, force = false) {
    if (!force && last && distance(s, last) < 28) return;
    const keys = new Set();
    for (const x of [s.x - 120, s.x + 120])
      for (const z of [s.z - 120, s.z + 120]) {
        const k = Math.floor(x / 1000) * 100 + Math.floor(z / 1000);
        if (world.tiles.has(k)) keys.add(k);
      }
    const timer = performance.now();
    for (let i = 0; ; i++) {
      land.update({ ...s, heading: s.h ?? s.heading }, 0);
      if (
        i >= 2 &&
        [...keys].every((k) => land.tiles.has(k)) &&
        land.under(s.x, s.z)?.mask &&
        !land.places.pending.size
      )
        break;
      if (performance.now() - timer > 15000) throw Error('Stream timeout at ' + s.x + ' ' + s.z);
      await pause();
    }
    collider.update(s);
    last = { x: s.x, z: s.z };
  }
  function safe(s) {
    const { x, z, y, h, e } = s;
    const dx = Math.cos(h),
      dz = Math.sin(h);
    const near = world.near(x, z, y, false, h);
    if (!near || near.dist > near.e.w - 0.36 || near.e !== e) return 'lane';
    for (const c of land.town.all) {
      if (Math.abs(x - c.x) > 250 || Math.abs(z - c.z) > 250) continue;
      for (const b of c.items) if (inside(x, z, b) || inside(x - 8 * dx, z - 8 * dz, b)) return 'inside';
    }
    for (let i = -9; i <= 15; i += 0.5) {
      const X = x + dx * i,
        Z = z + dz * i,
        q = world.near(X, Z, y, false, h);
      if (i >= 0 && (!q || q.dist > q.e.w + 0.1)) return 'curve';
      const hit = collider.solid(X, Z, i >= -2.5 ? 1.13 : 0.78, q?.h ?? y);
      if (hit) return hit.type;
    }
    return '';
  }
  window.selectLane = async (name) => {
    const p = world.places[name],
      rejected = {};
    for (const { e, r, d, special } of candidates(name)) {
      const s = pose(e, r, d);
      if (!special && distance(s, p) > 340) break;
      await load(s);
      const reason = safe(s);
      if (reason) {
        rejected[reason] = (rejected[reason] || 0) + 1;
        continue;
      }
      const change = !special && !e.one && !safe(pose(e, !r, e.len - d));
      return {
        entry: [e.mapped, Math.round((e.from + (r ? e.len - d : d)) * 100), (r ? 1 : 0) + (change ? 2 : 0)],
        name,
        moved: Math.round(distance(s, p)),
        road: e.name,
        kind: e.kind,
        limit: e.limit,
        rejected,
      };
    }
    return { name, rejected };
  };
  window.driveOut = async (name) => {
    const st = world.starts[name];
    const target =
      name === 'Lycée Aline Mayrisch' ? world.places.Niederanven : world.places['Lycée Aline Mayrisch'];
    const path = departure(world, name, target);
    if (path.at(-1) !== target || !main(st.edge.a) || !main(st.edge.b))
      throw Error('Routing failure ' + name);
    const free = departure(world, name);
    const origin = free.spawn;
    if (st.both && st.edge.one) throw Error('Illegal reversal');
    await load(origin, true);
    const safety = safe(origin);
    const otherLane = st.both ? safe(pose(st.edge, !st.reverse, st.edge.len - origin.metres)) : '';
    const alt = path.spawn.h !== origin.h;
    function test(chosen) {
      roam.start(chosen);
      const s = car.state;
      const q = world.near(s.x, s.z, s.y - 0.42, false, s.heading);
      const cam = roam.camera.position;
      const blocked = roam.collider.solid(cam.x, cam.z, 0.29, cam.y);
      const before = {
        road: q.e.name,
        limit: q.e.limit,
        offset: +q.dist.toFixed(2),
        edge: q.e.id,
        alt,
        both: st.both,
        wrong: !!(q.e.one && Math.cos(q.e.h - s.heading) < 0),
        camera: blocked?.type,
        inside: safety || otherLane,
      };
      if (q.e !== st.edge || Math.abs(s.heading - chosen.spawn.h) > 1e-4) before.orientation = true;
      const key = (t) =>
        window.dispatchEvent(new KeyboardEvent(t, { key: 'w', code: 'KeyW', bubbles: true }));
      key('keydown');
      let air = 0;
      for (let i = 0; i < 50; i++) {
        roam.advance(0.04, false);
        if (!s.grounded) air++;
      }
      key('keyup');
      const result = {
        ...before,
        name,
        metres: +roam.trip.metres.toFixed(2),
        fines: roam.trip.fines,
        hits: s.hits,
        air,
        speed: +(s.speed * 3.6).toFixed(1),
        input: roam.input.source,
      };
      return result;
    }
    const result = test(free);
    if (st.both) {
      // Exercise the alternate pose even when A* chooses the free-drive
      // direction for this particular destination.
      const reverse = [other(st.edge, free[0])];
      reverse.spawn = pose(st.edge, !st.reverse, st.edge.len - origin.metres);
      reverse.origin = name;
      result.alternate = test(alt ? path : reverse);
    }
    return result;
  };
  return Object.keys(world.places).sort((a, b) => world.places[a].x - world.places[b].x);
}

(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [],
  });
  const errors = [],
    results = [],
    out = bake ? 'starts-bake' : 'starts-verify';
  try {
    const p = await b.newPage({ viewport: { width: 1180, height: 820 } });
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(host + '/pb/lux-roam.html?test' + (process.env.SKY || ''));
    await p.waitForFunction(() => window.roam);
    const all = await p.evaluate(setup);
    for (const name of names.length ? names : all) {
      const r = await p.evaluate(
        ([name, bake]) => (bake ? window.selectLane(name) : window.driveOut(name)),
        [name, bake],
      );
      results.push(r);
      const invalid = (q) =>
        q.camera ||
        q.orientation ||
        q.wrong ||
        q.inside ||
        q.speed < 15 ||
        q.metres < 5 ||
        q.fines ||
        q.hits ||
        q.air ||
        q.input !== 'keyboard';
      const fail = bake ? !r.entry : invalid(r) || (r.alternate && invalid(r.alternate));
      if (fail) {
        errors.push(name);
        console.error('failure', JSON.stringify(r));
      }
      if (results.length % 50 === 0 || names.length) console.log(results.length, JSON.stringify(r));
      if (
        !bake &&
        (names.length || ['Belval', 'Lycée Aline Mayrisch', 'Echternach'].includes(name) || fail)
      ) {
        await p.evaluate(async (name) => {
          const { departure } = await import('/pb/lux-roam/departures.js');
          roam.start(departure(roam.world, name));
          for (let i = 0; i < 28; i++) {
            roam.render(0);
            await new Promise((r) => setTimeout(r, 14));
          }
        }, name);
        const tag = name.replace(/[^\p{L}\p{N}-]/gu, '-');
        await p.screenshot({ path: join(dir, tag + '.png') });
      }
      if (errors.length > 20) break;
    }
    fs.writeFileSync(
      join(root, out + (names.length ? '-sample' : '') + '.json'),
      JSON.stringify(results, null, 2),
    );
    assert.deepEqual(errors, []);
    if (!names.length && bake) {
      const path = join(__dirname, '../../pb/lux-roam/data/world.json');
      const m = JSON.parse(fs.readFileSync(path));
      const data = new Map(results.map((r) => [r.name, r.entry]));
      m.starts = Object.fromEntries(Object.keys(m.places).map((n) => [n, data.get(n)]));
      assert.equal(data.size, all.length);
      fs.writeFileSync(path, JSON.stringify(m));
    }
    console.log(out, results.length, 'ok');
  } finally {
    await b.close();
  }
})();
