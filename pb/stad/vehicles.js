// The cars of the game: the player's own one, parked ones and those in the traffic. Getting in, driving, getting out.
// One of two models is driven (`own`, or `loan` for a borrowed car). A car that is left stays in the traffic's list as a
// standing obstacle, so that everybody drives round it, and is drawn by a small pool.
import { createCar } from '/pb/lux-roam/car.js';
import { createCarModel } from '/pb/lux-roam/car-model.js';
import { createChaseCamera } from '/pb/lux-roam/camera.js';
import { trafficDesigns } from '/pb/lux-roam/car-designs.js';
import { SPEC, trafficModels, mulberry } from '/pb/lux-roam/motor-pool.js';
import { gradeAt } from '/pb/lux-roam/profiles.js';
import { pose } from '/pb/lux-roam/departures.js';
import { contact } from '/pb/lux-roam/collisions.js';
import { CAMERA } from '/pb/lux-roam/config.js';
import { createDoor } from './door.js';
const T = THREE,
  DESIGNS = trafficDesigns(SPEC),
  OWN = { type: 'coupe', width: 1.9, length: 4.5 },
  RIDE = 0.42, // m of the physics over the road
  LEFT = 5, // borrowed cars that stay where they were left
  REACH = 2.1, // m from a door
  ROUND = 3.3, // m from it for a standing car in a row, where nobody gets closer
  CREEP = 2.2, // m/s: the fastest a car may roll for somebody to get in or out
  ROOM = 0.42, // m between the door and whoever stands at it
  SEAT = 0.37, // m from the middle of the car
  PACE = 1.7, // m/s to the door
  OPEN = 0.3, // s
  SIT = 0.62,
  CLOSE = 0.28,
  WAIT = 0.85, // s the driver needs to get out first
  ASIDE = [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.8, -1.8], // rad: where the camera goes when a wall is behind the car
  ROOMY = 0.8, // share of the boom that has to be free
  SLOW = 9, // m/s: a faster car keeps the camera behind it
  NEAR = [2.6, 5.4]; // m from the car: the closer the camera, the more it looks at the car and not past it
