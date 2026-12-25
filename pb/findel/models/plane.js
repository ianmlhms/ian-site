/* One aircraft: shared geometry per type (near and far), painted atlas per livery, own small state for the moving parts. */
import { TYPES, anchorPoints } from './types.js';
import { Builder, lerp, clamp, range, rgb } from './geo.js';
import { PartList, createRig, riggedMesh } from './rig.js';
import { buildFuselage, buildCockpitGlass, buildWindows, sideUv, skinPatch } from './plane-body.js';
import { buildFoil, wingFrame, stabFrame, finFrame, outFinFrame, foilPoint, hinge } from './foil.js';
import { buildEngine, engineSpots } from './plane-engines.js';
import { buildHeliParts } from './plane-heli.js';
import { buildGear, poseGear } from './plane-gear.js';
import { makeAtlas, paintLivery, paintGlow } from './livery.js';
import { AIRLINE_ART } from './livery-art.js';
import { skinMaterial, glassMaterial, propBlurMaterial } from './materials.js';
import { lampGeometry, lampMesh, LAMP } from './lights.js';

const GLASS = [.03, .045, .07], CABIN = rgb(0xffe2b0);
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

function buildLevel(spec, atlas, parts, near, cargo) {
  const f = atlas.f, b = new Builder(atlas.white), glass = new Builder(), blur = new Builder(), uvSide = sideUv(atlas, spec);
  buildFuselage(b, f, uvSide, near, parts); buildCockpitGlass(near ? glass : b, f, near, { color: GLASS, glow: .1 });
  if (near && spec.windows) buildWindows(glass, cargo ? { ...f, spec: { ...spec, windows: spec.windows.upper && { ...spec.windows, ...spec.windows.upper, upper: null } }, point: f.point.bind(f), phiAt: f.phiAt.bind(f) } : f, seeded(77));
  if (spec.heli) {
    buildHeliParts(b, blur, spec, atlas, parts, near);
    buildFin(b, spec, atlas, parts, uvSide(-1), near);
  } else {
    for (const side of [1, -1]) { buildWing(b, spec, atlas, parts, side, near); buildStab(b, spec, atlas, parts, side, near); }
    buildFin(b, spec, atlas, parts, uvSide(-1), near);
    for (const spot of engineSpots(spec)) buildEngine(b, blur, spec, spot, atlas, parts, near);
  }
  buildGear(b, f, uvSide, parts, near); if (near) { buildDoors(b, f, uvSide, parts, cargo); if (!spec.heli) antennas(b, f); }
  return { b, glass, blur };
}

function buildWing(b, spec, atlas, parts, side, near) {
  const frame = wingFrame(spec, side), w = spec.wing, S = side > 0 ? 'R' : 'L', tip = frame.tip, end = frame.end, cuts = [];
  w.flap.forEach(([t0, t1, c], i) => cuts.push({ t0, t1, c, name: 'flap' + S + i })); cuts.push({ t0: w.aileron[0], t1: w.aileron[1], c: w.aileron[2], name: 'ail' + S });
  for (const cut of cuts) { const h = hinge(frame, cut); cut.part = parts.add(cut.name, h.pivot, h.axis); }
  const start = w.high ? 0 : spec.body.w * .3;
  buildFoil(b, frame, { t0: start, t1: tip, step: near ? tip / 9 : tip / 2, near, chordSteps: near ? 7 : 3, cuts, uv: (t, c, s) => (s > 0 ? atlas.wingUp : atlas.wingLow)(t / end, c), colorUp: [1, 1, 1], colorLow: [.88, .89, .9], closeTip: !spec.winglet });
  if (spec.winglet) buildFoil(b, frame, { t0: tip, t1: end, step: (end - tip) / (near ? 8 : 3), near, chordSteps: near ? 7 : 3, uv: (t, c, s) => (s > 0 ? atlas.letIn : atlas.letOut)(side > 0 === s > 0 ? 1 - c : c, 1 - (t - tip) / (end - tip)), colorUp: [1, 1, 1], colorLow: [1, 1, 1] });
  if (!near || w.high) return;
  /* flap track fairings under the wing */
  for (const k of [.24, .42, .6]) {
    const t = tip * k, fr = frame(t), ch = fr.chord, r = ch * .035 + .06, len = ch * .52, y = foilPoint(frame, t, .7, -1)[1];
    b.surf((u, v) => { const p = Math.sin(Math.PI * clamp(u * .97 + .015)) ** .6, x = fr.le[0] - ch * .56 - u * len; return [x, y + r * .2 - Math.cos(v) * p * r * 1.5, fr.le[2] + Math.sin(v) * p * r]; }, range(6), range(6, -1.75, 1.75), { out: (p) => [0, p[1] - y - r, p[2] - fr.le[2]], color: [.78, .8, .82] });
  }
}

