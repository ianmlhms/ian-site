/* The passengers: down the stairs into the bus, out at the arrivals door, out of the departure door into the bus, up the stairs; or along the painted
 * footpath. Every position follows from the clock of the sim and the pose of the bus, so nothing is kept per person and nothing is allocated. */
import { GAP, WALK, OFF_SHARE, groupSize, byBus } from '../sim/pax.js';
import { STOPS } from '../sim/roads.js';
import { WALKWAYS } from '../walkways.js';

const COATS = [0x2f6fd0, 0xd8432c, 0x2f9e57, 0xf2b01e, 0xe86fa4, 0x22b5c4, 0xf4efe2, 0x8d55c9, 0xf26b1d, 0x9bd02f];      // bright: readable from far
const DOORS = [-4.6, 0.15, 3.05];       // door bays of the bus, both sides
const FLOOR = 0.5, DECK = 1.0, SPOT = 0.7, MAX_POINTS = 12;
const RIDERS_FAR = 260;              // behind the windows nobody is seen from farther away
const CLIMB_S = 3.6, RUSH = 6;      // seconds up the stairs; fastest walk of somebody who is late

export function createPassengers(THREE, { crowd, models, planes, groundY }) {
  const path = new Float32Array(MAX_POINTS * 3), len = new Float32Array(MAX_POINTS), v = new THREE.Vector3(), local = new THREE.Vector3();
  let points = 0, people = 0, cap = 0;

  // ---- the path of one group ----
  const clear = () => { points = 0; };
  function add(x, y, z) {
    path.set([x, y, z], points * 3);
    len[points] = points ? len[points - 1] + Math.hypot(x - path[points * 3 - 3], y - path[points * 3 - 2], z - path[points * 3 - 1]) : 0;
    points++;
  }
  const ground = (x, z) => add(x, groundY(x, z), z);
  function onPlane(p, x, y, z) { planes.toWorld(p.id, local.set(x, 0, z), v); add(v.x, groundY(v.x, v.z) + y, v.z); }
  function onBus(a, x, y, z) { const c = Math.cos(a.h), n = Math.sin(a.h), X = a.x + c * x - n * z, Z = a.z + n * x + c * z; add(X, groundY(X, Z) + y, Z); }
  /** cabin door -> foot of the stairs (the model of the stairs: a flat deck, then a ramp) */
  function stairs(p) {
    const at = p.shown.userData.anchors.stairsFront;
    if (p.plane.service?.stairs === undefined) { onPlane(p, at.x, 0, at.z - 1); return; }      // no stairs: it steps out low down
    onPlane(p, at.x, at.y, at.z); onPlane(p, at.x, at.y, at.z - 1.8); onPlane(p, at.x, 1.05, at.z - 9.8); onPlane(p, at.x, 0, at.z - 11);
  }
  /** the door of the bus that looks towards (x, z), from outside to inside */
  function busDoor(a, x, z) {
    const side = (z - a.z) * Math.cos(a.h) - (x - a.x) * Math.sin(a.h) > 0 ? 1 : -1, along = (x - a.x) * Math.cos(a.h) + (z - a.z) * Math.sin(a.h);
    let dx = DOORS[0];
    for (const d of DOORS) if (Math.abs(d - along) < Math.abs(dx - along)) dx = d;
    return { dx, side };
  }

  /** one little person `s` metres along the path, `aside` metres to the side of it */
  function person(s, id, aside, standing) {
    if (people >= cap) return;
    let i = 1;
    while (i < points - 1 && len[i] < s) i++;
    const o = i * 3 - 3, seg = len[i] - len[i - 1] || 1, f = Math.max(0, Math.min(1, (s - len[i - 1]) / seg));
    const dx = path[o + 3] - path[o], dz = path[o + 5] - path[o + 2], h = Math.atan2(dz, dx);
    crowd.set(people++, path[o] + dx * f - Math.sin(h) * aside, path[o + 1] + (path[o + 4] - path[o + 1]) * f, path[o + 2] + dz * f + Math.cos(h) * aside, h,
      standing ? models.POSE.STAND : (s / 1.5 + id * 0.37) % 1, COATS[id % COATS.length], id);
  }

  /**
   * A file of n people along the path. `gate` = metres to the place where they queue (0 = no queue); from `open` on they pass it one by one.
   * Returns how many have reached the end (they have gone in).
   */
  function file(n, who, t, open = 0, gate = 0, every = GAP, aside = 0, walk = WALK) {
    const end = len[points - 1];
    let done = 0, before = 0;
    for (let i = 0; i < n; i++) {
      let id = who + i * 3;
      if (id % 11 === 5) id++;                              // no wheelchairs on stairs
      const child = id % 7 === 3 && i > 0;
      let s = walk * (t - i * (gate ? 0.25 : GAP)), standing = false;
      if (gate) {
        const spot = gate - i * SPOT, pass = Math.max(open + i * every, gate / walk);
        standing = t < pass && s >= spot;
        s = Math.min(s, spot) + walk * Math.max(0, t - pass);
      }
      if (child) s = before + 0.1;                          // hand in hand with the one in front
      before = s;
      if (s >= end) done++;
      else if (s > 0) person(s, id, child ? aside + 0.55 : aside, standing);
    }
    return done;
  }

  /** seconds between two people on the stairs, so the last one is in before the stairs leave */
  const climbGap = (board, n) => Math.max(0.1, Math.min(0.75, (board.span * (1 - OFF_SHARE) - CLIMB_S) / n));

  /** the ones already on board, standing behind the windows */
  function riders(a, n, who) {
    if (a.range > RIDERS_FAR) return;
    const c = Math.cos(a.h), s = Math.sin(a.h);
    for (let i = 0; i < n && people < cap; i++) {
      const x = -5.6 + (i % 7) * 1.5, z = i < 7 ? -1.12 : 1.12, X = a.x + c * x - s * z, Z = a.z + s * x + c * z;
      crowd.set(people++, X, groundY(X, Z) + DECK, Z, a.h + (z < 0 ? Math.PI / 2 : -Math.PI / 2), models.POSE.STAND, COATS[(who + i * 3) % COATS.length], who + i * 3);
    }
  }

  function bus(a, t) {
    const q = a.q.pax, n = groupSize(q.type), who = q.plane * 17 + (q.dep ? 500 : 0), since = t - q.t0;
    if (q.leg === 'stop') {
      const stop = STOPS[q.dep ? 'dep' : 'arr'], { dx, side } = busDoor(a, stop.doorX, stop.door);
      clear();
      if (q.dep) {                                          // out of the departure door, a queue at the bus, in
        ground(stop.doorX, stop.door - 0.3); ground(stop.doorX, stop.door + 0.8); onBus(a, dx, 0, side * 2.3);
        const gate = len[points - 1];
        onBus(a, dx, FLOOR, side * 0.7);
        riders(a, file(n, who, since, 2, gate), who);
      } else {                                              // out of the bus and into the arrivals door
        onBus(a, dx, FLOOR, side * 0.7); onBus(a, dx, 0, side * 2.3); ground(stop.doorX, stop.door + 0.8); ground(stop.doorX, stop.door - 0.3);
        file(n, who, since);
        riders(a, n - Math.min(n, Math.floor(since / GAP) + 1), who);
      }
      return;
    }
    if (q.leg === 'drive') { if (q.loaded) riders(a, n, who); return; }
    const p = planes.live.get(q.plane), board = p?.plane.board;
    if (!p?.shown || !board || p.plane.phase === 'pushback') return;
    const at = p.shown.userData.anchors.stairsFront;
    if (q.dep) {                                            // out of the bus, queue at the stairs, up and in
      if (board.off < 0) { riders(a, n, who); return; }
      const open = Math.max(q.t0, board.off), { dx, side } = busDoor(a, p.x, p.z);
      clear(); onBus(a, dx, FLOOR, side * 0.7); onBus(a, dx, 0, side * 2.3);
      if (q.front) onPlane(p, at.x + 5.5, 0, at.z - 14.6);  // round the front of the first bus
      const first = points; stairs(p);
      reverse(first);
      const gate = len[points - (p.plane.service?.stairs === undefined ? 1 : 4)];
      const done = file(n, who, t - open, 0, gate, climbGap(board, n));
      riders(a, Math.max(0, n - Math.floor((t - open) / 0.25) - 1), who);
      if (done < n) ramp(p, at);
    } else {                                                // down the stairs and into the bus
      if (board.first < 0) return;
      const open = Math.max(q.t0, board.first), { dx, side } = busDoor(a, p.x, p.z);
      clear(); stairs(p); onBus(a, dx, 0, side * 2.3); onBus(a, dx, FLOOR, side * 0.7);
      riders(a, file(n, who, t - open), who);
    }
  }

  /** turns round the points from `first` on (a way built from the door, walked towards it) */
  function reverse(first) {
    for (let i = first, j = points - 1; i < j; i++, j--) for (let k = 0; k < 3; k++) { const x = path[i * 3 + k]; path[i * 3 + k] = path[j * 3 + k]; path[j * 3 + k] = x; }
    for (let i = first; i < points; i++) len[i] = len[i - 1] + Math.hypot(path[i * 3] - path[i * 3 - 3], path[i * 3 + 1] - path[i * 3 - 2], path[i * 3 + 2] - path[i * 3 - 1]);
  }

  /** a ramp worker in a yellow vest looks after the group */
  function worker(x, z, h) { if (people < cap) crowd.set(people++, x, groundY(x, z), z, h, models.POSE.STAND, models.WORKER, 1); }
  function ramp(p, at) { planes.toWorld(p.id, local.set(at.x - 2, 0, at.z - 11.5), v); worker(v.x, v.z, p.h + Math.PI / 2); }

  /** stands near the building: on foot along the painted line */
  function walkers(p, t) {
    const q = p.plane, way = q.stand && WALKWAYS[q.stand], board = q.board;
    if (!way || !board || byBus(q.stand) || (q.phase !== 'parked' && q.phase !== 'ready')) return;
    const n = groupSize(p.type), at = p.shown.userData.anchors.stairsFront, door = way[way.length - 1];
    let walking = false;
    if (board.first >= 0) {
      clear(); stairs(p);
      for (const [x, z] of way) ground(x, z);
      ground(door[0], door[1] - 0.5);
      walking = file(n, q.id * 17, t - board.first, 0, 0, GAP, 0.55) < n && t > board.first;
    }
    if (board.night) { if (walking) { ramp(p, at); worker(door[0] + 2.4, door[1] + 1.5, Math.PI / 2); } return; }      // sleeps here: nobody boards today
    clear(); ground(door[0], door[1] - 0.5);
    for (let i = way.length - 1; i >= 0; i--) ground(way[i][0], way[i][1]);
    const first = points; stairs(p); reverse(first);
    const gate = len[points - (q.service?.stairs === undefined ? 1 : 4)], since = t - board.t0 - 1;
    const walk = Math.max(WALK, Math.min(RUSH, gate / (board.span * OFF_SHARE + 4))), open = board.off < 0 ? 1e9 : board.off - board.t0 - 1;
    const gone = file(n, q.id * 17 + 500, since, open, gate, climbGap(board, n), 0.55, walk);
    if (walking || (since > 0 && gone < n)) { ramp(p, at); worker(door[0] + 2.4, door[1] + 1.5, Math.PI / 2); }
  }

  return {
    /** writes its people into the crowd from slot `from` on (at most up to `limit`); returns the next free slot */
    update(state, buses, from, limit, far, camera) {
      people = from; cap = limit;
      const t = state.t;
      for (const a of buses.values()) if (a.q?.pax && a.o.visible && (a.range = Math.hypot(a.x - camera.position.x, camera.position.y, a.z - camera.position.z)) < far) bus(a, t);
      for (const p of planes.live.values()) if (p.shown && p.dist < far) walkers(p, t);
      return people;
    },
  };
}
