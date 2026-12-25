/* What is painted on the ground: grass, runway, taxiways, aprons, stands, roads, car parks, all lines and numbers. Real shapes, see world.json. */
import { STANDS, SIZES } from '../airport.js';
import { WALKWAYS } from '../walkways.js';
import { STOPS } from '../sim/roads.js';
import { KIND } from './paint.js';
import { hash } from './core.js';

export const C = { bare: 0x8d897f, grass: 0x839454, meadow: 0x8a9f58, runway: 0x5a5852, asphalt: 0x73716a, apron: 0x7b7870, concrete: 0xb8b2a2, shoulder: 0x84817a, road: 0x66645e, roadEdge: 0x8b8a7e, dirt: 0xa98a62, white: 0xf5f4ec, yellow: 0xf2c11c, red: 0xc8392f, black: 0x1b1c1f, park: 0x716f69, pavers: 0xb9b2a4, gravel: 0xaaa597, walk: 0x4d8a70 };
const pairs = (flat, k) => { const o = []; for (let i = 0; i < flat.length; i += 2) o.push([flat[i] * k, flat[i + 1] * k]); return o; };
const standName = (id) => id.replace(/^([A-Z])0*(\d)$/, '$1$2').replace(/^([A-Z])0(\d)$/, '$1$2');

/** the ground a parked plane needs, in the frame of the stand: [ahead of the main gear, behind it, half width] */
export const padOf = (stand) => { const s = SIZES[stand.size], tight = { S: 1, M: 1, L: 2, XL: 2.5 }[stand.size]; return [s.nose + 5, s.tail + 3, s.half + tight]; };

function runway(p) {
  p.rect(-2052, -36, 2052, 36, C.shoulder, KIND.asphalt);
  p.rect(-1998, -30, 1998, 30, C.runway, KIND.runway);
  for (const z of [-28.6, 28.6]) p.line([[-1998, z], [1998, z]], 0.9, C.white);
  p.line([[-1820, 0], [1820, 0]], 0.9, C.white, { dash: [30, 30] });
  for (const e of [-1, 1]) {
    const X = (d) => e * (1938 - d), bar = (d, len, z, w) => p.rect(X(d), z - w / 2, X(d + len), z + w / 2, C.white);      // d = metres past the threshold
    bar(0, 1.8, 0, 57); for (let i = 0; i < 16; i++) bar(6, 30, (i - 7.5) * 3.5 + Math.sign(i - 7.5) * 0.8, 1.8);
    p.text(e > 0 ? '24' : '06', X(56), 0, e > 0 ? -Math.PI / 2 : Math.PI / 2, 18, C.white, 0.13, 0.42);
    for (const [d, n] of [[150, 3], [300, 2], [600, 2], [750, 1], [900, 1]]) for (let k = 0; k < n; k++) for (const s of [-1, 1]) bar(d, 22.5, s * (10.5 + k * 4), 2.6);
    for (const s of [-1, 1]) bar(400, 55, s * 13.5, 9);
    for (let d = -52; d < -6; d += 12) for (const s of [-1, 1]) p.line([[X(d), s * 26], [X(d + 16), 0]], 1, C.yellow);      // chevrons on the stopway
  }
}