function buildStab(b, spec, atlas, parts, side, near) {
  const frame = stabFrame(spec, side), S = side > 0 ? 'R' : 'L', cut = { t0: spec.stab.tee ? .35 : spec.body.w * .3, t1: frame.end * .96, c: .7 }, h = hinge(frame, cut); cut.part = parts.add('elev' + S, h.pivot, h.axis);
  buildFoil(b, frame, { t0: 0, t1: frame.end, step: frame.end / (near ? 4 : 1), near, chordSteps: near ? 7 : 3, cuts: [cut], uv: (t, c) => atlas.stab(t / frame.end, c), colorUp: [1, 1, 1], colorLow: [.86, .87, .89] });
}

function buildFin(b, spec, atlas, parts, uvLeft, near) {
  const frame = finFrame(spec), low = spec.engines.some((e) => e.tailMount) ? spec.fin.top * .56 : spec.heli ? spec.fin.top : spec.body.h * .5 + .35;
  const cuts = [];
  if (!spec.heli) {
    const cut = { t0: low, t1: frame.end * .975, c: .68 }, h = hinge(frame, cut), a = foilPoint(frame, cut.t0, .68, 0), e = foilPoint(frame, cut.t1, .68, 0);
    cut.part = parts.add('rudder', h.pivot, [e[0] - a[0], e[1] - a[1], 0]); cuts.push(cut);
  }
  buildFoil(b, frame, { t0: frame.start, t1: frame.end, step: (frame.end - frame.start) / (near ? 8 : 2), near, chordSteps: near ? 7 : 3, cuts, uv: (t, c, s) => uvLeft(foilPoint(frame, t, c, s)), colorUp: [1, 1, 1], colorLow: [1, 1, 1] });
  if (spec.fin.triple) {
    const f0 = spec.body.h * .52, f1 = spec.fin.top - .08, cf = finFrame(spec);
    for (const side of [1, -1]) {
      const of = outFinFrame(spec, side), S = side > 0 ? 'R' : 'L', ocut = { t0: lerp(of.start, of.end, .12), t1: lerp(of.start, of.end, .88), c: .68 }, oh = hinge(of, ocut);
      const oa = foilPoint(of, ocut.t0, .68, 0), oe = foilPoint(of, ocut.t1, .68, 0);
      ocut.part = parts.add('rudder' + S, oh.pivot, [oe[0] - oa[0], oe[1] - oa[1], 0]);
      buildFoil(b, of, {
        t0: of.start, t1: of.end, step: (of.end - of.start) / (near ? 6 : 2), near, chordSteps: near ? 5 : 2, cuts: [ocut],
        uv: (t, c) => { const u = clamp((t - of.start) / (of.end - of.start)), y = lerp(f0, f1, u), fr = cf(y); return uvLeft([fr.le[0] - fr.chord * c, spec.body.cy + y, 0]); },
        colorUp: [1, 1, 1], colorLow: [1, 1, 1],
      });
    }
  }
  if (!spec.stab.tee) return;
  const y = spec.body.cy + spec.fin.top - .1, x = spec.gearX - spec.stab.X + .55, len = spec.stab.chord + 1.2;
  b.surf((u, v) => { const r = .27 * Math.sin(Math.PI * clamp(u * .96 + .02)) ** .55; return [x - u * len, y + Math.cos(v) * r * 1.15, Math.sin(v) * r]; }, range(near ? 9 : 4), range(near ? 10 : 6, 0, Math.PI * 2), { out: (p) => [0, p[1] - y, p[2]], uv: () => atlas.stab(.5, .5) });
}

