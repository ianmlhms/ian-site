/* The Luxtram of Lux Drive on screen: the track (a slab or a grass bed with two rails, embedded in the street where the tram
 * shares it), the catenary (poles and the contact wire), the platforms with their shelters, and the vehicles.
 *
 * The rails are built from the SAME centre lines the vehicles run on (tram-network.js), so a tram is on its rails exactly.
 * The track is built in chunks when the car comes near and only drawn close by (a rail is 7 cm wide: a mile away it is not
 * there); building a chunk reads the ground, which is not free, so the work is spread over frames with a time budget.
 * The vehicles are those of Lux Drive: the detailed trams near the camera (their solid parts and their glass) and the simple ones
 * far away, three draw calls at most, and a box per module that only the sun sees. */
import { TRAM } from './config.js';
import { discard } from './discard.js';
import { PartBuilder } from './part-builder.js';
import { createPartMaterial } from './part-material.js';
import { buildPole, buildShelter } from './tram-parts.js';
import { buildTramBody, FIRST_BOGIE, MATRICES } from '../lux-drive/tram-body.js';
import { createTramMaterials } from '../lux-drive/tram-material.js';
import { sidings } from './tram-profile.js';
import { PAINT_LIGHT_GLSL } from './light-glsl.js';

const THREE = window.THREE;
const MOVING = 2;                   // the layer of sun-shadow.js
const DEFAULT_SHOW_RADIUS = 700;    // m: a chunk of track is drawn while the camera is this close (the quality level sets it: quality.railRadius)
const BUILD_MARGIN = 60;            // m: and built a little earlier, so it is there when it is needed
const BUDGET_MS = 1.8;              // ms of building per frame
const SECTION_STEP = 3;             // m between the cross sections of the track mesh
const SPANS = [38, 30, 24, 19, 15, 12, 10];   // m between two poles: the longest whose straight wire stays over the track
const WIRE_OFF = 0.3, WIRE_HIGH = 0.12, WIRE_SAG = 0.07, STAGGER = 0.14;      // m: how far the wire may leave the middle and its height, its sag, its zigzag
const POLE_PLACES = [1, 1.3, 1.65, 2.05, 2.6, 3.2];   // times the normal distance from the track, where a road or a platform is in the way
const NEAR_TRAM = 110;              // m: with seats and people inside
const HALF_BED = 1.45;              // m: half the width of the slab / grass bed
const GROOVE = 0.16;                // m: the dark groove around a rail
const BED_EDGE_TOLERANCE = 0.6;     // m: on a deck, an edge of the bed that differs from the middle by more than this is off the deck
const BED_LIFT = 0.03;              // m: the bed over the ground (the ground is a 1 m lattice, the bed a 2 m ribbon)
const COL = {
  slab: [0.60, 0.61, 0.60], slabDark: [0.50, 0.51, 0.51], sett: [0.60, 0.575, 0.535], grass: [0.35, 0.50, 0.24], groove: [0.24, 0.25, 0.26], rail: [0.40, 0.41, 0.43],
  railTop: [0.66, 0.67, 0.69], wire: [0.17, 0.17, 0.19], platform: [0.74, 0.73, 0.70], platformEdge: [0.88, 0.80, 0.30], platformSide: [0.58, 0.57, 0.55],
};