function taxiLines(p, site) {
  const seen = new Set();
  for (const t of site.aero.taxiway) { p.line(t.p, 1.1, C.black, { extra: 1 }); }
  for (const t of site.aero.taxiway) p.line(t.p, 0.36, C.yellow);
  /* holding positions: two solid lines on the taxiway side, two broken ones on the runway side */
  for (const hold of site.aero.holding_position) {
    const [x, z] = hold.p[0]; let best = null;
    for (const t of site.aero.taxiway) for (let i = 1; i < t.p.length; i++) {
      const [ax, az] = t.p[i - 1], [bx, bz] = t.p[i], l = Math.hypot(bx - ax, bz - az) || 1, k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l / l)), d = Math.hypot(ax + (bx - ax) * k - x, az + (bz - az) * k - z);
      if (!best || d < best.d) best = { d, ux: (bx - ax) / l, uz: (bz - az) / l, w: parseFloat(t.width) || 23 };
    }
    const key = `${Math.round(x / 6)},${Math.round(z / 6)}`; if (!best || best.d > 4 || seen.has(key)) continue; seen.add(key);
    if ((best.ux * -x + best.uz * -z) < 0 && Math.abs(z) < 200) { best.ux *= -1; best.uz *= -1; } if (best.uz * z > 0) { best.ux *= -1; best.uz *= -1; }      // u points to the runway
    const half = Math.min(best.w, 30) / 2 - 0.5, across = (d) => [[x + best.ux * d - best.uz * half, z + best.uz * d + best.ux * half], [x + best.ux * d + best.uz * half, z + best.uz * d - best.ux * half]];
    if (Math.abs(z) > 200) { p.line(across(0), 0.35, C.yellow, { dash: [1, 1] }); continue; }
    p.line(across(0.4), 3.6, C.black); p.line(across(-0.9), 0.3, C.yellow); p.line(across(-0.1), 0.3, C.yellow); p.line(across(0.7), 0.3, C.yellow, { dash: [0.9, 0.9] }); p.line(across(1.5), 0.3, C.yellow, { dash: [0.9, 0.9] });
  }
}

function stand(p, s, data) {
  const c = Math.cos(s.h), n = Math.sin(s.h), at = (a, b) => [s.x + c * a - n * b, s.z + n * a + c * b], [front, back, half] = padOf(s);
  const ring = [at(front, -half), at(front, half), at(-back, half), at(-back, -half)], flat = [ring.flat()];
  p.within(`bare:${s.id}`, () => {      // not yet in use: old bare concrete with a pale outline
    p.area(flat, C.bare, KIND.concrete); p.line([at(front - 1, -half + 1), at(front - 1, half - 1), at(-back + 1, half - 1), at(-back + 1, -half + 1)], 0.25, C.apron, { closed: true });
  });
  p.within(`site:${s.id}`, () => {
    p.area(flat, C.dirt, KIND.dirt);
    p.slab(...at(front * 0.35 - back * 0.3, half * 0.2), s.h, front + back - 14, half * 1.1, 0x8f7350, KIND.dirt); p.slab(...at(-back * 0.3, -half * 0.62), s.h, back, half * 0.4, C.concrete, KIND.concrete);
  });
  p.within(`stand:${s.id}`, () => {
    const lead = data.parkingLines.find(([ref]) => ref && standName(ref) === standName(s.id)), cargo = s.kind === 'cargo';
    p.area(flat, cargo || s.size === 'L' ? C.concrete : C.apron, cargo || s.size === 'L' ? KIND.concrete : KIND.asphalt);
    if (!cargo) p.slab(...at(front / 2 - 2, 0), s.h, front + 14, s.size === 'L' ? 16 : 12.5, C.concrete, KIND.concrete);
    if (s.bridge) {      // keep-clear area of the bridge, red hatching
      const a = at(front - 2, -4.2), b = at(front - 2, -half + 1.5), d = at(1, -half + 1.5), e = at(4, -4.2); p.line([a, b, d, e], 0.28, C.red, { closed: true });
      for (let k = 1; k < 9; k++) { const f = k / 9, g = 4 + (front - 6) * f; p.line([at(g, -4.4), at(Math.max(1.5, g - 7), -half + 1.8)], 0.22, C.red); }
    }
    const o = 0.6, edge = [at(front - o, -half + o), at(front - o, half - o), at(-back + o, half - o), at(-back + o, -half + o)];
    p.line([edge[0], edge[3]], 0.6, C.white); p.line([edge[1], edge[2]], 0.6, C.white); p.line([edge[0], edge[3]], 0.28, C.red); p.line([edge[1], edge[2]], 0.28, C.red); p.line([edge[0], edge[1]], 0.28, C.red);
    const nose = SIZES[s.size].nose - 2;
    p.line([at(-back, 0), at(nose, 0)], 0.62, C.black); p.line([at(-back, 0), at(nose, 0)], 0.36, C.yellow);
    if (lead) p.line(pairs(lead[1], 0.1), 0.36, C.yellow);
    for (const d of [nose, nose - 3]) p.line([at(d, -2.6), at(d, 2.6)], 0.4, C.yellow);
    const walk = WALKWAYS[s.id];
    if (walk) { p.line(walk, 3, C.white); p.line(walk, 2.3, C.walk); }
    const big = { S: 3.4, M: 4, L: 6, XL: 7 }[s.size], [tx, tz] = at(-back + big * 0.9, half * 0.52), label = standName(s.id);
    p.slab(tx, tz, 0, big * (label.length * 0.9 + 0.3), big * 1.4, C.black); p.text(label, tx, tz, 0, big, C.yellow, 0.15, 0.55);      // upright for the usual camera, which looks north
  });
}

