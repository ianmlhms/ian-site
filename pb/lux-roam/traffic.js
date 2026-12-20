import { other, angle, distance, mix, clamp } from './world.js';
import { mulberry, SPEC, pickType, trafficModels } from './motor-pool.js';
import { contact } from './collisions.js';
import { laneLayout } from './markings.js';

const T = THREE;
const COUNT = 18,
  POSTS = 42;
export const red = (n, t) => n.light && (t + (n.i % 9)) % 24 < 10;
const signed = (h) => Math.atan2(Math.sin(h), Math.cos(h));
const grade = (a, b, len) => Math.atan2(b.y - a.y, len);
const laneOffsets = new WeakMap();

// The rightmost through lane, clear of the motorway hard shoulder. Vehicles
// on a one-lane two-way road leave room for meeting traffic where possible.
export function lane(e, passing = false) {
  if (!e.one) return Math.max(0, Math.min(e.w - 1.08, e.w > 0.1 && e.lanes >= 4 ? e.w * 0.68 : e.w * 0.48));
  if (e.round || e.lanes < 2) return 0;
  let offsets = laneOffsets.get(e);
  if (!offsets) {
    const lines = laneLayout({
      width: e.w * 2,
      oneway: true,
      kind: ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'][e.kind] || 'residential',
      lanes: e.lanes,
      info: { lines: 1 },
    });
    const edges = lines
      .filter((l) => l.role === 'edge')
      .map((l) => l.o)
      .sort((a, b) => a - b);
    const l = edges[0] ?? -e.w,
      r = edges[1] ?? e.w;
    const width = (r - l) / e.lanes;
    offsets = [r - width * 0.5, l + width * 0.5];
    laneOffsets.set(e, offsets);
  }
  return offsets[passing ? 1 : 0];
}

// Two batches for the signal posts and heads, one for the coloured lenses.
// Adapted from the tram crossing signals in Lokféierer.
function signals(scene) {
  const make = (g, m) => {
    const a = new T.InstancedMesh(g, m, POSTS);
    a.frustumCulled = false;
    a.count = 0;
    scene.add(a);
    return a;
  };
  const posts = make(
    new T.CylinderGeometry(0.07, 0.09, 3.4, 6),
    new T.MeshLambertMaterial({ color: 0x3a3f44 }),
  );
  const heads = make(new T.BoxGeometry(0.52, 1.34, 0.52), new T.MeshLambertMaterial({ color: 0x18202b }));
  const lenses = make(new T.SphereGeometry(0.21, 10, 7), new T.MeshBasicMaterial());
  const RED = new T.Color('#ff2a18'),
    GREEN = new T.Color('#33fa88'),
    matrix = new T.Matrix4();
  return (lights, t) => {
    const n = Math.min(POSTS, lights.length);
    posts.count = heads.count = lenses.count = n;
    for (let i = 0; i < n; i++) {
      const a = lights[i],
        e = a.first,
        h = e.h,
        w = e.w + 0.46,
        r = red(a, t);
      const x = a.x - Math.sin(h) * w,
        z = a.z + Math.cos(h) * w;
      posts.setMatrixAt(i, matrix.makeTranslation(x, a.y + 1.7, z));
      heads.setMatrixAt(i, matrix.makeRotationY(-h).setPosition(x, a.y + 3.38, z));
      lenses.setMatrixAt(
        i,
        matrix
          .makeRotationY(-h)
          .scale(new T.Vector3(1.86, 1, 1))
          .setPosition(x, a.y + (r ? 3.77 : 3), z),
      );
      lenses.setColorAt(i, r ? RED : GREEN);
    }
    posts.instanceMatrix.needsUpdate =
      heads.instanceMatrix.needsUpdate =
      lenses.instanceMatrix.needsUpdate =
        true;
    if (n) lenses.instanceColor.needsUpdate = true;
  };
}

