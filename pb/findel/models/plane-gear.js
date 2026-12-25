/* Landing gear: legs, bogies, wheels, doors. The leg swings in; its door goes with it. */
import { rgb, range, clamp } from './geo.js';
import { skinPatch } from './plane-body.js';

const TYRE = rgb(0x1d1e20), RIM = rgb(0xaab0b6), LEG = rgb(0xc9ced2), OLEO = [.85, .87, .9], DARK = rgb(0x17181b);

function wheel(b, [x, y, z], r, w, part, near, face, many) {
  const seg = near ? (many ? 9 : 14) : 7, prof = near ? (many ? [[-w / 2, r * .6], [-w * .32, r], [w * .32, r], [w / 2, r * .6]] : [[-w / 2, r * .58], [-w / 2, r * .86], [-w * .3, r], [w * .3, r], [w / 2, r * .86], [w / 2, r * .58]]) : [[-w / 2, r * .9], [w / 2, r * .9]];
  b.lathe([x, y, z], [0, 0, 1], prof, seg, { part, color: TYRE });
  if (!near) { b.poly(range(seg, 0, Math.PI * 2).slice(0, -1).map((a) => [x + Math.cos(a) * r * .9 * face, y + Math.sin(a) * r * .9, z + face * w / 2]), { part, color: RIM.map((c) => c * .4) }); return; }
  b.lathe([x, y, z + face * w * .5], [0, 0, face], [[-.02, r * .6], [-w * .16, r * .5], [-w * .1, r * .2], [.0, r * .16], [.001, .004]].filter((_, i) => !many || i !== 3), many ? 6 : 10, { part, color: RIM, out: [0, 0, face] });
}

function leg(b, { x, top, y, z, m, part, near, out }) {
  const r = m.r, axle = (m.gap / 2), foot = r;
  const mid = foot + (top - foot) * .45, s = r * .24;
  b.tube([x, top, z], [x, mid, z], s, s * .9, near ? 10 : 5, { part, color: LEG }); b.tube([x, mid, z], [x, foot, z], s * .62, s * .62, near ? 8 : 4, { part, color: OLEO });
  const rows = m.bogie > 1 ? range(m.bogie - 1, -m.base / 2, m.base / 2) : [0];
  if (m.bogie > 1) b.tube([x + m.base / 2, foot, z], [x - m.base / 2, foot, z], s * .6, s * .6, 6, { part, color: LEG });
  for (const dx of rows) {
    b.tube([x + dx, foot, z - axle], [x + dx, foot, z + axle], s * .45, s * .45, 6, { part, color: LEG, open: true });
    for (const d of [1, -1]) wheel(b, [x + dx, r, z + d * axle], r, m.w, part, near, d, m.bogie > 1);
  }
  if (!near || m.bogie > 1) return;
  b.tube([x - s * 1.2, mid, z], [x - s * 2.4, (mid + foot) / 2 + .05, z], s * .3, s * .3, 5, { part, color: LEG }); b.tube([x - s * 2.4, (mid + foot) / 2 + .05, z], [x - s * .8, foot + s * .8, z], s * .3, s * .3, 5, { part, color: LEG });
}

export function buildGear(b, f, uvSide, parts, near) {
  const { spec } = f, { nose, main } = spec.gear, cy = spec.body.cy, nx = spec.gearX - nose.X, sec = f.half(nose.X), top = cy + sec.bot + sec.w * .28;
  const swing = parts.add('noseGear', [nx, top, 0], [0, 0, 1]), steer = parts.add('steer', [nx, top, 0], [0, 1, 0], swing);
  leg(b, { x: nx, top, z: 0, m: { ...nose, bogie: 1, gap: nose.w * 1.75 }, part: steer, near });
  if (near) {
    b.tube([nx + nose.r * 2.6, top - .05, 0], [nx + .05, nose.r + (top - nose.r) * .5, 0], .05, .05, 6, { part: swing, color: LEG });
    b.box([.12, .26, .5], { at: [nx + .16, nose.r + (top - nose.r) * .55, 0], bevel: .03, part: steer, color: [.7, .72, .74] });
    const half = Math.max(.32, nose.w * 1.35), back = nose.X + nose.r * 1.3, front = nose.X - (top - nose.r) - nose.r * 1.2, phi = -Math.acos(clamp(half / sec.w));
    for (const side of [1, -1]) {
      const y = cy + f.yz(nose.X, phi)[0], door = parts.add('noseDoor' + (side > 0 ? 'R' : 'L'), [nx, y, half * side], [1, 0, 0]);
      const box = [[front, -Math.PI / 2 + .001], [back, -Math.PI / 2 + .001], [back, phi], [front, phi]];
      skinPatch(b, f, side, box, .004, 3, 2, { color: DARK, part: parts.add('well', [nx, y, 0]) });
      skinPatch(b, f, side, box, .012, 3, 2, { uv: uvSide(side), color: [.8, .8, .8], part: door }); skinPatch(b, f, side, box, .01, 3, 2, { color: rgb(0xb8bdb8), part: door, out: [0, 1, 0] });
    }
  }
  main.forEach((m, k) => { for (const side of [1, -1]) {
    const x = m.dX ? -m.dX : 0, y1 = cy + m.top, along = m.retract === 'aft' || m.retract === 'fwd';
    const part = parts.add('main' + k + (side > 0 ? 'R' : 'L'), [x, y1, m.z * side], along ? [0, 0, 1] : [1, 0, 0]);
    leg(b, { x, top: y1, z: m.z * side, m, part, near });
    if (!near) return;
    b.tube([x, y1 - (y1 - m.r) * .42, m.z * side], [x + .05, y1 - .02, (m.z - (along ? 0 : m.r * 2.2)) * side], m.r * .13, m.r * .13, 6, { part, color: LEG });
    if (!along) { const zo = (m.z + m.r * .52) * side, h = (y1 - m.r) * .62; b.box([m.r * 1.7, h, .06], { at: [x, y1 - h * .52, zo], bevel: .03, part, uv: null, color: [.86, .87, .88] }); }
    else if (m.retract === 'aft') for (const s of [1, -1]) b.box([m.r * 3.1, .52, .04], { at: [x - m.r * .9, y1 - .56, m.z * side + s * .52], bevel: .02, part: parts.add('mainDoor', [x, y1, 0]), color: [.8, .81, .83] });
  } });
}

/* pose of all gear parts for gear = 0 (up) .. 1 (down): doors first, then the legs */
export function poseGear(rig, by, spec, v) {
  const open = clamp(v * 4), out = clamp((v - .15) / .85), ease = out * out * (3 - 2 * out), up = (1 - ease) * Math.PI / 2, gone = v < .03 ? 0 : 1;
  rig.set(by.noseGear, up, gone); if (by.well !== undefined) { rig.set(by.well, 0, v > .02 ? 1 : 0); rig.set(by.noseDoorR, -open * 1.75 * -1); rig.set(by.noseDoorL, -open * 1.75); }
  if (by.mainDoor !== undefined) rig.set(by.mainDoor, 0, v > .1 ? 1 : 0);
  spec.gear.main.forEach((m, k) => { for (const s of ['R', 'L']) { const i = by['main' + k + s]; rig.set(i, m.retract === 'aft' ? -up : m.retract === 'fwd' ? up : (s === 'R' ? up : -up), gone); } });
}