/* Doors: closed they are only painted; open, a lit doorway shows and the door stands beside it */
function buildDoors(b, f, uvSide, parts, cargo) {
  const { spec } = f, d = spec.doors, make = (name, X, side, w, y0, y1, up) => {
    const p0 = f.phiAt(X, y0), p1 = f.phiAt(X, y1), box = (k) => [[X - w / 2 * k, p0], [X + w / 2 * k, p0], [X + w / 2 * k, p1], [X - w / 2 * k, p1]], top = f.point(X, p1, side);
    skinPatch(b, f, side, box(.97), .02, 2, 5, { color: (p) => CABIN.map((c) => c * lerp(.1, .42, clamp((p[1] - spec.body.cy - y0) / (y1 - y0)))), part: parts.add('hole' + name, f.point(X, (p0 + p1) / 2, side)) });
    const part = parts.add('door' + name, up ? top : f.point(X, (p0 + p1) / 2, side), [1, 0, 0]);
    skinPatch(b, f, side, box(1), .05, 3, 6, { uv: uvSide(side), part }); skinPatch(b, f, side, box(1), .045, 3, 6, { color: rgb(0xc8ccca), part, out: [0, 0, -side] });
  };
  if (d.noseX) { if (d.cargo) make('cargo', (d.cargo.X0 + d.cargo.X1) / 2, -1, d.cargo.X1 - d.cargo.X0, d.cargo.y0, d.cargo.y1, true); return; }
  make('front', d.front, -1, d.w, d.sill, d.sill + d.h); if (d.slide) make('rear', d.front, 1, d.w, d.sill, d.sill + d.h);
  else if (d.rear && !cargo) make('rear', d.rear, -1, d.w, d.sill, d.sill + d.h);
  if (d.cargo) make('cargo', (d.cargo.X0 + d.cargo.X1) / 2, -1, d.cargo.X1 - d.cargo.X0, d.cargo.y0, d.cargo.y1, true);
  if (spec.size === 'S') { if (d.hold) make('hold', d.hold, 1, spec.heli ? .75 : 1.1, spec.heli ? -.55 : d.sill, (spec.heli ? -.55 : d.sill) + (spec.heli ? .85 : 1.35), true); }
  else for (const [n, X] of [['holdA', d.hold], ['holdB', d.holdRear]]) make(n, X, 1, spec.length > 50 ? 2.7 : 1.8, -spec.body.h * .43, -spec.body.h * .14, true);
}

function antennas(b, f) {
  const { spec } = f, x = spec.gearX, cy = spec.body.cy;
  for (const k of [.27, .56]) for (const s of [1, -1]) { const X = spec.length * k, y = cy + f.crownY(X) - .03; b.surf((u, v) => [x - X - u * lerp(.5, .28, v) - v * .22, y + v * .38, s * .035 * Math.sin(Math.PI * u) * (1 - v * .5)], [0, .5, 1], [0, 1], { out: [0, 0, s], color: [.8, .82, .84] }); }
  if (spec.length > 34 && !spec.upperDeck) { const X = spec.length * .4, y = cy + f.crownY(X); b.surf((u, v) => { const r = Math.sin(Math.PI * clamp(u * .96 + .02)) ** .5; return [x - X - u * 2.6, y - .06 + Math.sin(v) * r * .3, Math.cos(v) * r * .62]; }, range(7), range(6, 0, Math.PI), { out: [0, 1, 0], color: [.93, .94, .95] }); }
}

/* ---- shared per type / livery ---- */
const types = new Map(), liveries = new Map(), glows = new Map();
function typeAssets(THREE, type, cargo) {
  const key = type + (cargo ? '-c' : ''); if (types.has(key)) return types.get(key);
  const spec = TYPES[type], atlas = makeAtlas(spec), parts = new PartList(), near = buildLevel(spec, atlas, parts, true, cargo), far = buildLevel(spec, atlas, parts, false, cargo);
  const out = { spec, atlas, parts, near: near.b.geometry(THREE), glass: near.glass.geometry(THREE, { glow: true }), far: far.b.geometry(THREE), blur: near.blur.tris ? near.blur.geometry(THREE) : null, lamps: lampGeometry(THREE, ...planeLamps(spec, atlas.f)) };
  out.stats = { near: near.b.tris + near.glass.tris + near.blur.tris, far: far.b.tris + near.blur.tris }; types.set(key, out); return out;
}