/** the two marked bus stops in front of the terminal: a bay with its name and the zebra to the door */
function busStops(p) {
  for (const [name, { x, z, door, doorX }] of Object.entries(STOPS)) {
    const side = Math.sign(doorX - x);
    p.line([[x + side * 5, z - 3], [doorX, door + 1]], 3, C.white); p.line([[x + side * 5, z - 3], [doorX, door + 1]], 2.3, C.walk);
    p.line([[x - 8.5, z - 2], [x + 8.5, z - 2], [x + 8.5, z + 2], [x - 8.5, z + 2]], 0.45, C.yellow, { closed: true });
    p.text('BUS', x + (name === 'arr' ? -5.4 : 5.4), z + 0.1, 0, 2.6, C.yellow, 0.16, 0.6);
  }
}

function roads(p, data, groundY, quality = 'medium') {
  const low = quality === 'low', tol = low ? 0.55 : 0.22, minSeg = low ? 34 : 18, maxDepth = low ? 4 : 5;
  const drape = (pts, bridge) => {
    const out = [pts[0]], split = (ax, az, bx, bz, ya, yb, depth) => {      // more points only where the ground bends
      const l = Math.hypot(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2, ym = groundY(mx, mz), q = (k) => Math.abs(groundY(ax + (bx - ax) * k, az + (bz - az) * k) - ya - (yb - ya) * k);
      if (depth && l > minSeg && (l > (low ? 260 : 170) || Math.max(q(0.25), q(0.5), q(0.75)) > tol)) { split(ax, az, mx, mz, ya, ym, depth - 1); split(mx, mz, bx, bz, ym, yb, depth - 1); } else out.push([bx, bz]);
    };
    for (let i = 1; i < pts.length; i++) split(...pts[i - 1], ...pts[i], groundY(...pts[i - 1]), groundY(...pts[i]), maxDepth);
    const a = groundY(...out[0]), b = groundY(...out[out.length - 1]); return [out, bridge ? out.map((q, i) => Math.max(groundY(...q), a + (b - a) * i / (out.length - 1 || 1)) + 0.5) : null];
  };
  const paths = [];
  const all = data.roads.map(([kind, bridge, air, name, flat]) => ({ kind, bridge, air, w: data.roadWidths[kind], pts: pairs(flat, 0.2) }))
    .filter((r) => {
      if (!low || r.air || r.kind < 4) return true;
      const [mx, mz] = r.pts[r.pts.length >> 1];
      // On low quality drop distant minor side-streets outside the airport surroundings
      return Math.hypot(mx - 300, mz + 300) < 1650;
    });
  const flatPart = p.lift;
  for (const r of all) {
    p.lift = r.air ? 0 : 0.3; [r.path, r.ys] = drape(r.pts, r.bridge);
    const farEdge = low ? Math.hypot(r.pts[0][0] - 400, r.pts[0][1] + 500) > 1300 : (Math.abs(r.pts[0][0]) > 3200 || Math.abs(r.pts[0][1]) > 2600);
    if (r.kind < 7 && !r.air && !farEdge) p.line(r.path, r.w + 2.4, C.roadEdge, { kind: KIND.gravel, hold: false, ys: r.ys });
  }
  for (const r of all) { p.lift = r.air ? 0 : 0.34; p.line(r.path, r.w, C.road, { kind: KIND.road, hold: r.kind < 6, ys: r.ys }); }
  for (const r of all) {
    p.lift = r.air ? 0 : 0.36;
    const [mx, mz] = r.pts[r.pts.length >> 1], far = Math.hypot(Math.max(0, Math.abs(mx) - 1900), mz) > (low ? 900 : 1900);
    if (r.kind < 7) {
      if (r.kind < 2 && !far) for (const o of [r.w / 2 - 0.35, 0.35 - r.w / 2]) p.line(r.path, 0.2, C.white, { offset: o, ys: r.ys });
      if (!low && !r.bridge && !far && (r.kind < 2 || Math.hypot(Math.max(0, Math.abs(mx - 300) - 1200), Math.max(0, Math.abs(mz + 400) - 500)) < 250)) p.line(r.pts, 0.2, C.white, { dash: r.kind < 2 ? [8, 18] : [6, 12] });
    }
    else if (r.air) { p.line(r.path, 0.16, C.white, { offset: r.w / 2 - 0.1 }); p.line(r.path, 0.16, C.white, { offset: -r.w / 2 + 0.1 }); }
    if (r.kind < 7 && !r.air) paths.push({ pts: r.path, ys: r.ys, kind: r.kind, w: r.w });
  }
  p.lift = flatPart; return paths;
}

/* the map data leaves out the stretches under bridges: without them the tracks stop in a field and start again further on */
const TRAM_JOINS = [[[1020, -1468], [1119, -1405]], [[-1532, -2180], [-1285, -2108]], [[-1532, -2190], [-1268, -2126]]];
function tram(p, data, quality = 'medium') {
  p.lift = 0.3;
  const low = quality === 'low';
  const ways = data.tram.map((t) => pairs(t, 0.2)).filter((w) => !low || w.some(([x, z]) => x > 600 && x < 1400 && z > -1400 && z < -600));
  for (const [a, b] of TRAM_JOINS) ways.push(Array.from({ length: 25 }, (_, i) => [a[0] + (b[0] - a[0]) * i / 24, a[1] + (b[1] - a[1]) * i / 24]));      // many points: the line follows the ground
  for (const w of ways) p.line(w, 3.4, C.gravel, { kind: KIND.gravel, hold: false });
  for (const w of ways) for (const o of [-0.72, 0.72]) p.line(w, 0.14, 0x4b4643, { offset: o });
  p.lift = 0;
}

/** car parks with their bays; returns where cars stand [x, z, heading, colour seed] and drivable car-park aisles/bays near the terminal */
function parks(p, data, groundY) {
  const cars = [], parkSlots = [], bays = []; p.lift = 0.32;
  data.parks.forEach((rings, id) => {
    const pts = pairs(rings[0], 0.1); let best = [0, 1, 0];
    pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best[0]) best = [l, (b[0] - a[0]) / l, (b[1] - a[1]) / l, a]; });
    const [, ux, uz, o] = best, uv = (x, z) => [(x - o[0]) * ux + (z - o[1]) * uz, -(x - o[0]) * uz + (z - o[1]) * ux + 1650.6];
    p.area(rings, C.park, KIND.parking, { scale: 0.1, uv });
    const inside = (x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i][1] > z) !== (pts[j][1] > z) && x < (pts[j][0] - pts[i][0]) * (z - pts[i][1]) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c; return c; };
    const us = pts.map((q) => uv(q[0], q[1])), u0 = Math.min(...us.map((q) => q[0])), u1 = Math.max(...us.map((q) => q[0])), v0 = Math.min(...us.map((q) => q[1])), v1 = Math.max(...us.map((q) => q[1]));
    const nearTerm = Math.hypot(o[0] - 680, o[1] + 760) < 420;
    const living = inside(715, -720);      // the car park across the avenue: its cars come and go (life/landside.js)
    const aisleH = Math.atan2(uz, ux);
    for (let r = Math.floor(v0 / 16.5); r * 16.5 < v1; r++) {
      const aisleW = r * 16.5 + 8.25 - 1650.6;
      const at = (a, b) => [o[0] + ux * a - uz * b, o[1] + uz * a + ux * b];
      let aStart = null, aEnd = null;
      if (nearTerm) {
        for (let u = u0 + 4; u < u1 - 4; u += 4) {
          if (inside(...at(u, aisleW))) { if (aStart === null) aStart = u; aEnd = u; }
        }
      }
      const hasAisle = nearTerm && aStart !== null && (aEnd - aStart) > 36;
      for (const row of [2.5, 14]) for (let k = Math.ceil(u0 / 2.5); k * 2.5 < u1; k++) {
        const u = k * 2.5 + 1.25, v = r * 16.5 + row;
        const w = v - 1650.6, [x, z] = at(u, w);
        if (![[-1, -2.2], [1, -2.2], [1, 2.2], [-1, 2.2]].every(([a, b]) => inside(...at(u + a, w + b)))) continue;
        if (living) { const [ax, az] = at(u, aisleW); if (az > -752 && az < -682) bays.push({ x, z, h: aisleH + (row < 8 ? -Math.PI / 2 : Math.PI / 2), ax, az }); continue; }
        if (hash(k + id * 331, r * 2 + (row > 5)) > 0.62) {
          // Empty bay beside a long terminal car-park aisle: reserve for live parking cars
          if (hasAisle && u > aStart + 8 && u < aEnd - 8 && parkSlots.length < 28 && hash(k * 11 + id, r * 7) < 0.18) {
            const [ax0, az0] = at(aStart + 2, aisleW), [ax1, az1] = at(aEnd - 2, aisleW), [amx, amz] = at(u, aisleW);
            parkSlots.push({ ax0, az0, ax1, az1, amx, amz, bx: x, bz: z, aisleH, bayH: aisleH + (row < 8 ? -Math.PI / 2 : Math.PI / 2) });
          }
          continue;
        }
        cars.push([x, z, aisleH + Math.PI / 2 * (hash(k, r + id) > 0.5 ? 1 : -1), hash(k * 7 + id, r * 13 + row)]);
      }
    }
  });
  p.lift = 0;
  const near = (b) => Math.hypot(b.x - 790, b.z + 690);
  return { cars, parkSlots, bays: bays.sort((a, b) => near(a) - near(b)).slice(0, 140) };
}

export function paintAirfield(p, { site, data, groundY, quality = 'medium' }) {
  for (const rings of data.fence) p.area(rings, C.grass, KIND.grass, { scale: 0.1 });
  const zones = Object.entries(data.paved);
  /* all the concrete is there from the first day, as at the real airport; a career only adds stands and buildings on it */
  for (const [, list] of zones) for (const rings of list) for (const r of rings) p.line(pairs(r, 0.1), 6, C.shoulder, { kind: KIND.asphalt, closed: true, hold: false });
  for (const [zone, list] of zones) for (const rings of list) p.area(rings, zone.startsWith('cargo') ? C.concrete : C.asphalt, zone.startsWith('cargo') ? KIND.concrete : KIND.asphalt, { scale: 0.1 });
  runway(p);
  const { cars, parkSlots, bays } = parks(p, data, groundY), paths = roads(p, data, groundY, quality); tram(p, data, quality);
  taxiLines(p, site);
  for (const s of STANDS) stand(p, s, data);
  busStops(p);
  return { cars, parkSlots, paths, bays };
}
