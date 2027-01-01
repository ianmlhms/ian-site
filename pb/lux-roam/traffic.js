import { roadHeight, gradeAt } from './profiles.js';
import { other, angle, distance, mix, clamp } from './world.js';
import { mulberry, SPEC, pickType, trafficModels } from './motor-pool.js';
import { contact } from './collisions.js';
import { laneLayout, stopLine, controls } from './markings.js';
import { frame, vergePoint } from './streets.js';
import { BUS_LINES } from './bus-lines.js';
import { cityBuses, DWELL } from './city-buses.js';
import { busView } from './bus-view.js';

const T = THREE;
const COUNT = 18,
  POSTS = 42;
export function signal(n, t) {
  if (!n.light) return null;
  const phase = (t + (n.cycle ?? n.i % 9)) % 24;
  return phase < 10 ? 'red' : phase < 21 ? 'green' : 'amber';
}
// Two vehicles only pass on a narrow two-way road if one uses the verge.
const NARROW = 2.9, // m from the middle to the edge
  MEETING = 60, // m
  LANE = 2.35, // m from the middle to the edge, below it cars rarely turn in
  VERGE = 0.45,
  MEETING_SPEED = 7;
// Nose to nose with the player, or across the player's bonnet, a car waits
// this long (s). Then it backs off and drives around where the road is wide
// enough. Otherwise it leaves room and, if nothing moves, backs out of sight.
const PATIENCE = 5,
  STALLED = 2.5, // the same for a car that somebody left on the road (`stalled`, the city game)
  SWING = 4.5, // m it stops further away from it, to get round without backing up
  SQUEEZE = 0.32, // m to a car without anybody in it
  KERB = 1.3, // m on the pavement to get past it
  BONNET = 7, // m between the middles of the two cars
  HARD = 8.5, // m/s², no car stops faster for somebody who steps in front of it
  SIGHT = 30, // m, a car that has made room waits for a player this close
  BACK_OFF = 8, // m
  BACK_SPEED = 2.6,
  ROUND_SPEED = 3.2,
  ELBOW = 0.35; // m between the two cars while passing
const ROUTE = 60; // m a car looks ahead along its route
const LOST = 30; // s without moving, then a car nobody sees starts again elsewhere
// On the same level, not on a bridge above. On a steep road `e` the height
// changes with the distance.
function level(p, q, e, spare = 2.8) {
  const grade = e ? Math.abs(e.b.y - e.a.y) / e.len : 0;
  return Math.abs(p.y - q.y) < spare + 1.3 * grade * distance(p, q);
}
// Where the player cannot see a car come or go.
function unseen(c, player) {
  const ahead = (c.x - player.x) * Math.cos(player.heading) + (c.z - player.z) * Math.sin(player.heading),
    dist = distance(c, player);
  return dist > (c.bus ? 290 : 150) || ahead < -14 || (dist > 30 && ahead < dist * 0.4);
}
const GRIP = 4.5, // m/s2 sideways in a bend
  BEND = 10; // m: a kink between shorter pieces counts as spread over this length
// A lane for one car: the other one pulls out onto the grass, far enough
// for the player to stay on the road where that is just as wide as a car.
const SINGLE = 1.6; // m from the middle to the edge
const verge = (e) => Math.max(VERGE, (e.w < SINGLE ? 3.2 : 2.5) - e.w);
const signed = (h) => Math.atan2(Math.sin(h), Math.cos(h));

const laneOffsets = new WeakMap();

// The rightmost through lane, clear of the motorway hard shoulder. Vehicles
// on a one-lane two-way road leave room for meeting traffic where possible.
export function lane(e, passing = false) {
  if (!e.one) return Math.max(0, Math.min(e.w - 1.08, e.lanes >= 4 ? e.w * 0.68 : e.w * 0.415));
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
  // Some OSM lane counts include a reserved tram or bus lane.
  return Math.min(offsets[passing ? 1 : 0], e.tramEdge ?? Infinity);
}

// A divided road tapers into the two-way lanes at the shared node.
export function laneAt(e, n, passing = false) {
  return (n === e.a ? e.flareA : e.flareB) ? 1.53 : lane(e, passing);
}

