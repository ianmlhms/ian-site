/* What happens at the fence and on the grass: inspection car or snow plough on the runway in long gaps, mower, birds, spotters, children on the terrace,
 * people shovelling and the water arch for a new airline. Visual only, pure logic (no THREE). */
import { KIND } from '../../models/traffic.js';
import { ARMS, PROP } from '../../models/folk.js';

/* runway: centre line z = 0, |x| < 1998. Everything waits at HOLD_Z, outside the strip, on grass without taxiways. */
export const STRIP = 45;
const HOLD_Z = 56, RUN_Z = 9, END = 950;
export const MOWER_BOX = { x0: -900, x1: -700, z0: 100, z1: 130 };
export const BIRD_SPOTS = [[260, -70], [-880, 70]];
const SPOTTERS = [...Array.from({ length: 6 }, (_, i) => [1655 + i * 3.4, 257.5]), ...Array.from({ length: 5 }, (_, i) => { const f = 0.3 + i * 0.035; return [-1871 + 93 * f, 265.5 + 28 * f]; })];
const BIG = { wide: 1, jumbo: 1, freighter: 1 };
const COATS = [0xd6455a, 0x2f6fa3, 0xe8a828, 0x3b7d52, 0x6c5694, 0xd46a3a, 0xc9c6bc];
export const BIRDS = 14;
export const ARCH_S = 26, ARCH_HALF = 40;

/** is nothing going to use the runway for the next 40 s or so? */
export function runwayClear(planes) {
  if (!planes) return true;
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i], f = p.phase;
    if (f === 'final' || f === 'landing' || f === 'rollout' || f === 'lineup' || f === 'takeoff' || f === 'taxiOut' || (f === 'climb' && p.y < 150)) return false;
    if (f === 'approach' && !(p.etaS > 60)) return false;
  }
  return true;
}