const signed = (h) => Math.atan2(Math.sin(h), Math.cos(h)),
  ease = (t) => t * t * (3 - 2 * t),
  clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export function createVehicles({ scene, world, land, ai, day, collider, floor, walk, player, onDriver }) {
  const { uniforms } = day.env;
  let reference = 0,
    bearing = 0,
    previousRoad = null;
  const ground = {
    height: (x, z) => world.height(x, z, reference, bearing, previousRoad),
    overheadAt: world.overheadAt,
    tubeHeading(x, z) {
      const q = world.near(x, z, reference, false, bearing, previousRoad);
      return q?.e.tube && q.dist < q.e.w + 1 ? q.e.h : NaN;
    },
    normal(x, z, n) {
      const q = world.near(x, z, reference, false, bearing, previousRoad);
      if (q && q.dist <= q.e.w) {
        const d = -gradeAt(q.e, q.t);
        n.x = d * Math.cos(q.e.h);
        n.z = d * Math.sin(q.e.h);
      } else {
        n.x = ground.height(x - 0.5, z) - ground.height(x + 0.5, z);
        n.z = ground.height(x, z - 0.5) - ground.height(x, z + 0.5);
      }
      n.y = 1;
    },
  };
  const physics = createCar({
      ground,
      collide: collider.collide,
      roadInfoAt(x, z, info) {
        const q = world.near(x, z, reference, false, bearing, previousRoad);
        info.coverage = q && q.dist < q.e.w + 0.45 ? 1 : 0;
        info.surface = q?.e.flags & 128 ? 1 : 0;
      },
    }),
    s = physics.state,
    groundAt = (x, z) => world.height(x, z, reference, bearing) + 0.07;
  const own = createCarModel({ material: day.bodywork, groundAt }),
    loan = createCarModel({ material: day.bodywork, groundAt });
  own.group.visible = loan.group.visible = false;
  own.group.userData.moves = loan.group.userData.moves = true;
  scene.add(own.group, loan.group);
  const pool = trafficModels(scene, LEFT + 1, uniforms, 1),
    chase = createChaseCamera(ground, (x, z, r, y) => collider.solid(x, z, r, y) || ai.collide(x, z, r, y, true));
  // A yellow pointer over the own car until the player has been in it.
  const pointer = new T.Mesh(new T.ConeGeometry(0.28, 0.55, 4).rotateX(Math.PI), new T.MeshBasicMaterial({ color: 0xffcc53 }));
  pointer.visible = false;
  pointer.frustumCulled = false; // the floor leaves it out
  scene.add(pointer);

  let live = null, // the car the player sits in, gets into or gets out of: { own, type, paint, width, length }
    ownCar = null, // where the own car stands
    left = [],
    act = null,
    view = 0,
    turned = 0, // rad the player looks to the side
    aside = 0, // rad the camera stands aside because of a wall
    bestAside = 0,
    nextLook = 0,
    lastLook = 9,
    ids = 1000,
    known = false;
  const modelOf = (car) => (car.own ? own : loan);

  /* ---- standing cars ---- */
  function park(car) {
    const q = world.near(car.x, car.z, car.y),
      e = q?.e || world.area(car.x, car.z, 250)[0];
    const t = q?.t ?? 0.5,
      forward = Math.cos(car.h - e.h) > 0;
    const side = (car.z - e.a.z) * Math.cos(e.h) - (car.x - e.a.x) * Math.sin(e.h);
    Object.assign(car, { stalled: true, id: ids++, e, a: forward ? e.a : e.b, b: forward ? e.b : e.a, u: (forward ? t : 1 - t) * e.len, side: forward ? side : -side, v: 0, hold: 0, wait: 0, plan: [], passing: false });
    ai.cars.push(car);
    return car;
  }
  function unpark(car) {
    const i = ai.cars.indexOf(car);
    if (i >= 0) ai.cars.splice(i, 1);
    car.stalled = false;
  }
  function drawLeft() {
    pool.draw(left);
  }
  function forget() {
    for (const car of left) unpark(car);
    left = [];
    drawLeft();
    if (ownCar) unpark(ownCar);
    ownCar = null;
    own.group.visible = loan.group.visible = false;
  }

  /* ---- doors ---- */
  const hinge = (car) => modelOf(car).wheels[0].pivot.position.x - 0.52;
  function doorOf(car, side, out = ROOM) {
    const c = Math.cos(car.h),
      n = Math.sin(car.h),
      x = car.type === 'van' ? 0.95 : 0.12,
      z = side * (car.width / 2 + out);
    return { x: car.x + c * x - n * z, z: car.z + n * x + c * z, y: car.y };
  }
  const canEnter = (c) => !c.bus && (c.own || DESIGNS[c.type]);
  let target = null;
  function look() {
    target = null;
    if (act || player.mode !== 'foot') return;
    let best = Infinity;
    const test = (car, kind, block) => {
      if (Math.abs(car.x - player.x) + Math.abs(car.z - player.z) > 8 || !canEnter(car) || Math.abs(car.y - player.y) > 1.5) return;
      for (const side of [-1, 1]) {
        const d = doorOf(car, side),
          m = Math.hypot(d.x - player.x, d.z - player.z);
        if (m < best && m < (kind === 'traffic' ? REACH : ROUND)) {
          best = m;
          target = { car, kind, side, block };
        }
      }
    };
    for (const c of ai.cars) if (c.e && (c.stalled || c.v < CREEP)) test(c, c.own ? 'own' : c.stalled ? 'left' : 'traffic');
    for (const b of land.blocks.values()) if (b.life && Math.abs(b.x + 125 - player.x) < 150 && Math.abs(b.z + 125 - player.z) < 150) for (const c of b.life.cars) test(c, 'parked', b);
  }

  /** Make the chosen car the live one: its model takes the place of whatever was drawn there. */
  function adopt({ car, kind, block }) {
    live = { own: kind === 'own', type: car.type, paint: car.paint, width: car.width, length: car.length, x: car.x, y: car.y, z: car.z, h: car.h, pitch: car.pitch || 0 };
    if (kind === 'own') unpark(car);
    if (kind === 'left') {
      unpark(car);
      left = left.filter((c) => c !== car);
      drawLeft();
    }
    if (kind === 'traffic') car.e = null;
    if (kind === 'parked') {
      live.paint = pool.paint(car.type, mulberry(car.seed)); // as things.js paints it
      block.life.cars.splice(block.life.cars.indexOf(car), 1);
      const at = block.walls.findIndex((w) => Math.hypot((w[0] + w[2]) / 2 - car.x, (w[1] + w[3]) / 2 - car.z) < 0.2);
      if (at >= 0) block.walls.splice(at, 1);
      land.life.refresh();
      collider.refresh();
    }
    if (!live.own) {
      loan.setDesign(DESIGNS[live.type]);
      loan.body.material.uniforms.uBody.value.set(...live.paint);
    }
    modelOf(live).group.visible = true;
    settle(live);
    park(live);
  }
  // The physics at the place of a car, standing.
  function settle(car) {
    reference = car.y;
    bearing = car.h;
    previousRoad = null;
    physics.setDesign(car.type);
    physics.reset(car.x, car.z, car.h);
    Object.assign(s, { width: car.width, length: car.length });
    ground.normal(s.x, s.z, slope);
    s.pitch = Math.atan2(-(slope.x * Math.cos(car.h) + slope.z * Math.sin(car.h)), 1);
  }
  const slope = { x: 0, y: 1, z: 0 };

  /* ---- getting in and out ---- */
  function getIn() {
    const { car, kind, side } = target;
    const driver = kind === 'traffic';
    adopt(target);
    target = null;
    if (driver) onDriver({ ...live }, side);
    const at = doorOf(live, side),
      path = round(at, side),
      way = path.reduce((sum, q, i) => sum + (i ? Math.hypot(q.x - path[i - 1].x, q.z - path[i - 1].z) : 0), 0);
    act = { kind: 'in', side, t: driver ? -WAIT : 0, walk: Math.max(0.12, way / PACE), way, path, from: { y: player.y }, at, door: createDoor(modelOf(live), hinge(live), side, live), car };
    act.at.y = floor.ground(at.x, at.z, live.y + 0.5, live.y - 0.8).y;
    if (!(act.at.y > -1e9)) act.at.y = live.y;
  }
  // From where the player stands to the door, round the corner of the car and not through it.
  function round(at, side) {
    const from = { x: player.x, z: player.z },
      c = Math.cos(live.h),
      n = Math.sin(live.h),
      ahead = (from.x - live.x) * c + (from.z - live.z) * n,
      beside = ((from.z - live.z) * c - (from.x - live.x) * n) * side,
      out = live.width / 2 + 0.3;
    if (beside >= out - 0.05) return [from, at];
    const end = Math.sign(ahead) * Math.max(Math.abs(ahead), live.length / 2 + 0.2),
      corner = { x: live.x + c * end - n * side * out, z: live.z + n * end + c * side * out };
    return [from, corner, at];
  }
  function free(side) {
    const d = doorOf(live, side, ROOM + 0.05),
      y = walk.stand(d.x, d.z, live.y + 0.1);
    if (!(y === y) || walk.blocked(d.x, d.z, y)) return null;
    const hit = ai.collide(d.x, d.z, 0.22, y);
    return hit && hit.vehicle !== live ? null : { ...d, y };
  }
  function getOut() {
    Object.assign(live, { x: s.x, y: s.y - RIDE, z: s.z, h: s.heading, pitch: s.pitch });
    floor.update(s.x, s.z, true);
    let side = -1,
      at = free(-1);
    if (!at) {
      side = 1;
      at = free(1);
    }
    if (!at) {
      act = null;
      return false;
    }
    park(live);
    act = { kind: 'out', side, t: 0, at, door: createDoor(modelOf(live), hinge(live), side, live) };
    Object.assign(player, { mode: 'foot', speed: 0, vx: 0, vz: 0, turn: 0, bumped: 0 });
    return true;
  }
  // The player between the door (0) and the seat (1).
  function between(k, heading) {
    const d = doorOf(live, act.side, SEAT - live.width / 2 + 0),
      e = ease(clamp(k));
    player.x = act.at.x + (d.x - act.at.x) * e;
    player.z = act.at.z + (d.z - act.at.z) * e;
    player.y = act.at.y + (live.y - 0.1 - act.at.y) * e;
    player.heading = signed(live.h - act.side * (1 - ease(clamp(k * 1.5))) * heading);
    player.seat = ease(clamp(k * 1.25));
  }
  function step(dt) {
    if (!act || act.kind === 'stop') return false;
    act.t += dt;
    const { t, door, side } = act;
    Object.assign(player, { speed: 0, vx: 0, vz: 0, turn: 0 });
    if (act.kind === 'in') {
      if (t < act.walk) {
        // To the door, facing the car at the end.
        const k = clamp(t / act.walk),
          { from, at, path, way } = act,
          last = signed(live.h - (side * Math.PI) / 2);
        let ahead = last;
        if (t >= 0) {
          let gone = k * way,
            i = 1;
          const long = (j) => Math.hypot(path[j].x - path[j - 1].x, path[j].z - path[j - 1].z);
          while (i < path.length - 1 && gone > long(i)) gone -= long(i++);
          const a = path[i - 1],
            b = path[i],
            f = Math.min(1, gone / (long(i) || 1)),
            speed = way > 0.15 ? way / act.walk : 0;
          ahead = Math.atan2(b.z - a.z, b.x - a.x);
          player.x = a.x + (b.x - a.x) * f;
          player.z = a.z + (b.z - a.z) * f;
          player.y = from.y + (at.y - from.y) * k;
          Object.assign(player, { speed, vx: Math.cos(ahead) * speed, vz: Math.sin(ahead) * speed });
        }
        const aim = way > 0.5 && k < 0.75 && t > 0 ? ahead : last;
        player.heading = signed(player.heading + signed(aim - player.heading) * Math.min(1, dt * 9));
        return true;
      }
      const a = t - act.walk;
      if (!act.outside) stepBack();
      door.open(clamp(a / OPEN) * clamp(1 - (a - OPEN - SIT * 0.8) / CLOSE));
      between((a - OPEN * 0.7) / SIT, Math.PI / 2);
      if (a > OPEN + SIT * 0.8 + CLOSE) finishIn();
      return true;
    }
    door.open(clamp(t / OPEN) * clamp(1 - (t - OPEN - SIT - 0.1) / CLOSE));
    between(1 - (t - OPEN * 0.8) / SIT, Math.PI / 3);
    if (t > OPEN + SIT + 0.1 + CLOSE) finishOut();
    return true;
  }
  // From the first step into the car the camera is outside: no eye goes through its roof.
  function stepBack() {
    act.outside = true;
    settle(live);
    chase.snap(s);
    turned = aside = bestAside = 0;
  }
  function finishIn() {
    act.door.remove();
    act = null;
    unpark(live);
    known = known || live.own;
    if (live.own) ownCar = null;
    player.seat = 0;
    player.mode = 'car';
    sync();
  }
  function finishOut() {
    act.door.remove();
    const at = { ...act.at, heading: player.heading };
    act = null;
    player.seat = 0;
    leaveCar();
    walk.enter(player, at);
  }
  /** The live car stays where it is. */
  function leaveCar() {
    if (!live) return;
    if (!live.stalled) park(live);
    if (live.own) ownCar = live;
    else {
      loan.group.visible = false;
      left.push(live);
      if (left.length > LEFT) unpark(left.shift());
      drawLeft();
    }
    live = null;
  }
  function sync() {
    Object.assign(player, { x: s.x, y: s.y - RIDE, z: s.z, heading: s.heading, speed: Math.abs(s.speed), vx: s.vx, vz: s.vz });
  }

  return {
    state: s,
    model: own,
    chase,
    get busy() {
      return !!act;
    },
    /** In the car, or on the way between the door and the seat. */
    get outside() {
      return player.mode === 'car' || player.seat > 0;
    },
    get live() {
      return live;
    },
    get left() {
      return left;
    },
    get ownCar() {
      return ownCar;
    },
    /** What the button would do now: a text key, or null. */
    near() {
      if (player.mode === 'car') return Math.abs(s.speed) < CREEP + 1.5 ? 'getOut' : null;
      look();
      return target && 'getIn';
    },
    use() {
      if (player.mode === 'car') {
        if (Math.abs(s.speed) > CREEP) return 'tooFast';
        act = { kind: 'stop', t: 0 };
        return null;
      }
      look();
      if (target) getIn();
      return null;
    },
    step,
    /** One frame at the wheel. */
    update(dt, input, out, hold) {
      let drive = { ...input, gripScale: day.env.gripScale(previousRoad?.kind < 5) };
      let answer = null;
      if (act?.kind === 'stop') {
        drive = { throttle: 0, brake: s.speed > 0.4 ? 1 : 0, steer: 0, handbrake: true, gripScale: 1 };
        act.t += dt;
        if (Math.abs(s.speed) < 0.12 || act.t > 2.5) answer = getOut() ? null : 'noRoom';
        if (player.mode === 'foot') return { ...drive, answer };
      }
      reference = s.y - RIDE;
      bearing = s.heading;
      physics.update(dt, drive);
      reference = s.y - RIDE;
      bearing = s.heading;
      previousRoad = world.near(s.x, s.z, reference, false, bearing, previousRoad)?.e;
      if (out.d > 0) {
        // Beyond the border a car gets slower and slower on its way out.
        const away = -(s.vx * out.x + s.vz * out.z) - 16 * hold * hold;
        if (away > 0) {
          const k = Math.min(away, away * dt * 5 + 6 * dt);
          s.vx += out.x * k;
          s.vz += out.z * k;
        }
      }
      sync();
      return { ...drive, answer };
    },
    look(dx) {
      turned = signed(turned + dx);
      lastLook = 0;
    },
    nextCamera() {
      view = (view + 1) % 3;
      chase.snap(s);
    },
    camera(dt, time) {
      if (!this.outside) return null;
      lastLook += dt;
      if (lastLook > 1.2) turned -= turned * Math.min(1, dt * 2.5);
      const v = chase.update(s, dt, view, time);
      if (view === 1) return v;
      const yaw = Math.atan2(v.tz - s.z, v.tx - s.x),
        boom = view === 2 ? CAMERA.farDistance : CAMERA.followDistance,
        high = s.y + (view === 2 ? CAMERA.farHeight : CAMERA.followHeight);
      // The share of the boom that is free in a direction.
      const open = (a) => {
        const c = Math.cos(yaw + a) * boom,
          n = Math.sin(yaw + a) * boom;
        let k = 1;
        while (k <= 10 && !collider.solid(s.x - (c * k) / 10, s.z - (n * k) / 10, 0.4, s.y + 0.8 + ((high - s.y - 0.8) * k) / 10)) k++;
        return (k - 1) / 10;
      };
      if (time > nextLook || time < nextLook - 1) {
        nextLook = time + 0.2;
        const share = Math.abs(s.speed) < SLOW ? ASIDE.map((a) => [a, open(a)]) : [[0, 1]];
        // It stays where it is as long as there is room.
        const here = share.find(([a]) => a === bestAside);
        if (!(here && here[1] >= ROOMY && share[0][1] < ROOMY)) bestAside = (share.find(([, k]) => k >= ROOMY) || share.reduce((p, q) => (q[1] > p[1] ? q : p)))[0];
      }
      aside += (bestAside - aside) * Math.min(1, dt * 2.2);
      const a = turned + aside;
      let { x, y, z, tx, ty, tz } = v;
      if (Math.abs(a) > 0.01) {
        const k = open(a),
          c = Math.cos(yaw + a),
          n = Math.sin(yaw + a);
        x = s.x - c * boom * k;
        z = s.z - n * boom * k;
        y = Math.max(s.y + 0.8 + (high - s.y - 0.8) * Math.max(k, 0.5), world.height(x, z, s.y) + CAMERA.minClearance);
        tx = s.x + c * CAMERA.lookAhead;
        tz = s.z + n * CAMERA.lookAhead;
      }
      const close = clamp((NEAR[1] - Math.hypot(x - s.x, z - s.z)) / (NEAR[1] - NEAR[0]));
      return { ...v, x, y, z, tx: tx + (s.x - tx) * close, ty: ty + (s.y + 0.5 - ty) * close, tz: tz + (s.z - tz) * close };
    },
    draw(dt, covered) {
      const night = uniforms.uLampOn.value;
      if (live) {
        const model = modelOf(live),
          lit = player.mode === 'car' ? (covered ? 1 : night) : 0;
        model.apply(s, dt, { head: lit, night: 0 });
        if (player.mode === 'car') model.headlight(s, uniforms.uLampPos.value, uniforms.uLampDir.value);
      }
      if (player.mode !== 'car') {
        // No beam goes with somebody on foot, only a little light around them.
        uniforms.uLampPos.value.set(player.x, player.y + 2.6, player.z);
        uniforms.uLampDir.value.set(0, 1, 0);
      }
      pointer.visible = !known && !act && !!ownCar && player.mode === 'foot';
      if (pointer.visible) {
        const time = performance.now() / 1000;
        pointer.position.set(ownCar.x, ownCar.y + 2.35 + 0.12 * Math.sin(time * 3), ownCar.z);
        pointer.rotation.y = time * 1.4;
      }
    },
    /** The car at the wheel of which the player sits, for people in its way: like `collide` of the traffic. */
    hit(x, z, r, y) {
      if (player.mode !== 'car' || Math.abs(y - player.y) > 2) return null;
      const c = Math.cos(s.heading) * (live.length / 2 - live.width / 2),
        n = Math.sin(s.heading) * (live.length / 2 - live.width / 2),
        h = contact(x, z, r, s.x - c, s.z - n, s.x + c, s.z + n, live.width / 2);
      return h && { ...h, vx: s.vx, vz: s.vz, vehicle: { x: s.x, z: s.z } };
    },
    /** Where the own car stands, for the small map. */
    beacon: () => (player.mode === 'foot' ? ownCar : null),
    /** Ends whatever goes on, the player stands outside. */
    stop() {
      act?.door?.remove();
      act = null;
      player.seat = 0;
      if (live) {
        Object.assign(live, player.mode === 'car' ? { x: s.x, y: s.y - RIDE, z: s.z, h: s.heading, pitch: s.pitch } : {});
        leaveCar();
      }
      player.mode = 'foot';
    },
    /** The own car waits at the kerb near the player, wherever there is room. */
    bring() {
      forget();
      const spot = kerb();
      if (!spot) return;
      const y = spot.y ?? world.height(spot.x, spot.z, player.y);
      ownCar = park({ ...OWN, own: true, x: spot.x, y, z: spot.z, h: spot.h, pitch: 0 });
      settle(ownCar);
      ownCar.pitch = s.pitch;
      own.group.visible = true;
      own.apply(s, 0, { head: 0, night: 0 });
    },
    reset() {
      const q = world.near(s.x, s.z, s.y - RIDE, false, s.heading, previousRoad);
      if (!q) return;
      const reverse = !q.e.one && Math.cos(s.heading - q.e.h) < 0;
      this.jump(pose(q.e, reverse, clamp(reverse ? 1 - q.t : q.t, 0.15, 0.85) * q.e.len));
    },
    jump({ x, y, z, h, e }) {
      reference = y;
      bearing = h;
      previousRoad = e;
      physics.reset(x, z, h);
      chase.snap(s);
      sync();
    },
  };

  // Room for the own car at a kerb, some steps away and in front of the player if possible.
  function kerb() {
    let best = null,
      least = Infinity;
    const c = Math.cos(player.heading),
      n = Math.sin(player.heading);
    for (const e of world.area(player.x, player.z, 90)) {
      if (e.tube || e.kind > 7 || e.kind < 2 || e.len < 7 || e.round || e.w < 2.4) continue;
      for (let u = 4; u < e.len - 3; u += 3)
        for (const reverse of e.one ? [false] : [false, true]) {
          const p = pose(e, reverse, u),
            h = p.h,
            mx = e.a.x + Math.cos(e.h) * (reverse ? e.len - u : u),
            mz = e.a.z + Math.sin(e.h) * (reverse ? e.len - u : u),
            x = mx - Math.sin(h) * (e.w - 0.75),
            z = mz + Math.cos(h) * (e.w - 0.75),
            d = Math.hypot(x - player.x, z - player.z),
            ahead = ((x - player.x) * c + (z - player.z) * n) / (d || 1);
          if (d < 6 || Math.abs(p.y - player.y) > 5) continue;
          const score = Math.abs(d - 13) + 9 * (1 - ahead) + (e.kind < 4 ? 8 : 0) + Math.min(6, 30 / e.len);
          if (score >= least) continue;
          if ([-1.6, 0, 1.6].some((k) => collider.solid(x + Math.cos(h) * k, z + Math.sin(h) * k, 1, p.y + 0.3)) || land.transport.sim.collide(x, z, 1.6)) continue;
          if (land.transport.keepClear(x, z)) continue;
          least = score;
          best = { x, y: p.y, z, h };
        }
    }
    return best;
  }
}