export function traffic(scene, world, transport) {
  const pool = trafficModels(scene, COUNT),
    drawLights = signals(scene);
  const cars = Array.from({ length: COUNT }, (_, i) => ({ id: i, e: null, v: 0, plan: [] }));
  let origin = { x: -1e4, z: -1e4 },
    local = [],
    lights = [],
    rng = mulberry(2731);
  const owners = new Map();
  function reset() {
    owners.clear();
    rng = mulberry(2731);
    origin = { x: -1e4, z: -1e4 };
    for (const c of cars) {
      c.e = null;
      c.plan = [];
      c.v = 0;
      c.hold = 0;
      c.junction = null;
    }
  }
  // Preserve the graph direction at every fork and plan far enough ahead
  // to brake for a light even when the last OSM segment is only a metre.
  function choose(e, a, b) {
    let total = 0;
    const choices = [];
    for (const edge of b.out) {
      const n = other(edge, b);
      if (n === a || edge === e) continue;
      const cos = Math.cos(angle(b, n) - angle(a, b));
      if (cos < -0.77 && !e.round) continue;
      const weight =
        (0.25 + Math.max(0, cos) * 1.5 + (edge.kind <= e.kind ? 0.3 : 0)) * (edge.kind === 9 ? 0.15 : 1);
      total += weight;
      choices.push({ e: edge, a: b, b: n, weight });
    }
    let pick = total * rng();
    for (const q of choices) {
      pick -= q.weight;
      if (pick <= 0) return q;
    }
    return choices.at(-1);
  }
  function prepare(c) {
    if (c.plan[0] && c.plan[0].a !== c.b) c.plan = [];
    let d = c.e.len - c.u,
      q = c;
    const reach = Math.max(42, (c.v * c.v) / 6 + 18);
    let target = Math.min((c.e.limit / 3.6) * c.ability, c.length > 6 ? 23 : 36);
    let stop = Infinity,
      junction = null;
    for (let i = 0; d < reach && i < 32; i++) {
      if (q.b.light && red(q.b, now)) {
        stop = d;
        break;
      }
      let next = c.plan[i];
      if (!next) {
        next = choose(q.e, q.a, q.b);
        if (!next) break;
        c.plan.push(next);
      }
      if (!junction && q.b.degree > 2) {
        const entry = next.e.round && !q.e.round;
        junction = {
          node: q.b,
          incoming: q.e,
          from: q.a,
          after: next.e,
          entry,
          d,
          priority: q.e.round ? -3 : entry || q.b.give ? 12 : q.e.kind,
        };
      }
      const turn = Math.abs(signed(angle(next.a, next.b) - angle(q.a, q.b)));
      const limit = Math.min(
        (next.e.limit / 3.6) * c.ability,
        next.e.round ? 6.6 : turn > 1.08 ? 4.7 : turn > 0.48 ? 8.6 : Infinity,
      );
      target = Math.min(target, Math.sqrt(limit * limit + Math.max(0, d - 2) * 6));
      d += next.e.len;
      q = next;
    }
    c.stop = stop;
    c.target = target;
    c.junction = junction;
  }
  function position(c, dt) {
    const { e, a, b, u } = c;
    const h = angle(a, b),
      dx = Math.cos(h),
      dz = Math.sin(h);
    const lat = lane(e, c.passing);
    const before = c.previous || e,
      after = c.plan[0]?.e || e;
    const left = lane(before, c.passing),
      right = lane(after, c.passing);
    const f = Math.min(e.len * 0.5, 5);
    const offset =
      u < f ? mix((left + lat) / 2, lat, u / f) : mix((right + lat) / 2, lat, clamp((e.len - u) / f));
    // Blend the road normals near a turn. In particular keep the left
    // and right lane centres continuous at a bend in a two-way street.
    const normal = (a, b) => [-Math.sin(angle(a, b)), Math.cos(angle(a, b))];
    let nx = -dz,
      nz = dx;
    if (c.previous && u < f) {
      const [x, z] = normal(other(before, a), a),
        k = (1 - u / f) * 0.5;
      nx = mix(nx, x, k);
      nz = mix(nz, z, k);
    } else if (c.plan[0] && e.len - u < f) {
      const [x, z] = normal(b, c.plan[0].b),
        k = (1 - (e.len - u) / f) * 0.5;
      nx = mix(nx, x, k);
      nz = mix(nz, z, k);
    }
    c.x = a.x + dx * u + nx * offset;
    c.z = a.z + dz * u + nz * offset;
    c.y = mix(a.y, b.y, u / e.len);
    const next = c.plan[0],
      turn = next ? signed(angle(b, next.b) - h) : 0;
    const aim = h + turn * 0.47 * clamp(1 - (e.len - u) / Math.min(5, e.len));
    c.pitch = grade(a, b, e.len);
    c.h = dt && Number.isFinite(c.h) ? c.h + signed(aim - c.h) * Math.min(1, dt * 11) : aim;
  }
  function spawn(c, player) {
    c.e = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const e = local[Math.floor(rng() * local.length)];
      if (!e || e.len < 4 || e.kind === 9 || e.round) continue;
      const a = e.one || rng() < 0.5 ? e.a : e.b,
        b = other(e, a),
        u = rng() * e.len;
      const type = pickType(rng, e.kind),
        spec = SPEC[type];
      if (spec.W > e.w || e.len < spec.L || (e.w < 2.8 && spec.L > 5)) continue;
      if (b.light && e.len - u < spec.L + 2) continue;
      Object.assign(c, {
        e,
        a,
        b,
        u,
        type,
        width: spec.W,
        length: spec.L,
        previous: null,
        hold: 0,
        plan: [],
        passing: e.kind === 0 && rng() < 0.18,
        ability: 0.74 + rng() * 0.18,
        paint: pool.paint(type, rng),
        v: 0,
        wait: 0,
        reason: '',
        junction: null,
      });
      position(c, 0);
      const dist = distance(player, c);
      if (dist > 320 || dist < 52 || cars.some((q) => q !== c && q.e && distance(c, q) < 14)) {
        c.e = null;
        continue;
      }
      c.v = Math.min(8, e.limit / 5.6, (e.len - u) * 0.55);
      return;
    }
  }
  // A vehicle already on the circle always goes first. At a junction,
  // explicit give-way, road class and then arrival order decide priority.
  function yields(c, j, player) {
    if (!j || j.d > Math.max(24, c.v * 2.7) || j.incoming.round) return false;
    const n = j.node,
      h = angle(j.from, n);
    const owner = owners.get(n);
    if (owner && owner.car !== c && owner.until > now) return true;
    const playerDist = distance(n, player);
    if (Math.abs(player.y - n.y) < 2.8 && playerDist < Math.max(8, Math.abs(player.speed) * 1.65)) {
      const q = world.near(player.x, player.z, player.y);
      const approaching = (n.x - player.x) * player.vx + (n.z - player.z) * player.vz > 0;
      if (
        q &&
        q.e !== j.incoming &&
        (playerDist < 4.2 || (approaching && (q.e.round || q.e.kind <= j.priority)))
      )
        return true;
    }
    for (const q of cars) {
      if (!q.e || q === c || Math.abs(q.y - n.y) > 2.8) continue;
      const d = distance(n, q);
      if (d > Math.max(25, q.v * 3)) continue;
      if (
        j.entry &&
        q.e.round &&
        (d < 6 ||
          (d < Math.max(8, q.v * 2.65) && (n.x - q.x) * Math.cos(q.h) + (n.z - q.z) * Math.sin(q.h) > 0))
      )
        return true;
      if (q.e === j.incoming) continue;
      if (d < 1.6 + q.length * 0.45 && q.v > 0) return true;
      const k = q.junction;
      if (!k || k.node !== n || k.d > Math.max(q.v * 2.8, 14)) continue;
      if (Math.cos(angle(k.from, n) - h) > 0.8) continue;
      if (
        k.priority < j.priority ||
        (k.priority === j.priority && (k.d < j.d - 0.1 || (Math.abs(k.d - j.d) <= 0.1 && q.id < c.id)))
      )
        return true;
    }
    if (j.d < c.length * 0.5 + 4 && (!owner || owner.until <= now))
      owners.set(n, { car: c, until: now + 1.7 });
    return false;
  }
  let now = 0;
  function move(player, dt, t) {
    now = t;
    if (distance(origin, player) > 58) {
      origin = { x: player.x, z: player.z };
      local = world.area(player.x, player.z, 270);
      lights = [...new Set(local.flatMap((e) => [e.a, e.b]).filter((n) => n.light))].sort(
        (a, b) => distance(a, player) - distance(b, player),
      );
    }
    for (const [n, o] of owners) if (o.until < now) owners.delete(n);
    for (const c of cars) {
      if (!c.e || distance(c, player) > 355) spawn(c, player);
      if (!c.e) continue;
      if (!c.type)
        Object.assign(c, {
          width: 1.8,
          length: 4.25,
          type: 'hatch',
          paint: [0.8, 0.7, 0.5],
          ability: 0.86,
          hold: 0,
          plan: [],
          wait: 0,
        });
      prepare(c);
      position(c, dt);
    }
    for (const c of cars) {
      if (!c.e) continue;
      let target = c.target,
        free = c.stop - c.length * 0.5 - 0.7;
      let reason = c.stop < Infinity ? 'red' : '';
      const j = c.junction;
      if (yields(c, j, player)) {
        free = Math.min(free, j.d - c.length * 0.5 - Math.max(2, j.node.w * 0.8));
        reason = j.entry ? 'roundabout' : 'junction';
      }
      const dx = Math.cos(c.h),
        dz = Math.sin(c.h);
      // Keep a following gap to the vehicle in this lane. Vertical
      // separation excludes cars on an overpass or inside a tunnel.
      for (let i = 0; i <= cars.length; i++) {
        const q = cars[i] || player;
        if (q === c || (q !== player && !q.e) || Math.abs(c.y - q.y) > 2.5) continue;
        const x = q.x - c.x,
          z = q.z - c.z,
          along = x * dx + z * dz;
        if (along < 0.1 || along > Math.max(18, 3 * c.v)) continue;
        if (Math.abs(x * dz - z * dx) > (c.width + (q.width || 1.86)) * 0.5 + 0.15) continue;
        const facing = Math.cos(c.h - (q.h ?? q.heading));
        if (facing < -0.6 && along > 10) continue;
        const gap = along - (c.length + (q.length || 4.4)) * 0.5 - 1.15;
        const rate = Math.max(0, facing * (q === player ? q.speed : q.v));
        const pace = Math.max(0, Math.min(rate + gap * 0.63, Math.sqrt(rate * rate + Math.max(0, gap) * 7)));
        if (pace < target) {
          target = pace;
          reason = 'queue';
        }
        if (rate < 0.2) free = Math.min(free, gap < 0.85 ? 0 : gap - 0.5);
      }
      if (transport) {
        const tram = transport.sim.collide(c.x + dx * (c.length / 2 + 4), c.z + dz * (c.length / 2 + 4), 2);
        if (tram && Math.abs(c.y - transport.railGround(tram.qx, tram.qz, tram.tx, tram.tz)) < 2.7) {
          free = 0;
          reason = 'tram';
        }
      }
      if (free < Infinity) target = Math.min(target, Math.sqrt(7 * Math.max(0, free)));
      c.hold = Math.max(0, c.hold - dt);
      if (c.hold > 0) target = 0;
      c.v = Math.max(0, c.v + Math.max(-8.5 * dt, Math.min(2.6 * dt, target - c.v)));
      if (free <= 0.03) c.v = 0;
      c.wait = c.v < 0.1 ? c.wait + dt : 0;
      c.reason = reason;
      c.u += Math.min(c.v * dt, Math.max(0, free));
      for (let i = 0; i < 6 && c.e && c.u >= c.e.len; i++) {
        const q = c.plan.shift();
        if (!q) {
          c.e = null;
          break;
        }
        c.u -= c.e.len;
        c.previous = c.e;
        c.e = q.e;
        c.a = q.a;
        c.b = q.b;
      }
      if (c.e) position(c, dt);
    }
  }
  function collide(x, z, radius, y) {
    for (const c of cars) {
      if (!c.e || Math.abs(c.y - y) > 2.35 || Math.abs(x - c.x) + Math.abs(z - c.z) > 13) continue;
      const dx = Math.cos(c.h),
        dz = Math.sin(c.h),
        half = (c.length - c.width) * 0.5;
      const hit = contact(
        x,
        z,
        radius,
        c.x - dx * half,
        c.z - dz * half,
        c.x + dx * half,
        c.z + dz * half,
        c.width * 0.5,
      );
      if (hit) return { ...hit, type: 'traffic', vehicle: c, vx: c.v * dx, vz: c.v * dz };
    }
    return null;
  }
  function draw(t) {
    drawLights(lights, t);
    pool.draw(cars);
  }
  function update(player, dt, t) {
    move(player, dt, t);
    draw(t);
  }
  return {
    move,
    draw,
    reset,
    update,
    cars,
    collide,
    yields,
    pool,
    get lights() {
      return lights;
    },
  };
}