function planeLamps(spec, f) {
  const x = spec.gearX, cy = spec.body.cy, k = spec.length > 50 ? 1.35 : spec.size === 'S' ? .8 : 1, out = [], beams = [], nose = spec.gear.nose;
  if (spec.heli) {
    for (const side of [1, -1]) {
      const tip = [x - 5.8, cy - .62, side * 1.84];
      out.push({ at: tip, tint: side > 0 ? [.1, 1, .35] : [1, .1, .06], size: .45, kind: LAMP.nav, aim: [.7, 0, side * .7] }, { at: tip, tint: [1, 1, 1], size: 1.5, kind: LAMP.strobe, aim: [0, 0, side] });
    }
    const lamp = [x - 1.1, cy - 1.14, 0]; out.push({ at: lamp, tint: [1, .97, .88], size: 1.4, kind: LAMP.landing, aim: [1, 0, 0] }); beams.push({ at: lamp, to: [lamp[0] + 24, .35, 0], r: 3.0 });
    out.push({ at: [x - f.L - .2, cy + spec.fin.top, 0], tint: [1, .12, .06], size: 1.4, kind: LAMP.beacon }, { at: [x - 9.85, cy + .96, 0], tint: [1, .12, .06], size: 1.3, kind: LAMP.beacon });
    out.push({ at: [x - f.L - .35, cy + .4, 0], tint: [1, 1, .95], size: .36, kind: LAMP.nav, aim: [-1, 0, 0] });
    out.push({ at: [x - nose.X + .25, nose.r + .28, 0], tint: [1, .97, .88], size: .9, kind: LAMP.taxi, aim: [1, 0, 0] });
    return [out, beams];
  }
  for (const side of [1, -1]) {
    const w = wingFrame(spec, side), t = foilPoint(w, w.tip * .995, .06, 0), end = foilPoint(w, w.tip * .995, .96, 0), root = w(spec.body.w * .5 + (spec.wing.high ? 1.2 : .9)).le;
    out.push({ at: t, tint: side > 0 ? [.1, 1, .35] : [1, .1, .06], size: .5 * k, kind: LAMP.nav, aim: [.7, 0, side * .7] }, { at: t, tint: [1, 1, 1], size: 2.1 * k, kind: LAMP.strobe, aim: [0, 0, side] }, { at: end, tint: [1, 1, .95], size: .36 * k, kind: LAMP.nav, aim: [-1, 0, 0] });
    const lamp = [root[0] + .15, root[1] - .05, root[2]]; out.push({ at: lamp, tint: [1, .96, .84], size: 1.7 * k, kind: LAMP.landing, aim: [1, 0, 0] }); beams.push({ at: lamp, to: [lamp[0] + 34 * k, .4, lamp[2] + side * 2], r: 4.2 * k });
  }
  out.push({ at: [x - spec.length - .05, cy + f.half(spec.length).yc + .1, 0], tint: [1, 1, .95], size: .42 * k, kind: LAMP.nav, aim: [-1, 0, 0] });
  const X = spec.length * .46; out.push({ at: [x - X, cy + f.crownY(X) + .16, 0], tint: [1, .1, .05], size: 1.7 * k, kind: LAMP.beacon }, { at: [x - X, cy + f.bottom - .12, 0], tint: [1, .1, .05], size: 1.7 * k, kind: LAMP.beacon });
  out.push({ at: [x - nose.X + .3, nose.r + (cy - spec.body.h / 2 - nose.r) * .6 + .1, 0], tint: [1, .97, .88], size: 1.15 * k, kind: LAMP.taxi, aim: [1, 0, 0] });
  return [out, beams];
}