/** The setts of a section: the sett colour with a faint shade of its own (+-2.5 %, a stable hash of the section). */
function settShade(key) {
  const h = Math.sin(key * 12.9898) * 43758.5453;
  const f = 0.975 + 0.05 * (h - Math.floor(h));
  return [COL.sett[0] * f, COL.sett[1] * f, COL.sett[2] * f];
}

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const UNDER = 0.006;                                                     // m: a crossover lies under the bed of the track it joins
export function createTramView({ scene, network, sim, surface, railGround, env, quality = {} }) {
  const material = createPartMaterial(env);
  const bedMaterial = createPartMaterial(env, { offset: -2 });

  const road = { sdCar: 9, sdPave: 9 };
  const group = new THREE.Group();
  scene.add(group);

  // ---- the polylines of the track: the two tracks of the line, and the rails of the network that are not on them
  const lines = network.tracks.map((t) => ({ pts: t.pts, track: t, wire: true }));
  for (const { pts, levels } of sidings(network, railGround)) lines.push({ pts, levels, track: null, wire: false });

  for (const line of lines) if (line.wire) line.supports = wireSupports(line.track);

  // ---- the chunks: pieces of a polyline of about TRAM.chunk metres
  const chunks = [];
  for (const line of lines) {
    const n = line.pts.length / 2;
    const per = Math.max(2, Math.round(TRAM.chunk / 3 / 1));             // points (1 m apart on a track) per chunk
    for (let a = 0; a < n - 1; a += per) {
      const b = Math.min(n - 1, a + per);
      let cx = 0, cz = 0;
      for (let i = a; i <= b; i++) { cx += line.pts[i * 2]; cz += line.pts[i * 2 + 1]; }
      chunks.push({ line, a, b, cx: cx / (b - a + 1), cz: cz / (b - a + 1), mesh: null, state: 'idle', job: null, radius: (b - a) / 2 + 30 });
    }
  }

  function* buildChunk(chunk) {
    const { line, a, b } = chunk;
    const bed = new PartBuilder();
    const wire = new PartBuilder();
    const pts = line.pts;
    // the sample points: every SECTION_STEP metres (the points are about 1 m apart on a track, more on a raw way)
    const idx = [];
    let acc = 0;
    idx.push(a);
    for (let i = a + 1; i <= b; i++) {
      acc += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
      if (acc >= SECTION_STEP || i === b) { idx.push(i); acc = 0; }
    }
    const prevI = (k) => idx[Math.max(0, k - 1)], nextI = (k) => idx[Math.min(idx.length - 1, k + 1)];
    const sections = [];
    let last = 0;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      const px = pts[prevI(k) * 2], pz = pts[prevI(k) * 2 + 1], qx = pts[nextI(k) * 2], qz = pts[nextI(k) * 2 + 1];
      let tx = qx - px, tz = qz - pz;
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const x = pts[i * 2], z = pts[i * 2 + 1];
      const rx = -tz, rz = tx;                                                   // to the right of the travel direction
      const yc = line.track ? line.track.level(line.track.cum[i]) : line.levels[i] - UNDER;
      const onDeck = yc - surface.height(x, z) > 0.4;                             // on a bridge: a slab, never a lawn in the air
      // the bed is 2.9 m wide, the baked deck of a bridge may be narrower than the track's offset: an edge that falls off the deck finds the
      // valley floor 60 m down and the slab would hang there as a grey wall under the whole bridge (the Pont Rouge).  On a deck the bed is level with it.
      const edgeY = (ex, ez) => { const y = railGround(ex, ez, tx, tz); return onDeck||Math.abs(y-yc)>BED_EDGE_TOLERANCE ? yc : Math.max(yc-.055,Math.min(yc+.055,y)); };
      const yl = edgeY(x - rx * HALF_BED, z - rz * HALF_BED), yr = edgeY(x + rx * HALF_BED, z + rz * HALF_BED);
      surface.roadInfoAt(x, z, road);
      // the tram shares the street (a slab, the rails are embedded) or runs on paving in the city; only in the open it has a grass bed
      const onRoad = onDeck || road.sdCar < 0.6 || road.sdPave < 0.3;
      sections.push({ x, z, tx, tz, rx, rz, yc, yl, yr, onRoad, onDeck, along: last });
      if (k > 0) last += Math.hypot(x - sections[k - 1].x, z - sections[k - 1].z);
      if (k % 8 === 7) yield;
    }
    // the bed, the grooves, the rails
    const yAt = (s, lat) => (lat < 0 ? s.yc + (s.yl - s.yc) * (-lat / HALF_BED) : s.yc + (s.yr - s.yc) * (lat / HALF_BED));
    const P = (s, lat, lift) => [s.x + s.rx * lat, yAt(s, lat) + lift, s.z + s.rz * lat];
    const half = TRAM.gauge / 2 + TRAM.railWidth / 2;
    const strip = (s0, s1, l0, l1, lift, c0, c1) => {
      b2(bed, P(s0, l0, lift), P(s1, l0, lift), P(s1, l1, lift), P(s0, l1, lift), c0, c1);
    };
    for (let k = 0; k + 1 < sections.length; k++) {
      const s0 = sections[k], s1 = sections[k + 1];
      // On a bridge the bed is a concrete slab; in the streets of the city the rails lie in granite setts like the paving round them (city12, QA3 section 3
      // item 8: the photographs of the Avenue de la Liberté and the Bd Royal show warm grey setts the whole width, no grey concrete blocks): a calm colour
      // with a faint shade per section, not the alternating 4 m slabs.
      const paved = s0.onRoad || s1.onRoad;
      const deck = s0.onDeck || s1.onDeck;
      const sett = settShade(chunk.cx + k * 7.31);
      const slab = !paved ? COL.grass : deck ? (k % 4 < 2 ? COL.slab : COL.slabDark) : sett;
      const g = !paved ? COL.grass : deck ? COL.slab : sett;
      strip(s0, s1, -HALF_BED, -half - GROOVE, BED_LIFT, g, g);
      strip(s0, s1, -half - GROOVE, -half + GROOVE, BED_LIFT, COL.groove, COL.groove);
      strip(s0, s1, -half + GROOVE, half - GROOVE, BED_LIFT, slab, slab);
      strip(s0, s1, half - GROOVE, half + GROOVE, BED_LIFT, COL.groove, COL.groove);
      strip(s0, s1, half + GROOVE, HALF_BED, BED_LIFT, g, g);
      for (const side of [-1, 1]) {                                              // a rail: the top and the two sides
        const c = side * TRAM.gauge / 2;
        const lo = TRAM.lift, hi = TRAM.lift + TRAM.railHeight, w = TRAM.railWidth / 2;
        const Pr = (s, lat, y) => [s.x + s.rx * lat, yAt(s, lat) + y, s.z + s.rz * lat];
        const inside = [(s0.x + s1.x) / 2 + s0.rx * c, yAt(s0, c) + (lo + hi) / 2, (s0.z + s1.z) / 2 + s0.rz * c];
        bed.quad(Pr(s0, c - w, hi), Pr(s1, c - w, hi), Pr(s1, c + w, hi), Pr(s0, c + w, hi), COL.railTop, 0, inside);
        bed.quad(Pr(s0, c - w, lo), Pr(s1, c - w, lo), Pr(s1, c - w, hi), Pr(s0, c - w, hi), COL.rail, 0, inside);
        bed.quad(Pr(s0, c + w, lo), Pr(s1, c + w, lo), Pr(s1, c + w, hi), Pr(s0, c + w, hi), COL.rail, 0, inside);
      }
      if (k % 8 === 7) yield;
    }
    if (line.wire) for (const i of line.supports.keys()) {
      const p = line.supports[i], q = line.supports[i + 1];
      if (p.s < a || p.s >= b) continue;                                          // the points of a track are 1 m apart: the index is the distance along it
      placePole(wire, line.track, p);
      if (q && !p.last) hangWire(wire, p, q);
      if (i % 4 === 3) yield;
    }
    const origin = [chunk.cx, sections[0].yc, chunk.cz];
    const geometries = [bed.count ? bed.build(THREE, origin) : null, wire.count ? wire.build(THREE, origin) : null];
    return { geometries, origin };
  }
  /** Where the wire of a track hangs: a pole about every 38 m, closer in the curves, so that the wire between two of them stays over the track. */
  function wireSupports(track) {
    const H = TRAM.catenary.height + TRAM.lift + TRAM.railHeight, stops = network.stops[network.tracks.indexOf(track)];
    const ends = TRAM.wireless.map((name) => stops.find((s) => s.name === name)?.s ?? -1).sort((p, q) => p - q), half = TRAM.platform.length / 2 + 6;
    const wireless = (s) => s > ends[0] + half && s < ends[1] - half;
    const point = (s) => { const p = track.at(s, {}); return { s, x: p.x, z: p.z, dx: p.dx, dz: p.dz, y: track.level(s) + H }; };
    const fits = (p, d) => [0.25, 0.5, 0.75].every((t) => {
      const q = point(p.s + d), m = point(p.s + d * t), x = p.x + (q.x - p.x) * t - m.x, z = p.z + (q.z - p.z) * t - m.z;
      return Math.hypot(x, z) < WIRE_OFF && Math.abs(p.y + (q.y - p.y) * t - m.y) < WIRE_HIGH;
    });
    const list = [];
    for (let s = 2; s < track.length - 2; ) {
      const p = point(s);
      if (wireless(s)) { if (list.length) list[list.length - 1].last = true; s += 5; continue; }
      const side = (list.length % 2 ? 1 : -1) * STAGGER;
      list.push({ ...p, side, wx: p.x - p.dz * side, wz: p.z + p.dx * side });
      s += SPANS.find((d) => fits(p, d)) || SPANS[SPANS.length - 1];
    }
    return list;
  }
  const poles = new Map();
  const poleOf = (arm) => { const k = arm.toFixed(2); if (!poles.has(k)) { const b = new PartBuilder(); buildPole(b, { arm }); poles.set(k, b); } return poles.get(k); };
  function placePole(builder, track, p) {
    const inPlatform = network.stops[network.tracks.indexOf(track)].some((s) => Math.abs(s.s - p.s) < TRAM.platform.length / 2 + 1);
    const far = TRAM.width / 2 + TRAM.platform.setback + TRAM.platform.width + 0.3;
    for (const k of POLE_PLACES) {
      const lat = TRAM.catenary.arm * k;
      if (inPlatform && lat < far) continue;
      const x = p.x - p.dz * lat, z = p.z + p.dx * lat;
      if (surface.roadInfoAt(x, z, road), road.sdCar < 0.3) continue;             // never in a carriageway
      if (network.tracks.some((t) => t.project(x, z, {}).dist < TRAM.width / 2 + 0.3)) continue;
      builder.append(poleOf(lat - p.side), { x, y: p.y - TRAM.catenary.height, z, yaw: Math.atan2(p.dz, -p.dx) });
      return;
    }
  }
  /** The contact wire between two poles: it hangs through a little. */
  function hangWire(builder, p, q) {
    const PARTS = 4, r = 0.016, l = Math.hypot(q.wx - p.wx, q.wz - p.wz), nx = (-(q.wz - p.wz) / l) * r, nz = ((q.wx - p.wx) / l) * r;
    const at = (t) => [p.wx + (q.wx - p.wx) * t, p.y + (q.y - p.y) * t - WIRE_SAG * 4 * t * (1 - t), p.wz + (q.wz - p.wz) * t];
    for (let i = 0; i < PARTS; i++) {
      const a = at(i / PARTS), b = at((i + 1) / PARTS);
      builder.quad([a[0], a[1] - r, a[2]], [b[0], b[1] - r, b[2]], [b[0], b[1] + r, b[2]], [a[0], a[1] + r, a[2]], COL.wire);
      builder.quad([a[0] + nx, a[1], a[2] + nz], [b[0] + nx, b[1], b[2] + nz], [b[0] - nx, b[1], b[2] - nz], [a[0] - nx, a[1], a[2] - nz], COL.wire);
    }
  }
  // a two-colour quad (the second colour is for the far edge: the gradient of the road / grass change reads as one calm surface)
  function b2(builder, a, b, c, d, c0, c1) { builder.quad(a, b, c, d, c0 === c1 ? c0 : lerp3(c0, c1, 0.5), 0, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 - 1, (a[2] + c[2]) / 2]); }

  // ---- the platforms and their shelters (one mesh: 44 stops)
  function buildPlatforms(cx,cz) {
    const pb = new PartBuilder();
    const shelter = new PartBuilder(); buildShelter(shelter);
    const spec = TRAM.platform;
    const cfgInner = TRAM.width / 2 + spec.setback;
    const pos = { x: 0, z: 0, dx: 0, dz: 0 };
    network.tracks.forEach((track, ti) => {
      for (const stop of network.stops[ti]) {
        if(Math.hypot(stop.x-cx,stop.z-cz)>700)continue;
        const steps = Math.round(spec.length / 4);
        const samples = [];
        let blocked = 0;
        for (let i = 0; i <= steps; i++) {
          const s = stop.s - spec.length / 2 + (spec.length * i) / steps;
          if (s < 1 || s > track.length - 1) continue;
          track.at(s, pos);
          const rx = -pos.dz, rz = pos.dx;
          const xi = pos.x + rx * cfgInner, zi = pos.z + rz * cfgInner, xo = pos.x + rx * (cfgInner + spec.width), zo = pos.z + rz * (cfgInner + spec.width);
          surface.roadInfoAt((xi + xo) / 2, (zi + zo) / 2, road);
          if (road.sdCar < -0.2) blocked++;
          const y = track.level(s);
          samples.push({ xi, zi, xo, zo, y, rx, rz });
        }
        if (samples.length < 4 || blocked > samples.length * 0.35) continue;
        const top = spec.height;
        for (let i = 0; i + 1 < samples.length; i++) {
          const a = samples[i], b = samples[i + 1];
          const Pt = (s, o, y) => [s.xi + (s.xo - s.xi) * o, y, s.zi + (s.zo - s.zi) * o];
          const ya = a.y - 0.05 + top, yb = b.y - 0.05 + top;
          const inside = [(a.xi + b.xo) / 2, (a.y + b.y) / 2 - 0.2, (a.zi + b.zo) / 2];
          pb.quad(Pt(a, 0, ya), Pt(b, 0, yb), Pt(b, 1, yb), Pt(a, 1, ya), COL.platform, 0, inside);
          pb.quad(Pt(a, 0, ya+.012), Pt(b, 0, yb+.012), Pt(b, 0.14, yb+.012), Pt(a, 0.14, ya+.012), COL.platformEdge, 0, inside);     // the tactile strip at the edge
          pb.quad(Pt(a, 0, ya - top - 0.5), Pt(b, 0, yb - top - 0.5), Pt(b, 0, yb), Pt(a, 0, ya), COL.platformSide, 0, inside);
          pb.quad(Pt(a, 1, ya - top - 0.5), Pt(b, 1, yb - top - 0.5), Pt(b, 1, yb), Pt(a, 1, ya), COL.platformSide, 0, inside);
        }
        const f = samples[0], l = samples[samples.length - 1];
        for (const e of [f, l]) pb.quad([e.xi, e.y - 0.55, e.zi], [e.xo, e.y - 0.55, e.zo], [e.xo, e.y + top - 0.05, e.zo], [e.xi, e.y + top - 0.05, e.zi], COL.platformSide, 0, [(f.xi + l.xo) / 2, f.y, (f.zi + l.zo) / 2]);
        const m = samples[Math.floor(samples.length / 2)];
        const sx = m.xi + (m.xo - m.xi) * 0.35, sz = m.zi + (m.zo - m.zi) * 0.35;
        // the shelter: its back is turned away from the track (local +z = away from the track = to the right of the travel direction)
        pb.append(shelter, { x: sx, y: m.y - 0.05 + top, z: sz, yaw: Math.atan2(m.rx, m.rz) });
      }
    });
    if (!pb.count) return null;
    const mesh = new THREE.Mesh(pb.build(THREE), material);
    mesh.frustumCulled = true;
    group.add(mesh);
    return mesh;
  }

  // ---- the vehicles (lux-drive/tram-body.js: one geometry is a whole vehicle; tram-material.js moves its modules)
  const vehicles = sim.trams.length;
  const materials = createTramMaterials(env, vehicles, PAINT_LIGHT_GLSL + 'vec3 streetLight(vec3 P, vec3 N){ return vec3(0.0); }');
  const texts = network.stops.map((stops) => 'T1 ' + stops[stops.length - 1].name.split(/[\s,-]/)[0]);       // the board of each direction: its last stop
  function vehicleMesh(body, vehicleMaterial) {
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, from, size] of [['position', body.pos, 3], ['normal', body.nor, 3], ['color', body.col, 3], ['part', body.part, 4]]) g.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(from), size));
    g.setIndex(new THREE.BufferAttribute(Uint16Array.from(body.idx), 1));
    for (const [name, size] of [['tram', 1], ['board', 1], ['moved', 2]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(vehicles * size), size).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, vehicleMaterial);
    mesh.frustumCulled = false;                          // a tram is 45 m long and its modules move in the shader
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  }
  const wireHeight = TRAM.catenary.height, nearBody = buildTramBody({ texts, wire: wireHeight, people: true });
  const inst = { solid: vehicleMesh(nearBody.opaque, materials.solid), glass: vehicleMesh(nearBody.glass, materials.glass), far: vehicleMesh(buildTramBody({ far: true, texts, wire: wireHeight }).opaque, materials.solid) };
  const shadow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 3.1, TRAM.width), new THREE.MeshBasicMaterial(), vehicles * TRAM.modules.length);
  shadow.frustumCulled = false;
  shadow.layers.set(MOVING);                             // only the sun sees it
  group.add(shadow);
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), stretch = new THREE.Matrix4();
  const joints = [0, ...TRAM.modules.map((m, k) => sim.middles[k] + m.half)];                                // m from the nose to each joint

  /** The matrix of a module from its front and rear point: x along it, y up, z to the right, on the rail head. */
  function setPlace(slot, fx, fy, fz, rx, ry, rz) {
    X.set(fx - rx, fy - ry, fz - rz).normalize();
    Z.crossVectors(X, Y.set(0, 1, 0)).normalize();
    Y.crossVectors(Z, X);
    materials.places[slot].makeBasis(X, Y, Z).setPosition((fx + rx) / 2, (fy + ry) / 2 + TRAM.lift + TRAM.railHeight, (fz + rz) / 2);
  }
  function placeVehicle(tram, ti) {
    const track = network.tracks[tram.track];
    tram.sections.forEach((sec, k) => setPlace(ti * MATRICES + k, sec.fx, track.level(tram.s - joints[k]), sec.fz, sec.rx, track.level(tram.s - joints[k + 1]), sec.rz));
    tram.bogies.forEach((b, i) => {
      const s = tram.s - sim.bogieAt[i];
      setPlace(ti * MATRICES + FIRST_BOGIE + i, b.x + b.dx, track.level(s + 1), b.z + b.dz, b.x - b.dx, track.level(s - 1), b.z - b.dz);
    });
  }
  const supported = (tram) => { const s = tram.s - sim.middles[2], list = lines[tram.track].supports; return list.some((p, i) => !p.last && list[i + 1] && p.s <= s && list[i + 1].s > s); };
  function updateVehicles(camX, camZ, dt) {
    const lists = { near: [], far: [] };
    let boxes = 0;
    sim.trams.forEach((tram, ti) => {
      const mid = tram.sections[tram.sections.length >> 1], away = Math.hypot(mid.fx - camX, mid.fz - camZ) - sim.length / 2;
      if (tram.hidden || away > 500) return;
      placeVehicle(tram, ti);
      tram.folded = Math.max(0, Math.min(1, (tram.folded ?? 0) + (supported(tram) ? -dt : dt) / 2));
      lists[away < NEAR_TRAM ? 'near' : 'far'].push([ti, tram]);
      if (away < 120) TRAM.modules.forEach((m, k) => shadow.setMatrixAt(boxes++, stretch.makeScale(2 * m.half, 1, 1).setPosition(0, 1.9, 0).premultiply(materials.places[ti * MATRICES + k])));
    });
    shadow.count = boxes;
    shadow.visible = boxes > 0;
    shadow.instanceMatrix.needsUpdate = true;
    for (const [mesh, list] of [[inst.solid, lists.near], [inst.glass, lists.near], [inst.far, lists.far]]) {
      const { tram: number, board, moved } = mesh.geometry.attributes;
      list.forEach(([ti, tram], i) => { number.array[i] = ti; board.array[i] = tram.track; moved.array[2 * i] = tram.doors; moved.array[2 * i + 1] = tram.folded; });
      for (const attribute of [number, board, moved]) attribute.needsUpdate = true;
      mesh.geometry.instanceCount = list.length;
      mesh.visible = list.length > 0;
    }
  }

  let platformMesh = null;
  let builtX = -1e6,builtZ = -1e6;
  let frame = 0;

  function update(dt, camX, camZ) {
    sim.update(dt);
    updateVehicles(camX, camZ, dt);
    if(Math.hypot(camX-builtX,camZ-builtZ)>250){
      builtX=camX; builtZ=camZ;
      if(platformMesh){group.remove(platformMesh);discard(platformMesh)}
      platformMesh=buildPlatforms(camX,camZ);
    }
    frame++;
    // the chunks: show the near ones, build the nearest unbuilt one(s) within the time budget
    let wanted = null, wantedD = Infinity;
    const showRadius = quality.railRadius || DEFAULT_SHOW_RADIUS, buildRadius = showRadius + BUILD_MARGIN;
    for (const c of chunks) {
      const d = Math.hypot(c.cx - camX, c.cz - camZ) - c.radius;
      if(c.mesh&&d>showRadius+350){
        for(const mesh of c.mesh){group.remove(mesh);discard(mesh)}
        c.mesh=null;c.state='idle';
      }
      if (c.mesh) { const vis = d < showRadius; for (const m of c.mesh) m.visible = vis; }
      else if (c.state === 'idle' && d < buildRadius && d < wantedD) { wanted = c; wantedD = d; }
    }
    const t0 = performance.now();
    if (wanted && !chunks.some((c) => c.state === 'building')) { wanted.state = 'building'; wanted.job = buildChunk(wanted); }
    for (const c of chunks) {
      if (c.state !== 'building') continue;
      while (performance.now() - t0 < BUDGET_MS) {
        const step = c.job.next();
        if (step.done) {
          c.state = 'built'; c.job = null; c.mesh = [];
          for (let i = 0; i < 2; i++) {
            const g = step.value.geometries[i];
            if (!g) continue;
            const mesh = new THREE.Mesh(g, i === 0 ? bedMaterial : material);
            mesh.position.set(step.value.origin[0], step.value.origin[1], step.value.origin[2]);
            group.add(mesh); c.mesh.push(mesh);
          }
          break;
        }
      }
    }
  }

  const stats = () => ({ chunks: chunks.length, built: chunks.filter((c) => c.mesh).length, building: chunks.filter((c) => c.state === 'building').length });
  return { update, group, stats, chunks, trams: sim.trams, instanced: inst, cab: materials.cab, platformMesh: () => platformMesh };
}