// How far before the junction a car has to wait. At a sharp fork the roads
// overlap for many metres, so it stops where its nose is clear of the other one.
const MAX_WAIT = 20;
export function waitLine(n, from, incoming) {
  let line = Math.max(2.5, n.w + 1.15);
  if (incoming.kind <= 1) return line;
  const back = angle(n, from);
  for (const q of new Set([n.first, n.second, ...n.out])) {
    if (!q || q === incoming || q.kind > incoming.kind) continue;
    const turn = signed(angle(n, other(q, n)) - back),
      cos = Math.cos(turn),
      sin = Math.abs(Math.sin(turn));
    if (cos < 0.5 || sin < 0.1) continue;
    // Seen from the junction, the lane of an arriving car is on the left.
    const side = 0.95 + (turn < 0 ? 1 : -1) * laneAt(incoming, n);
    line = Math.max(line, Math.min(MAX_WAIT, (q.w + 0.6 + side * cos) / sin));
  }
  return line;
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
    AMBER = new T.Color('#ffb217'),
    GREEN = new T.Color('#33fa88'),
    matrix = new T.Matrix4();
  return (lights, t) => {
    const n = Math.min(POSTS, lights.length);
    posts.count = heads.count = lenses.count = n;
    for (let i = 0; i < n; i++) {
      const a = lights[i],
        e = a.postEdge,
        forward = e.b === a,
        h = e.h + (forward ? 0 : Math.PI),
        phase = signal(a, t);
      const [x, z] = a.post;
      posts.setMatrixAt(i, matrix.makeTranslation(x, a.y + 1.7, z));
      heads.setMatrixAt(i, matrix.makeRotationY(-h).setPosition(x, a.y + 3.38, z));
      lenses.setMatrixAt(
        i,
        matrix
          .makeRotationY(-h)
          .scale(new T.Vector3(1.86, 1, 1))
          .setPosition(x, a.y + (phase === 'red' ? 3.77 : phase === 'amber' ? 3.38 : 3), z),
      );
      lenses.setColorAt(i, phase === 'red' ? RED : phase === 'amber' ? AMBER : GREEN);
    }
    posts.instanceMatrix.needsUpdate =
      heads.instanceMatrix.needsUpdate =
      lenses.instanceMatrix.needsUpdate =
        true;
    if (n) lenses.instanceColor.needsUpdate = true;
  };
}