export function createAirside({ rng }) {
  const vehicle = (kind, colour) => ({ on: true, x: 0, z: 0, h: 0, kind, colour });
  const patrol = vehicle(KIND.van, 0xffc61a), mower = vehicle(KIND.mower, 0x3d8b45), engines = [vehicle(KIND.fire, 0xd62a1e), vehicle(KIND.fire, 0xd62a1e)];
  Object.assign(patrol, { x: -END, z: HOLD_Z }); Object.assign(mower, { x: MOWER_BOX.x0, z: MOWER_BOX.z0 });
  for (const e of engines) e.on = false;
  const figure = (x, z, extra) => ({ on: true, x, z, h: -Math.PI / 2, y: null, lift: 0, arms: 0, bits: 0, phase: -1, colour: COATS[Math.floor(rng() * COATS.length)], scale: 0.95 + rng() * 0.1, seed: rng() * 6, ...extra });
  const spotters = SPOTTERS.map(([x, z], i) => figure(x, z, { ladder: i % 3 === 1 }));
  const kids = Array.from({ length: 7 }, (_, i) => figure(689 + i * 5.6 + rng() * 2, -531.4, { y: 11.15, scale: 0.62 + rng() * 0.1, h: Math.PI / 2, on: false }));
  const shovellers = [[718, -657], [741, -648], [770, -656], [800, -650], [812, -660.5], [706, -650]].map(([x, z]) => figure(x, z, { colour: 0xffe100, h: rng() * 6, on: false, x0: x }));
  const birds = Array.from({ length: BIRDS }, (_, i) => ({ on: true, spot: BIRD_SPOTS[i % 2], x: 0, y: 0, z: 0, h: rng() * 6, up: 0, dx: (rng() - 0.5) * 14, dz: (rng() - 0.5) * 9, seed: rng() * 6, flock: i % 2 }));
  const flying = [0, 0], arch = { on: false, t: 0, x: 0, z: 0, h: 0, k: 0 };
  let time = 0, run = 1, waiting = 6, mowDir = 1;

  function patrolStep(dt, clear, snow) {
    patrol.kind = snow ? KIND.plough : KIND.van; patrol.colour = 0xffc61a;
    const speed = snow ? 9 : 15, onStrip = patrol.z < HOLD_Z - 0.5;
    if (!clear || (patrol.x * run >= END)) {
      /* leave sideways, at once */
      patrol.z = Math.min(HOLD_Z, patrol.z + 18 * dt); patrol.h = onStrip ? Math.PI / 2 : run > 0 ? 0 : Math.PI;
      if (patrol.z >= HOLD_Z && patrol.x * run >= END) { run = -run; waiting = 14; }
      if (!onStrip) waiting = Math.max(waiting, 4);
      return;
    }
    if ((waiting -= dt) > 0) return;
    if (patrol.z > RUN_Z) { patrol.z = Math.max(RUN_Z, patrol.z - 10 * dt); patrol.h = -Math.PI / 2; return; }
    patrol.x += run * speed * dt; patrol.h = run > 0 ? 0 : Math.PI;
  }
  function mow(dt, on) {
    mower.on = on; if (!on) return;
    mower.x += mowDir * 3 * dt; mower.h = mowDir > 0 ? 0 : Math.PI;
    if (mower.x > MOWER_BOX.x1 || mower.x < MOWER_BOX.x0) { mowDir = -mowDir; mower.x = Math.max(MOWER_BOX.x0, Math.min(MOWER_BOX.x1, mower.x)); mower.z = mower.z + 3 > MOWER_BOX.z1 ? MOWER_BOX.z0 : mower.z + 3; }
  }
  function flock(dt, planes, calm) {
    for (let f = 0; f < 2; f++) {
      flying[f] = Math.max(0, flying[f] - dt);
      if (!calm && planes && flying[f] === 0) for (let i = 0; i < planes.length; i++) { const p = planes[i]; if (p.y < 80 && p.speed > 15 && Math.hypot(p.x - BIRD_SPOTS[f][0], p.z - BIRD_SPOTS[f][1]) < 180) flying[f] = 16; }
    }
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i], air = flying[b.flock] > 0, [sx, sz] = b.spot;
      b.up = Math.max(0, Math.min(1, b.up + (air ? dt / 2 : -dt / 4)));
      const a = time * 0.9 + b.seed, r = 28 * b.up, side = sz > 0 ? 1 : -1;
      /* the circle stays outside the runway strip */
      b.x = sx + b.dx + Math.cos(a) * r; b.z = sz + b.dz + side * (18 * b.up + Math.sin(a) * Math.min(r, 14)); b.y = b.up * (16 + 5 * Math.sin(a * 1.7 + b.seed)) + (b.up === 0 ? Math.max(0, Math.sin(time * 5 + b.seed * 9) - 0.92) : 0);
      if (b.up > 0) b.h = a + Math.PI / 2; else b.h = b.seed + Math.sin(time * 0.4 + b.seed);
    }
  }
  /** the plane worth looking at: the lowest one that is landing or taking off */
  function star(planes) {
    let best = null;
    if (planes) for (let i = 0; i < planes.length; i++) { const p = planes[i], f = p.phase; if (f === 'final' || f === 'landing' || f === 'rollout' || f === 'takeoff' || (f === 'climb' && p.y < 200)) { if (!best || BIG[p.type] > (BIG[best.type] || 0)) best = p; } }
    return best;
  }
  function watch(o, dt, plane, calm) {
    if (!o.on) return;
    o.seed += dt * 6; o.lift = 0; o.arms = ARMS.swing;
    const seen = plane && Math.hypot(plane.x - o.x, plane.z - o.z) < 1100;
    let to = o.base;
    if (seen) to = Math.atan2(plane.z - o.z, plane.x - o.x);
    o.h += Math.atan2(Math.sin(to - o.h), Math.cos(to - o.h)) * Math.min(1, dt * 3);
    if (!seen) return;
    o.arms = ARMS.camera;
    if (BIG[plane.type] && !calm) { o.arms = Math.sin(o.seed * 0.23) > -0.3 ? ARMS.cheer : ARMS.camera; if (!o.ladder) o.lift = Math.max(0, Math.sin(o.seed * 1.6)) * 0.3; }
  }
  for (const o of spotters) o.base = -Math.PI / 2; for (const o of kids) o.base = Math.PI / 2;

  function archStep(dt) {
    if (!arch.on) return;
    arch.t += dt;
    const out = arch.t < 5 ? (5 - arch.t) / 5 : arch.t > ARCH_S - 5 ? (arch.t - ARCH_S + 5) / 5 : 0;
    arch.k = arch.t < 5 || arch.t > ARCH_S - 5 ? 0 : Math.min(1, (arch.t - 5) * 1.2, (ARCH_S - 5 - arch.t) * 1.2);
    for (let i = 0; i < 2; i++) {
      const e = engines[i], side = i ? 1 : -1, off = ARCH_HALF + out * out * 60;
      e.x = arch.x - Math.sin(arch.h) * side * off; e.z = arch.z + Math.cos(arch.h) * side * off; e.h = arch.h - side * Math.PI / 2;      // noses to the plane's path
    }
    if (arch.t >= ARCH_S) { arch.on = false; engines[0].on = engines[1].on = false; }
  }

  return {
    patrol, mower, engines, spotters, kids, shovellers, birds, arch,
    /** plane = { x, z, h }: two engines drive up ahead of it and spray an arch it rolls under */
    salute(plane, ahead = 55) {
      if (arch.on) return false;
      Object.assign(arch, { on: true, t: 0, k: 0, h: plane.h, x: plane.x + Math.cos(plane.h) * ahead, z: plane.z + Math.sin(plane.h) * ahead });
      engines[0].on = engines[1].on = true; archStep(0); return true;
    },
    /** ctx = { planes, snow, rain, calm (reduced motion), terrace } */
    step(dt, ctx) {
      time += dt;
      const bad = ctx.snow || ctx.rain;
      patrolStep(dt, runwayClear(ctx.planes), ctx.snow);
      mow(dt, !bad); flock(dt, ctx.planes, ctx.calm); archStep(dt);
      const s = star(ctx.planes);
      for (let i = 0; i < spotters.length; i++) { const o = spotters[i]; watch(o, dt, s, ctx.calm); o.bits = PROP.camera | (o.ladder ? PROP.ladder : 0) | (ctx.rain ? PROP.umbrella : 0); if (o.ladder) o.lift = 0.95; if (o.arms !== ARMS.camera) o.bits &= ~PROP.camera; }
      for (let i = 0; i < kids.length; i++) { const o = kids[i]; o.on = !!ctx.terrace && !(ctx.rain && i % 2); watch(o, dt, s, ctx.calm); o.bits = ctx.rain ? PROP.umbrella : 0; if (ctx.rain) o.arms = ARMS.umbrella; else if (o.arms === ARMS.camera && i % 3) o.arms = ARMS.wave; }
      for (let i = 0; i < shovellers.length; i++) { const o = shovellers[i]; o.on = !!ctx.snow; o.seed += dt * 3; o.arms = ARMS.shovel; o.bits = PROP.shovel; o.x = o.x0 + Math.sin(o.seed * 0.12) * 1.5; }
    },
  };
}