function texture(THREE, canvas, aniso = 4) { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; }
const HI_MAX = { low: 0, medium: 3, high: 8 }; let clockHi = 0, lastPaint = -1e9;
function livery(THREE, type, airline, quality) {
  const key = type + airline; let l = liveries.get(key);
  if (!l) { const cv = document.createElement('canvas'); paintLivery(cv, type, airline, .5); l = { type, airline, base: texture(THREE, cv, 4), hi: null, used: 0 }; liveries.set(key, l); }
  l.quality = quality; return l;
}
/* sharp 2048 atlas only for planes seen close up: at most one is painted every 150 ms, the oldest ones go again */
function sharpMap(THREE, l) {
  l.used = ++clockHi; if (l.hi) return l.hi; const max = HI_MAX[l.quality] ?? 3, now = performance.now(); if (!max || now - lastPaint < 150) return l.base;
  const held = [...liveries.values()].filter((o) => o.hi).sort((a, b) => a.used - b.used); while (held.length >= max) { const o = held.shift(); if (clockHi - o.used < 60 * max) return l.base; o.hi.dispose(); o.hi = null; }
  const cv = document.createElement('canvas'); paintLivery(cv, l.type, l.airline, 1); lastPaint = now; return (l.hi = texture(THREE, cv, 8));
}
function glowMap(THREE, type, cargo) { const key = type + cargo; if (!glows.has(key)) { const cv = document.createElement('canvas'); paintGlow(cv, type, cargo); glows.set(key, texture(THREE, cv, 1)); } return glows.get(key); }

const NEAR_LENGTHS = { low: 1.6, medium: 2.4, high: 4 };
export function createPlane(THREE, { type, airline = 'gutland', quality = 'medium', level = 'auto' }) {
  if (!TYPES[type]) throw new Error('unknown plane type ' + type);
  const cargo = !!(TYPES[type].cargo || AIRLINE_ART[airline]?.cargo), a = typeAssets(THREE, type, cargo), spec = a.spec, l = livery(THREE, type, airline, quality), glow = glowMap(THREE, type, cargo), rig = createRig(THREE, a.parts), by = a.parts.byName;
  const metal = !!(spec.metal && !(typeof airline === 'string' && airline.startsWith('special-')));
  const nearMat = skinMaterial(THREE, l.base, glow, metal), farMat = skinMaterial(THREE, l.base, glow, metal), glassMat = glassMaterial(THREE), blurMat = a.blur && propBlurMaterial(THREE);
  const root = new THREE.Group(), near = new THREE.Group(), far = riggedMesh(THREE, a.far, farMat, rig), skin = riggedMesh(THREE, a.near, nearMat, rig), glass = riggedMesh(THREE, a.glass, glassMat, rig);
  glass.castShadow = false; near.add(skin, glass); skin.onBeforeRender = () => { nearMat.map = sharpMap(THREE, l); };
  if (level === 'auto') { const lod = new THREE.LOD(); lod.addLevel(near, 0); lod.addLevel(far, spec.length * (NEAR_LENGTHS[quality] ?? 2.4) + 20, .06); root.add(lod); } else root.add(level === 'near' ? near : far);
  const blur = a.blur && riggedMesh(THREE, a.blur, blurMat, rig); if (blur) { blur.castShadow = blur.receiveShadow = false; blur.visible = false; blur.renderOrder = 3; root.add(blur); }
  const lamps = lampMesh(THREE, a.lamps); root.add(lamps.mesh);
  const anim = planeAnim({ rig, by, spec, lamps, blur, blurMat, setCabin: (v) => { nearMat.emissiveIntensity = farMat.emissiveIntensity = v * 1.1; glassMat.emissiveIntensity = v * 1.25; } });
  anim.dispose = () => { for (const m of [nearMat, farMat, glassMat, blurMat, lamps.mesh.material]) m?.dispose(); rig.dispose(); };
  root.userData = { anim, spec, type, airline, stats: a.stats, anchors: Object.fromEntries(Object.entries(anchorPoints(spec)).map(([k, v]) => [k, new THREE.Vector3(...v)])) };
  anim.gear(1); anim.engines(0, 0); anim.doors(0); return root;
}