// A road that ends within a few car lengths: whoever drives in stands there
// and holds up the next one on the main road.
const STUB = 60; // m
function isStub(e, n) {
  let metres = e.len;
  for (; n.degree === 2 && metres < STUB; metres += e.len) {
    e = n.first === e ? n.second : n.first;
    n = other(e, n);
  }
  return n.degree === 1 && metres < STUB;
}
export function traffic(scene, world, transport, env = { uniforms: {} }, lines = BUS_LINES) {
  const { uniforms } = env;
  const pool = trafficModels(scene, COUNT, uniforms, 0.45),
    drawLights = signals(scene);
  const others = Array.from({ length: COUNT }, (_, i) => ({ id: i, e: null, v: 0, hold: 0, plan: [] })),
    buses = cityBuses(world, lines).map((bus, i) => ({ id: COUNT + i, e: null, v: 0, hold: 0, plan: [], bus })),
    drawBuses = busView(scene, env, buses),
    cars = [...others, ...buses];
  let origin = { x: -1e4, z: -1e4 },
    local = [],
    lights = [],
    rng = mulberry(2731),
    settling = 1; // s in which cars may appear anywhere, at the start
  const owners = new Map();
  function reset() {
    owners.clear();
    rng = mulberry(2731);
    settling = 1;
    origin = { x: -1e4, z: -1e4 };
    for (const c of cars) {
      if (c.stalled) continue;
      c.e = null;
      c.plan = [];
      c.v = 0;
      c.hold = 0;
      c.aside = 0;
      c.back = 0;
      c.wait = 0;
      c.yielded = false;
      c.behind = null;
      c.previous = null;
      c.round = false;
      c.passing = false;
      c.yaw = 0;
      c.seen = null;
      c.steer = 0;
      c.spin = 0;
      c.halt = Infinity;
      c.junction = null;
      c.bus?.reset();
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
        (0.25 + Math.max(0, cos) * 1.5 + (edge.kind <= e.kind ? 0.3 : 0)) * (edge.kind === 9 ? 0.15 : 1) * (isStub(edge, n) ? 0 : n.degree === 1 || (edge.w < LANE && !edge.one) ? 0.05 : 1);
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
    const reach = Math.max(c.e.kind <= 1 ? 125 : 42, (c.v * c.v) / 6 + 18);
    let target = Math.min((c.e.limit / 3.6) * c.ability, c.length > 6 ? 23 : 36);
    let stop = Infinity,
      junction = null;
    if (c.bus) c.halt = c.bus.toStop(c.u, reach);
    for (let i = 0; d < reach && i < 32; i++) {
      if (controls(q.b, q.e)) {
        const phase = signal(q.b, now);
        const line = d - stopLine(q.b, q.e);
        const space = line - c.length / 2 - 0.7;
        // Brake on amber if there is still room. Once across the bar,
        // clear the crossing even if the light changes behind the car.
        if (line > 0 && (phase === 'red' || (phase === 'amber' && c.v ** 2 <= 10 * Math.max(0, space) + 1))) {
          stop = line;
          break;
        }
      }
      let next = c.plan[i];
      if (!next) {
        next = c.bus ? c.bus.road(i + 1) : choose(q.e, q.a, q.b);
        if (!next) {
          // The end of the road: park there.
          stop = d;
          break;
        }
        c.plan.push(next);
      }
      if (!junction && q.b.degree > 2) {
        const entry = next.e.round && !q.e.round;
        junction = {
          node: q.b,
          incoming: q.e,
          from: q.a,
          after: next.e,
          exit: next.b,
          entry,
          line: next.e.round ? Math.max(2.5, q.b.w + 1.15) : waitLine(q.b, q.a, q.e),
          d,
          priority: q.e.round ? -3 : entry || q.b.give ? 12 : q.e.kind,
        };
      }
      const turn = Math.abs(signed(angle(next.a, next.b) - angle(q.a, q.b)));
      const limit = Math.min(
        (next.e.limit / 3.6) * c.ability,
        next.e.round ? 6.6 : turn > 1.08 ? 4.7 : turn > 0.48 ? 8.6 : Infinity,
        // A bend of the map is many short pieces with a small turn each.
        Math.sqrt((GRIP * Math.max(BEND, (q.e.len + next.e.len) / 2)) / Math.max(turn, 0.01)),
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
    const start = laneAt(e, a, c.passing),
      end = laneAt(e, b, c.passing);
    const aside = c.aside || 0,
      lat = mix(start, end, u / e.len) + aside;
    const before = c.previous || e,
      after = c.plan[0]?.e || e;
    const left = laneAt(before, a, c.passing),
      right = laneAt(after, b, c.passing);
    const f = Math.min(e.len * 0.5, 5);
    const offset =
      u < f
        ? mix((left + start) / 2 + aside, lat, u / f)
        : mix((right + end) / 2 + aside, lat, clamp((e.len - u) / f));
    // Mitre the offset lines as well as turning the body. Averaging
    // normals alone pulls both lanes into the same point on a sharp bend.
    let nx = -dz,
      nz = dx;
    if ((c.previous && u < f) || (c.plan[0] && e.len - u < f)) {
      const joining = u < f;
      const bearing = joining ? angle(other(before, a), a) : angle(b, c.plan[0].b);
      const k = 1 - (joining ? u : e.len - u) / f;
      const m = 1 / Math.max(0.94, 1 + Math.cos(bearing - h));
      nx = mix(nx, (nx - Math.sin(bearing)) * m, k);
      nz = mix(nz, (nz + Math.cos(bearing)) * m, k);
    }
    c.x = a.x + dx * u + nx * offset;
    c.z = a.z + dz * u + nz * offset;
    const t = e.a === a ? u / e.len : 1 - u / e.len;
    c.y = roadHeight(e, t);
    const next = c.plan[0],
      turn = next ? signed(angle(b, next.b) - h) : 0;
    const aim = h + (c.yaw || 0) + turn * 0.47 * clamp(1 - (e.len - u) / Math.min(5, e.len));
    c.pitch = Math.atan(gradeAt(e, t)) * (e.a === a ? 1 : -1);
    c.h = dt && Number.isFinite(c.h) ? c.h + signed(aim - c.h) * Math.min(1, dt * 11) : aim;
  }
  function spawn(c, player) {
    c.e = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const e = local[Math.floor(rng() * local.length)];
      if (!e || e.len < 6 || e.kind === 9 || e.round || (e.w < LANE && !e.one)) continue;
      const a = e.one || rng() < 0.5 ? e.a : e.b,
        b = other(e, a),
        u = rng() * e.len;
      const type = pickType(rng, e.kind),
        spec = SPEC[type];
      if (spec.W > e.w || e.len < spec.L || (e.w < 2.8 && spec.L > 5)) continue;
      if (spec.L > 7 && !e.one && e.w < 4.2) continue;
      if (((b.light || b.degree > 2) && e.len - u < spec.L + 3) || (a.degree > 2 && u < spec.L + 1)) continue;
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
        aside: 0,
        back: 0,
        round: false,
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
      if (
        dist > 320 ||
        dist < Math.max(75, Math.abs(player.speed) * 3.2) ||
        (settling <= 0 && !unseen(c, player)) ||
        // Lanes are quiet: a row of cars there leaves no way past.
        cars.some((q) => q !== c && q.e && distance(c, q) < (e.w <= NARROW && !e.one ? 110 : 23))
      ) {
        c.e = null;
        continue;
      }
      c.v =
        e.kind === 0 && e.limit >= 90
          ? Math.min(e.limit / 4.7, c.length > 6 ? 20 : 28)
          : Math.min(9, e.limit / 5.6, (e.len - u) * 0.55);
      return;
    }
  }
  function drop(c) {
    if (c.bus) c.bus.u = c.u;
    c.e = null;
  }
  // A city bus runs on along its line while nobody is near, and joins the traffic
  // where the player does not see it come.
  function board(c, player, dt) {
    const { bus } = c;
    if (c.e) drop(c);
    if (!buses.some((q) => q !== c && q.bus.line === bus.line && bus.behind(q.bus))) bus.roll(dt);
    const { e, a, b } = bus.road(0);
    if (Math.abs(a.x - player.x) > 550 || Math.abs(a.z - player.z) > 550) return;
    Object.assign(c, { e, a, b, u: bus.u, v: 0, plan: [], previous: bus.road(-1).e, aside: 0, yaw: 0, h: NaN });
    position(c, 0);
    const dist = distance(player, c);
    if (
      dist > 320 ||
      dist < Math.max(60, Math.abs(player.speed) * 3.2) ||
      (settling <= 0 && !unseen(c, player)) ||
      cars.some((q) => q !== c && q.e && distance(c, q) < 23)
    ) {
      c.e = null;
      return;
    }
    Object.assign(c, { type: 'avl', width: SPEC.avl.W, length: SPEC.avl.L, ability: 0.86, v: Math.min(8, e.limit / 5.6) });
    Object.assign(c, { hold: 0, back: 0, round: false, passing: false, wait: 0, reason: '', junction: null, yielded: false });
  }
  // A vehicle already on the circle always goes first. At a junction,
  // explicit give-way, road class and then arrival order decide priority.
  function yields(c, j, player, playerRoad) {
    if (!j || j.d > Math.max(24, j.line + 12, c.v * 2.7) || j.incoming.round) return false;
    const n = j.node,
      h = angle(j.from, n);
    const owner = owners.get(n);
    // Do not stop a car already straddling the junction. A following
    // vehicle cannot reserve the intersection ahead of it.
    if (j.d < c.length * 0.5 + Math.max(0.7, j.line - 3)) return false;
    // On a turn the queue on the exit road can be behind the driver's
    // shoulder. Leave room for the full car before entering the junction.
    const exitHeading = angle(n, j.exit);
    if (Math.cos(exitHeading - h) < 0.88) {
      const dx = Math.cos(exitHeading),
        dz = Math.sin(exitHeading),
        offset = laneAt(j.after, n, c.passing);
      for (let i = 0; i <= cars.length; i++) {
        const q = cars[i] || player;
        if (q === c || (q === player ? playerRoad : q.e) !== j.after || (q.v ?? q.speed) > 2.5) continue;
        if (Math.cos((q.h ?? q.heading) - exitHeading) < 0.65) continue;
        const x = q.x - n.x,
          z = q.z - n.z,
          along = x * dx + z * dz;
        if (along < -1 || along > c.length + (q.length || 4.4) * 0.5 + 2.2) continue;
        if (Math.abs(z * dx - x * dz - offset) < (c.width + (q.width || 1.86)) * 0.5 + 0.2) return true;
      }
    }
    // At a wide junction the turning car reaches a lane several metres
    // before its graph node. Let an approaching driver clear that lane
    // even if another vehicle previously reserved the same turn.
    if (
      playerRoad &&
      playerRoad !== j.incoming &&
      level(player, n, playerRoad) &&
      player.speed > 1 &&
      Math.cos(h - player.heading) < 0.6 &&
      Math.cos(exitHeading - player.heading) > 0.72
    ) {
      const x = n.x - player.x,
        z = n.z - player.z;
      const along = x * Math.cos(player.heading) + z * Math.sin(player.heading);
      const lateral = z * Math.cos(player.heading) - x * Math.sin(player.heading);
      const time = 2.3 + Math.min(1.3, (n.w + c.length * 0.4) / 6);
      if (Math.abs(lateral) < j.after.w + 1 && along > -1 && along < 4 + time * player.speed) return true;
    }
    // A car held up behind another one gives up its turn. Otherwise the two
    // can wait for each other on a slip road for good.
    const heldUp = (q) => q.hold > 0 || (q.wait > 2 && q.reason === 'queue');
    if (owner && owner.until > now && !heldUp(owner.car))
      return owner.car !== c && owner.incoming !== j.incoming;
    const playerDist = distance(n, player);
    // A left turn crosses the lane of an oncoming player and takes longer.
    const across = signed(exitHeading - h) < -0.48 && Math.cos(player.heading - h) < -0.6;
    const watch = across ? Math.max(20, player.speed * 2.8) : Math.max(8, Math.abs(player.speed) * 1.65);
    if (!player.foot && playerDist < watch && level(player, n, playerRoad)) {
      const q = world.near(player.x, player.z, player.y);
      const approaching = (n.x - player.x) * player.vx + (n.z - player.z) * player.vz > 0;
      if (
        q &&
        q.e !== j.incoming &&
        // A player who just stands there does not hold up everybody.
        ((playerDist < 4.2 && (player.speed > 0.5 || c.wait < 3)) || (approaching && (q.e.round || q.e.kind <= j.priority)))
      )
        return true;
    }
    for (const q of cars) {
      if (!q.e || q === c || !level(q, n, q.e)) continue;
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
      if (d < 1.6 + q.length * 0.45 && (q.hold > 0 || (q.v > 0 && !heldUp(q)))) return true;
      if (heldUp(q)) continue;
      const k = q.junction;
      if (!k || k.node !== n || k.d > Math.max(q.v * 2.8, 14)) continue;
      if (Math.cos(angle(k.from, n) - h) > 0.8) continue;
      if (
        k.priority < j.priority ||
        (k.priority === j.priority && (k.d < j.d - 0.1 || (Math.abs(k.d - j.d) <= 0.1 && q.id < c.id)))
      )
        return true;
    }
    if (j.d < c.length * 0.5 + Math.max(4, j.line + 1) && !heldUp(c) && (!owner || owner.until <= now || heldUp(owner.car)))
      owners.set(n, { car: c, incoming: j.incoming, until: now + 1.7 });
    return false;
  }
  // Metres along the road to a vehicle on the way of this car. In a bend it is
  // not in front of the bonnet. Infinity if it is elsewhere.
  function onRoute(c, { e, a, u }, oncoming = false) {
    let d = -c.u,
      q = c;
    for (let i = 0; q && d < ROUTE; i++) {
      if (q.e === e) return (q.a === a) === oncoming ? Infinity : d + (oncoming ? e.len - u : u);
      d += q.e.len;
      q = c.plan[i];
    }
    return Infinity;
  }
  // Where the player is on a road, seen in the direction of travel.
  function placeOf(player, { e, t }) {
    const forward = Math.cos(player.heading - e.h) > 0,
      side = (player.z - e.a.z) * Math.cos(e.h) - (player.x - e.a.x) * Math.sin(e.h);
    return forward ? { e, a: e.a, u: t * e.len, side } : { e, a: e.b, u: (1 - t) * e.len, side: -side };
  }
  function meeting(c, player, playerPlace) {
    if (c.e.one || c.e.w > NARROW) return false;
    const dx = Math.cos(c.h),
      dz = Math.sin(c.h);
    return [player, ...cars].some((q) => {
      if (q === c || (q !== player && !q.e) || q.foot || q.stalled) return false;
      const place = q === player ? playerPlace : q;
      if (place && Math.abs(onRoute(c, place, true)) < MEETING) return true;
      if (!level(q, c, c.e, 4)) return false;
      const x = q.x - c.x,
        z = q.z - c.z,
        along = x * dx + z * dz;
      return (
        along > -6 && along < MEETING && Math.abs(z * dx - x * dz) < 9 && Math.cos((q.h ?? q.heading) - c.h) < -0.4
      );
    });
  }
  function blocks(c, player, reach = BONNET) {
    const same = Math.cos(c.h - player.heading),
      ahead = (c.x - player.x) * Math.cos(player.heading) + (c.z - player.z) * Math.sin(player.heading);
    return ahead > -2 && (same < -0.3 || (same < 0.5 && ahead > 0 && distance(c, player) < reach));
  }
  // The road a car came from, or the straightest one that leads here.
  function cameFrom({ previous, e, a, b, bus }) {
    if (bus) return bus.road(-1).e;
    if (previous) return previous;
    const h = angle(a, b);
    let best = 0.3,
      found = null;
    for (const q of [a.first, a.second, ...a.out]) {
      if (!q || q === e || (q.one && q.b !== a)) continue;
      const cos = Math.cos(angle(other(q, a), a) - h);
      if (cos > best) {
        best = cos;
        found = q;
      }
    }
    return found;
  }
  // Drive backwards along the lane. A car behind has to back off as well.
  function reverse(c, player, dt) {
    const dx = Math.cos(c.h),
      dz = Math.sin(c.h);
    let room = Infinity;
    for (let i = 0; i <= cars.length; i++) {
      const q = cars[i] || player;
      if (q === c || (q !== player && !q.e) || Math.abs(q.y - c.y) > 2.5) continue;
      const along = (c.x - q.x) * dx + (c.z - q.z) * dz,
        side = Math.abs((q.z - c.z) * dx - (q.x - c.x) * dz);
      if (along < 0 || along > 25 || side > (c.width + (q.width || 1.86)) / 2 + 0.2) continue;
      const gap = along - (c.length + (q.length || 4.4)) / 2 - 1;
      if (q !== player && gap < 1 && q.v < 0.3 && Math.cos(q.h - c.h) > 0.5) q.back = Math.max(q.back || 0, Math.min(c.back, BACK_OFF));
      room = Math.min(room, gap);
    }
    const speed = Math.min(BACK_SPEED, Math.sqrt(4 * c.back), Math.sqrt(3 * Math.max(0, room)));
    c.v = Math.max(-speed, Math.min(0, c.v) - 1.8 * dt);
    c.u += c.v * dt;
    c.back = Math.max(0, c.back + c.v * dt);
    c.reason = 'back';
    c.behind = null;
    if (c.back < 0.05) c.back = c.v = 0;
    if (c.u >= 0) return;
    const e = cameFrom(c);
    if (!e) {
      c.u = c.back = c.v = 0;
      return;
    }
    c.plan.unshift({ e: c.e, a: c.a, b: c.b });
    c.bus?.step(-1);
    c.b = c.a;
    c.a = other(e, c.b);
    c.e = e;
    c.u = Math.max(0, e.len + c.u);
    c.previous = null;
    c.previous = cameFrom(c);
  }
  // Where a car fits past the player, as metres beside its own lane.
  function detour(c, player) {
    const { a, b, e } = c,
      h = angle(a, b),
      dx = Math.cos(h),
      dz = Math.sin(h),
      turn = (player.h ?? player.heading) - h;
    // A left car further along the route counts on its own piece of road: this one may bend before it.
    const beside = player.stalled && player.e !== e && Math.cos(player.h - h) > 0.5 ? player.side : (player.z - a.z) * dx - (player.x - a.x) * dz,
      need = (c.width + 1.86 * Math.abs(Math.cos(turn)) + 4.4 * Math.abs(Math.sin(turn))) / 2 + (player.stalled ? SQUEEZE : ELBOW),
      most = e.w + verge(e) + (player.stalled ? KERB : 0) - c.width / 2,
      own = lane(e, c.passing);
    const shift = [beside + need, beside - need]
      .filter((q) => Math.abs(q) <= most)
      .map((q) => q - own)
      // Past a left car on the left, over the pavement only where that is the only way.
      .sort((p, q) => (player.stalled ? p - q : Math.abs(p) - Math.abs(q)))[0];
    if (shift === undefined) return null;
    const oncoming = cars.some((q) => {
      if (!q.e || q === c || Math.cos(q.h - h) > 0 || !level(q, c, e, 2.5)) return false;
      const along = (q.x - c.x) * dx + (q.z - c.z) * dz,
        side = q.stalled && q.e !== e ? -q.side : (q.z - a.z) * dx - (q.x - a.x) * dz;
      return along > -4 && along < 45 && Math.abs(side - own - shift) < (c.width + q.width) / 2 + (q.stalled ? 0.05 : ELBOW);
    });
    return oncoming ? null : shift;
  }
  // Metres a car may still roll for somebody on foot who is in front of it or about to step there.
  function footGap(c, player, dx, dz) {
    const x = player.x - c.x,
      z = player.z - c.z,
      along = x * dx + z * dz;
    if (along < 0.2 || along > 8 + 2.6 * c.v || !level(player, c, c.e, 1.6)) return Infinity;
    const side = z * dx - x * dz,
      reach = c.width / 2 + 0.7,
      soon = side + (player.vz * dx - player.vx * dz) * Math.min(1.7, along / Math.max(c.v, 2));
    return Math.abs(side) < reach || Math.abs(soon) < reach || soon * side < 0 ? Math.max((c.v * c.v) / (2 * HARD), along - c.length / 2 - 1.6) : Infinity;
  }
  // Decide what a car does that the player has kept waiting.
  function standoff(c, player) {
    const shift = detour(c, player);
    if (shift !== null) {
      c.round = player;
      c.back = player.stalled && distance(c, player) > (c.length + player.length) / 2 + SWING ? 0 : BACK_OFF;
    } else c.back = c.yielded ? 400 : BACK_OFF;
    c.yielded = shift === null;
    c.wait = 0;
  }
  let now = 0;
  function move(player, dt, t) {
    now = t;
    settling -= dt;
    if (distance(origin, player) > 58) {
      origin = { x: player.x, z: player.z };
      local = world.area(player.x, player.z, 270);
      lights = [...new Set(local.flatMap((e) => [e.a, e.b]).filter((n) => n.light))]
        .filter((n) => {
          if (n.post) return true;
          const e = [n.first, n.second].find((q) => q && controls(n, q) && (!q.one || q.b === n));
          if (!e && n.insideCrossing) return false;
          n.postEdge = e || n.first;
          const forward = n.postEdge.b === n;
          n.post = vergePoint(n.postEdge, frame(n.postEdge), forward ? 1 : 0, forward ? 1 : -1, 0.65);
          return true;
        })
        .sort((a, b) => distance(a, player) - distance(b, player));
    }
    const playerNear = player.foot ? null : world.near(player.x, player.z, player.y, false, player.heading),
      playerRoad = playerNear?.e,
      playerPlace = playerNear && placeOf(player, playerNear);
    for (const [n, o] of owners) if (o.until < now) owners.delete(n);
    for (const c of cars) {
      if (c.stalled) continue;
      if (!c.e || distance(c, player) > 355) c.bus ? board(c, player, dt) : spawn(c, player);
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
      const meets = meeting(c, player, playerPlace);
      let shift = meets ? Math.max(0, c.e.w - c.width / 2 + verge(c.e) - lane(c.e)) : 0,
        rate = 1;
      if (meets) c.target = Math.min(c.target, MEETING_SPEED);
      // A bus draws up to the kerb at its stop.
      if (c.bus && (c.halt < 18 || c.hold > 0)) shift = Math.max(shift, Math.min(1.3, c.e.w - c.width / 2 - 0.3 - lane(c.e)));
      if (c.round) {
        const q = c.round;
        const along = (q.x - c.x) * Math.cos(c.h) + (q.z - c.z) * Math.sin(c.h);
        const beside = along > -5 && distance(c, q) < 25 ? detour(c, q) : null;
        if (beside === null) c.round = false;
        else {
          shift = beside;
          // Steer over only while rolling forwards.
          rate = c.back ? 0 : Math.min(1.6, 0.6 * c.v);
          c.target = Math.min(c.target, ROUND_SPEED);
        }
      }
      const slide = Math.max(-rate, Math.min(rate, (shift - (c.aside || 0)) * 2.5));
      c.aside = (c.aside || 0) + slide * dt;
      c.yaw = c.round ? Math.atan2(slide, Math.max(2, c.v)) : 0;
      position(c, dt);
    }
    for (const c of cars) {
      if (!c.e || c.stalled) continue;
      if (c.back > 0 && !(c.hold > 0)) {
        if (!c.round?.stalled && !blocks(c, player, Infinity)) c.back = Math.min(c.back, 1);
        reverse(c, player, dt);
        if (unseen(c, player) && c.yielded) drop(c);
        else {
          position(c, dt);
          if (c.bus) c.bus.u = c.u;
        }
        continue;
      }
      let target = c.target,
        free = c.stop - c.length * 0.5 - 0.7;
      c.behind = null;
      let reason = c.stop < Infinity ? 'red' : '';
      const j = c.junction;
      // Divided intersections often have a second give-way point
      // closer than a car length. Look through that short connector
      // before entering so a queue does not stop in the crossing.
      if (
        j &&
        j.after.len < 10 &&
        j.exit.degree > 2 &&
        !j.incoming.round &&
        level(player, j.exit, playerRoad) &&
        playerRoad !== j.incoming &&
        distance(player, j.exit) < Math.max(6, player.speed * 1.65) &&
        (j.exit.x - player.x) * player.vx + (j.exit.z - player.z) * player.vz > 0
      ) {
        free = Math.min(free, j.d + j.after.len - c.length * 0.5 - j.exit.w - 1.1);
        reason = 'junction';
      }
      if (c.bus && c.halt < free) {
        free = c.halt;
        reason = 'stop';
        if (c.halt < 0.1) {
          c.hold = DWELL;
          c.bus.serve();
        }
      }
      if (yields(c, j, player, playerRoad)) {
        free = Math.min(free, j.d - c.length * 0.5 - j.line);
        reason = j.entry ? 'roundabout' : 'junction';
      }
      const dx = Math.cos(c.h),
        dz = Math.sin(c.h);
      // Keep a following gap to the vehicle in this lane. Vertical
      // separation excludes cars on an overpass or inside a tunnel.
      for (let i = 0; i <= cars.length; i++) {
        const q = cars[i] || player;
        if (q === c || (q !== player && !q.e) || q.foot) continue;
        const x = q.x - c.x,
          z = q.z - c.z,
          near = Math.abs(c.y - q.y) <= 2.5;
        let along = x * dx + z * dz;
        if (Math.hypot(x, z) > Math.max(ROUTE, 4 * c.v)) continue;
        let facing = Math.cos(c.h - (q.h ?? q.heading));
        // A queue across a junction may leave the player's rear bumper
        // across the path of a turning car. Project the whole capsule
        // onto the lateral axis when the car has almost stopped.
        const tail =
          (q === player && Math.abs(player.speed) < 2.5) || q.stalled ? 1.35 * Math.abs(Math.sin(c.h - (q.h ?? q.heading))) : 0;
        const reach =
          (c.width + (q.width || 1.86)) * 0.5 + tail + (facing > 0.55 && c.length > 6 ? 0.68 : 0.17);
        const side = z * dx - x * dz;
        // Further along its road, round a bend or up a hill?
        const place = q === player ? playerPlace : { e: q.e, a: q.a, u: q.u, side: q.side ?? lane(q.e, q.passing) },
          sameLane = place && Math.abs(place.side - lane(place.e, c.passing) - (q.stalled && c.round === q ? c.aside : 0)) < reach,
          ahead = sameLane && (!near || along < 0.1 || Math.abs(side) > reach) ? onRoute(c, place) : Infinity,
          follows = ahead > 0 && ahead < Infinity;
        if (follows) {
          along = ahead;
          facing = 1;
        } else if (!near || along < -6 || along > Math.max(18, 3 * c.v)) continue;
        // Match speed and leave a gap before the two ribbons begin to
        // overlap. At equal speed two drivers can stay side by side on
        // an entry ramp until the last moment.
        const road = q === player ? playerRoad : q.e;
        const h = q.h ?? q.heading;
        const ramp =
          j &&
          road &&
          facing > 0.91 &&
          Math.abs(side) < 13 &&
          j.incoming.kind <= 1 &&
          road.kind <= 1 &&
          road !== c.e &&
          road.w > j.incoming.w + 0.25 &&
          j.after.w > j.incoming.w &&
          j.d < 110 &&
          Math.abs((j.node.x - q.x) * Math.sin(h) - (j.node.z - q.z) * Math.cos(h)) < j.after.w + 1.5;
        // Adjacent lanes converge on a single path around the island.
        // Queue before the entry, while the two cars still have room.
        const narrowing =
          j &&
          j.incoming.one &&
          j.incoming.lanes > 1 &&
          (j.entry || j.after.lanes < j.incoming.lanes) &&
          j.d < Math.max(20, c.v * 2.5) &&
          along > 0.1 &&
          facing > 0.8 &&
          (road === j.incoming || road === c.e || road === j.after) &&
          Math.abs(side) < 2 * j.incoming.w;
        // Make room for a player who is ahead on the slip road.
        const joining =
          q === player &&
          j &&
          road &&
          player.speed > 8 &&
          along > 0.1 &&
          facing > 0.91 &&
          Math.abs(side) < 13 &&
          j.incoming.kind <= 1 &&
          road.kind <= 1 &&
          road.w < j.incoming.w - 0.25 &&
          (j.node.x - q.x) * dx + (j.node.z - q.z) * dz > 0 &&
          Math.abs((j.node.x - q.x) * Math.sin(h) - (j.node.z - q.z) * Math.cos(h)) < j.after.w + 1.5;
        const merging = ramp || narrowing || joining;
        if (!merging && along < 0.1) continue;
        if (!merging && !follows && Math.abs(side) > reach) {
          if (facing < 0.9 || Math.abs(side) > 6 || along < 1) continue;
          const speed = q === player ? q.speed : q.v;
          const closing = c.v - speed * facing;
          if (closing <= 0.2) continue;
          const t = Math.min(2.4, along / closing);
          const later = side + t * speed * Math.sin((q.h ?? q.heading) - c.h);
          if (Math.abs(later) > reach && Math.sign(later) === Math.sign(side)) continue;
        }
        // Right of way at a fork is settled above. Projecting the queue
        // through a bend made stationary cars on crossing streets block
        // each other. Only follow traffic travelling down the same lane.
        if (q !== player && !q.stalled && facing < 0.5) continue;
        if ((q === player || q.stalled) && facing < 0.5 && along > c.length * 0.5 + 4) continue;
        const rate = Math.max(0, facing * (q === player ? q.speed : q.v));
        const gap = along - (c.length + (q.length || 4.4)) * 0.5 - 1.15 - 0.68 * rate - (q.stalled && c.round !== q ? SWING : 0);
        // Come to a finite stop behind a stationary car. Chasing a
        // fraction of the remaining gap alone makes a queue creep forever.
        const pace =
          rate < 0.2
            ? Math.sqrt(5.5 * Math.max(0, gap - 1.15))
            : Math.max(0, Math.min(rate + gap * 0.63, Math.sqrt(rate * rate + Math.max(0, gap) * 7)));
        if (pace < target) {
          target = pace;
          reason = 'queue';
          c.behind = q === player ? 'player' : q.id;
        }
        if (rate < 0.2) free = Math.min(free, Math.max(0, gap - 1.15));
      }
      if (player.foot) {
        const gap = footGap(c, player, dx, dz);
        if (gap < free) {
          free = gap;
          reason = 'foot';
        }
      }
      if (transport) {
        const tram = transport.sim.collide(c.x + dx * (c.length / 2 + 4), c.z + dz * (c.length / 2 + 4), 2);
        if (tram && Math.abs(c.y - transport.railGround(tram.qx, tram.qz, tram.tx, tram.tz)) < 2.7) {
          free = 0;
          reason = 'tram';
        }
      }
      // It has made room, now it is the player's turn.
      if (c.yielded && distance(c, player) < SIGHT && blocks(c, player, SIGHT)) {
        target = 0;
        c.behind = 'player';
      }
      if (free < Infinity) target = Math.min(target, Math.sqrt(7 * Math.max(0, free)));
      c.hold = Math.max(0, c.hold - dt);
      if (c.hold > 0) target = 0;
      c.v = Math.max(0, c.v + Math.max(-8.5 * dt, Math.min(2.6 * dt, target - c.v)));
      if (free <= 0.03) c.v = 0;
      c.wait = c.v < 0.1 ? c.wait + dt : 0;
      c.reason = reason;
      if (c.v > 2) c.yielded = false;
      if (c.behind === 'player' && c.wait > PATIENCE && blocks(c, player, c.yielded ? SIGHT : BONNET)) standoff(c, player);
      const left = c.wait > STALLED && cars.find((q) => q.stalled && q.id === c.behind);
      if (left && detour(c, left) !== null) standoff(c, left);
      if (c.wait > LOST && unseen(c, player)) {
        drop(c);
        continue;
      }
      c.u += Math.min(c.v * dt, Math.max(0, free));
      for (let i = 0; i < 6 && c.e && c.u >= c.e.len; i++) {
        const q = c.plan.shift();
        if (!q) {
          drop(c);
          break;
        }
        c.u -= c.e.len;
        c.previous = c.e;
        c.e = q.e;
        c.a = q.a;
        c.b = q.b;
        c.bus?.step(1);
      }
      if (c.e) {
        position(c, dt);
        if (c.bus) c.bus.u = c.u;
      }
    }
  }
  function collide(x, z, radius, y, camera = false) {
    for (const c of cars) {
      if (!c.e || Math.abs(x - c.x) + Math.abs(z - c.z) > 13) continue;
      if (camera) {
        const { roof, H } = SPEC[c.type] || SPEC.hatch, // somebody's own car has no entry
          height = roof ?? H ?? 3.55;
        if (y < c.y - radius || y > c.y + height + radius) continue;
      } else if (Math.abs(c.y - y) > 2.35) continue;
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
  function draw(t, eye) {
    drawLights(lights, t);
    pool.draw(others);
    drawBuses(eye);
  }
  function update(player, dt, t) {
    move(player, dt, t);
    draw(t, player);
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
