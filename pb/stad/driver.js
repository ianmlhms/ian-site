// Whoever sat in a car that the player took: gets out, looks back once and walks off.
import { createPerson, stranger } from './person.js';
import { createWalk } from './walk.js';
const OUT = 0.75, // s to get out
  STAY = 45, // s until nobody looks any more
  FAR = 60; // m
export function createDrivers({ scene, env, body, ground, floor, solid, moving, inHouse, world }) {
  let list = [];
  const ease = (t) => t * t * (3 - 2 * t);
  return {
    /** `car`: { x, y, z, h, width }, `taken`: the side where the player gets in. */
    add(car, taken) {
      if (list.length > 2) list.shift().person.dispose();
      const c = Math.cos(car.h),
        n = Math.sin(car.h),
        at = (x, z) => ({ x: car.x + c * x - n * z, z: car.z + n * x + c * z }),
        // A step back where the player wants to get in on the same side.
        out = at(taken < 0 ? -0.95 : 0.1, -(car.width / 2 + 0.55)),
        p = { ...at(0, -0.37), y: car.y + 0.06, heading: car.h, speed: 0, vx: 0, vz: 0, turn: 0, bumped: 0 },
        // To the nearer side of the road, then back the way the car came.
        q = world.near(car.x, car.z, car.y),
        side = q && (car.z - q.e.a.z) * Math.cos(q.e.h) - (car.x - q.e.a.x) * Math.sin(q.e.h) > 0 ? 1 : -1;
      list.push({ person: createPerson({ scene, env, body, ground, look: stranger(Math.round(car.x * 7 + car.z * 13)) }), walk: createWalk({ floor, solid, moving, inHouse }), p, from: { ...p }, out, car, road: q?.e, side, t: 0 });
      return p;
    },
    update(dt, player) {
      list = list.filter((d) => {
        const { p, person, from, out, car } = d;
        d.t += dt;
        if (d.t < OUT) {
          const k = ease(d.t / OUT);
          p.x = from.x + (out.x - from.x) * k;
          p.z = from.z + (out.z - from.z) * k;
          p.heading = car.h - 1.2 * k;
          person.sit(1 - ease(Math.min(1, (d.t / OUT) * 1.2)));
        } else {
          if (!d.free) {
            d.free = true;
            person.sit(0);
            d.walk.enter(p, { ...p, y: car.y });
          }
          const e = d.road,
            off = e ? ((p.z - e.a.z) * Math.cos(e.h) - (p.x - e.a.x) * Math.sin(e.h)) * d.side : 9,
            back = car.h + Math.PI,
            over = e ? e.h + (d.side * Math.PI) / 2 : back;
          // Round the car first, then over to the pavement.
          const past = (p.x - car.x) * Math.cos(car.h) + (p.z - car.z) * Math.sin(car.h) < -car.length / 2 - 0.6;
          const yaw = off > (e?.w || 0) + 0.9 ? back : past ? over : back;
          d.walk.update(dt, { x: 0, y: d.t < OUT + 0.5 ? 0 : 0.8, run: false }, yaw);
        }
        person.update(dt, p);
        if (d.t < STAY && Math.hypot(p.x - player.x, p.z - player.z) < FAR) return true;
        person.dispose();
        return false;
      });
    },
    clear() {
      for (const d of list) d.person.dispose();
      list = [];
    },
    get list() {
      return list;
    },
  };
}