function planeAnim({ rig, by, spec, lamps, blur, blurMat, setCabin }) {
  const engines = engineSpots(spec), prop = !!(spec.engines[0].prop || spec.heli), heli = !!spec.heli, S = ['R', 'L'], P = lamps.power; let spin = 0, speed = 0, gearDown = 1, cabin = -1;
  const surface = (name, v) => { if (by[name] !== undefined) rig.set(by[name], v); };
  return {
    /* 0 up .. 1 down */
    gear(v) { gearDown = clamp(v); poseGear(rig, by, spec, gearDown); },
    /* 0 clean .. 1 landing: the flaps run out and back, then turn down */
    flaps(v) { if (heli) return; const q = clamp(v); for (const s of S) spec.wing.flap.forEach(([t0, , c], i) => { const st = spec.wing.stations, ch = lerp(st[1][2], st[2][2], clamp((t0 - st[1][0]) / (st[2][0] - st[1][0]))) * (1 - c) * (i ? 1 : 1.35); rig.set(by['flap' + s + i], q * .62, 1, -ch * .42 * Math.min(1, q * 1.6), -ch * .13 * q, 0); }); },
    /* power 0..1, 0 = off. dt in seconds */
    engines(power, dt = 0) {
      speed += (clamp(power) - speed) * Math.min(1, dt * 1.6); if (dt === 0) speed = clamp(power);
      const run = speed > .02 ? .25 + speed * .75 : speed * 12; spin = (spin + dt * run * (heli ? 22 : prop ? 26 : 15)) % (Math.PI * 2); const fast = clamp((run - .2) * 5);
      if (heli) {
        if (dt) { rig.set(by.fan0, spin, 1); rig.set(by.fan1, spin * 3.1, fast > .72 ? 0 : 1); }
        rig.set(by.blur0, spin * .28, fast > .35 ? 1 : 0); rig.set(by.blur1, spin * .65, fast > .35 ? 1 : 0);
      } else engines.forEach((e) => { const dir = e.side; if (dt) rig.set(by['fan' + e.id], spin * dir + e.id, prop && fast > .6 ? 0 : 1); if (prop) rig.set(by['cone' + e.id], spin * dir); if (by['blur' + e.id] !== undefined) rig.set(by['blur' + e.id], prop ? spin * .31 : 0, fast > .5 ? 1 : 0); });
      if (blur) { blur.visible = fast > .02; blurMat.opacity = fast * (heli ? .45 : .9); }
    },
    lights({ nav = 0, beacon = 0, landing = 0, cabin: c = 0 } = {}, t = 0) {
      const flash = (p, w, off = 0) => { const q = ((t + off) % p + p) % p; return q < w ? 1 : 0; };
      P[LAMP.nav] = +nav; P[LAMP.beacon] = beacon * Math.max(0, Math.sin(t * 5.2)) ** 6 * 1.6; P[LAMP.landing] = +landing; P[LAMP.taxi] = Math.max(+landing, nav * .5 * (speed > .02)) * (gearDown > .6 ? 1 : 0); P[LAMP.strobe] = landing * Math.max(flash(1.1, .06), flash(1.1, .05, .16)) * 1.6; P[LAMP.beam] = landing * clamp(c * 1.2); lamps.refresh();
      if (c !== cabin) { cabin = c; setCabin(c); }
    },
    /* passenger doors, holds, cargo and nose door together */
    doors(v) {
      const q = clamp(v), out = clamp(q * 3), slide = clamp((q - .25) / .75), big = spec.doors.noseX ? 1 : 0; if (big && by.nose !== undefined) rig.set(by.nose, q * q * (3 - 2 * q) * 1.38);
      for (const n of ['front', 'rear']) if (by['door' + n] !== undefined) {
        const s = spec.doors.slide && n === 'rear' ? 1 : -1;
        rig.set(by['hole' + n], 0, q > .02 ? 1 : 0); rig.set(by['door' + n], 0, q > .02 ? 1 : 0, (spec.doors.slide ? -slide : slide) * spec.doors.w * 1.05, 0, s * out * .18);
      }
      for (const n of ['hold', 'holdA', 'holdB', 'cargo']) if (by['door' + n] !== undefined) { const side = n === 'cargo' ? -1 : 1; rig.set(by['hole' + n], 0, q > .02 ? 1 : 0); rig.set(by['door' + n], -side * q * (n === 'cargo' ? 2.4 : 2.1), q > .02 ? 1 : 0, 0, .02, 0); }
    },
    steer(rad) { rig.set(by.steer, -rad); },
    /* controls -1..1: rudder + = nose right, elevator + = nose up, aileron + = roll right */
    rudder(v) { surface('rudder', v * .42); surface('rudderR', v * .42); surface('rudderL', v * .42); }, elevator(v) { surface('elevR', -v * .4); surface('elevL', -v * .4); }, aileron(v) { surface('ailR', -v * .36); surface('ailL', v * .36); },
  };
}
