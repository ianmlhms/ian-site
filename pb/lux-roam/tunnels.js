// Adapted from Lux Drive tunnel-view.js and tunnel-tubes.js. Each section
// gets tangent joins shared with the road, and portals only on exposed ends.
import { PAINT_LIGHT_GLSL } from './light-glsl.js';
import { FlatBuilder } from './flat-builder.js';
const TUBE = { maskLift: 0.03, headDepth: 0.9, parapet: 0.6, headMax: 4 };
function floorOf(tube, i, f) {
  return tube.floor[0] + (tube.floor[1] - tube.floor[0]) * f;
}
function frameAt(tube, s) {
  const m = tube.join,
    f = s / tube.sB;
  return {
    x: m.a.x + f * (m.b.x - m.a.x),
    z: m.a.z + f * (m.b.z - m.a.z),
    rx: m.rx + f * (m.bx - m.rx),
    rz: m.rz + f * (m.bz - m.rz),
    i: 0,
    f,
  };
}
const THREE = window.THREE;
const STEP = 5; // m between the cross sections of a tube
const CELL = 0.6; // m: the pieces of a wall where two tubes meet
const FLOOR_STRIPS = 2; // strips across the floor (it follows the cross-section of the approaches near the faces)
const CHAMFER = 0.7; // m: the corners between the walls and the ceiling
const LAMP_EVERY = 6; // m between the lamps of the light band
const LAMP_LENGTH = 1.4; // m: one lamp
const LAMP_WIDTH = 0.28;
const LINE_WIDTH = 0.15; // m: the lane lines
const DASH = 3,
  GAP = 9; // m: the dashes between two lanes of one direction
const LINE_LIFT = 0.015; // m over the floor
const WALKWAY = 0.45; // m: the pale strip along the foot of each wall
const DADO = 1.3; // m: the tiled lower part of the walls
const C_ASPHALT = [0.16, 0.16, 0.17];
const C_KERB = [0.42, 0.42, 0.41];
const C_TILE = [0.66, 0.67, 0.65];
const C_WALL = [0.3, 0.3, 0.31];
const C_CEILING = [0.2, 0.2, 0.21];
const C_LAMP = [1.25, 1.12, 0.86]; // (> 1: the lamps glow through the fog)
const C_LINE = [0.85, 0.85, 0.82];
const C_HEAD = [0.68, 0.66, 0.61]; // the concrete of the headwalls
const C_COPING = [0.78, 0.76, 0.71];
const C_SHELL = [0.6, 0.59, 0.56];

const INSIDE_VERTEX = `
  attribute vec3 color; varying vec3 vC; varying vec3 vWorld, vRel; varying float vDist;
  void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vC = color; vWorld = wp.xyz; vRel = wp.xyz - cameraPosition; vec4 mv = viewMatrix * wp; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }
`;
const INSIDE_FRAGMENT = `
  precision highp float; varying vec3 vC; varying vec3 vWorld, vRel; varying float vDist;
  ${PAINT_LIGHT_GLSL}
  float cell(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
  void main(){
    vec3 c = vC, P = vWorld - floor(cameraPosition / 64.0) * 64.0, N = normalize(cross(dFdx(vRel), dFdy(vRel)));
    float lit = max(c.r, max(c.g, c.b)), near = 1.0 - smoothstep(25.0, 70.0, vDist);
    if (lit < 0.8) {
      if (abs(N.y) < 0.35) {
        // Cast concrete: a joint every three metres, each piece a shade apart, soot towards the top.
        float turn = floor(atan(N.x, N.z) * 40.0 + 0.5) / 40.0;      // the derivatives tremble, whole steps do not
        float along = dot(P.xz, vec2(cos(turn), -sin(turn))) / 3.0, w = fwidth(along) + 0.004;
        c *= 0.93 + 0.12 * cell(vec2(floor(along), 3.0));
        c *= 1.0 - 0.45 * near * (1.0 - smoothstep(w * 0.5, w * 1.5, abs(fract(along) - 0.5)));
        c *= vec3(1.06, 1.02, 0.95);
      } else c *= (0.94 + 0.12 * mix(0.5, cell(floor(P.xz * 14.0)), near * 0.7)) * vec3(1.05, 1.01, 0.95);
    }
    gl_FragColor = vec4(applyFogW(c, vDist, vWorld.y), 1.0);
  }
`;

/** The material of the inside of a tube: its vertex colours lit by the tunnel lights (the same at noon and at night), in the fog of the world. */
export function createTubeInsideMaterial(env) {
  return new THREE.ShaderMaterial({
    uniforms: { ...env.uniforms },
    vertexShader: INSIDE_VERTEX,
    fragmentShader: INSIDE_FRAGMENT,
    side: THREE.DoubleSide,
  });
}
/** The stations of a tube from face to face (every STEP m, both faces exact). */
function stationsOf(tube) {
  const out = [];
  for (let s = tube.sA; s < tube.sB; s += STEP) out.push(s);
  out.push(tube.sB);
  return out;
}

/** m: an edge line keeps this far off the walkway. */
const EDGE_ROOM = 0.15;

/** The lane lines of a tube: [lat, dashed] (lat to the right of s). */
function linesOf(tube) {
  // (the edge lines keep off the walkways: beside a parallel tube the carriageway loses its hard shoulder - the A4 / N56 boxes under the Rond-Point Merl, tunnels19)
  const w = tube.width,
    n = Math.max(1, tube.lanes);
  const out = [
    [Math.max(-w / 2 + 0.3, -(tube.innerL - WALKWAY - EDGE_ROOM)), false],
    [Math.min(w / 2 - 0.3, tube.innerR - WALKWAY - EDGE_ROOM), false],
  ];
  if (!tube.oneway && n >= 2) out.push([0, false]); // (two ways: a solid centre line)
  if (tube.oneway) for (let k = 1; k < n; k++) out.push([-w / 2 + (k * w) / n, true]);
  return out;
}

/** The inside of one tube into builder b.  heightAt: the drawn ground (the sills at the faces). */
export function buildInside(tube, b, heightAt) {
  const st = stationsOf(tube);
  const iL = tube.innerL,
    iR = tube.innerR,
    clr = tube.clearance;
  const P = (fr, lat, y) => [fr.x + fr.rx * lat, y, fr.z + fr.rz * lat];
  const floorY = (fr, lat) => floorOf(tube, fr.i, fr.f, lat);
  for (let k = 0; k + 1 < st.length; k++) {
    const a = frameAt(tube, st[k]),
      c = frameAt(tube, st[k + 1]);
    // the floor: asphalt between the walkways, the walkways pale (the floor faces up: the winding a, c, c', a' seen from above)
    for (let j = 0; j < FLOOR_STRIPS; j++) {
      const l0 = -iL + ((iL + iR) * j) / FLOOR_STRIPS,
        l1 = -iL + ((iL + iR) * (j + 1)) / FLOOR_STRIPS;
      b.quad(
        P(a, l1, floorY(a, l1)),
        P(c, l1, floorY(c, l1)),
        P(c, l0, floorY(c, l0)),
        P(a, l0, floorY(a, l0)),
        C_ASPHALT,
      );
    }
    for (const side of [-1, 1]) {
      const ih = side > 0 ? iR : iL,
        lw = side * ih,
        lk = side * (ih - WALKWAY);
      const q = (l0, l1, lift, col) =>
        side > 0
          ? b.quad(
              P(a, l1, floorY(a, l1) + lift),
              P(c, l1, floorY(c, l1) + lift),
              P(c, l0, floorY(c, l0) + lift),
              P(a, l0, floorY(a, l0) + lift),
              col,
            )
          : b.quad(
              P(a, l0, floorY(a, l0) + lift),
              P(c, l0, floorY(c, l0) + lift),
              P(c, l1, floorY(c, l1) + lift),
              P(a, l1, floorY(a, l1) + lift),
              col,
            );
      q(Math.min(lk, lw), Math.max(lk, lw), LINE_LIFT, C_KERB);
      // the wall: the tiled dado, the wall above it, the chamfer to the ceiling (facing into the tube)
      const ya = floorY(a, lw),
        yc = floorY(c, lw);
      const wall = (y0a, y0c, y1a, y1c, col) =>
        side > 0
          ? b.quad(P(a, lw, y0a), P(a, lw, y1a), P(c, lw, y1c), P(c, lw, y0c), col)
          : b.quad(P(c, lw, y0c), P(c, lw, y1c), P(a, lw, y1a), P(a, lw, y0a), col);
      wall(ya, yc, ya + DADO, yc + DADO, C_TILE);
      wall(ya + DADO, yc + DADO, ya + clr - CHAMFER, yc + clr - CHAMFER, C_WALL);
      const ci = side * (ih - CHAMFER);
      const ta = tube.floor[a.i] + (tube.floor[a.i + 1] - tube.floor[a.i]) * a.f + clr,
        tc = tube.floor[c.i] + (tube.floor[c.i + 1] - tube.floor[c.i]) * c.f + clr;
      if (side > 0)
        b.quad(
          P(a, lw, ya + clr - CHAMFER),
          P(a, ci, ta),
          P(c, ci, tc),
          P(c, lw, yc + clr - CHAMFER),
          C_CEILING,
        );
      else
        b.quad(
          P(c, lw, yc + clr - CHAMFER),
          P(c, ci, tc),
          P(a, ci, ta),
          P(a, lw, ya + clr - CHAMFER),
          C_CEILING,
        );
    }
    // the ceiling (facing down)
    const ta = tube.floor[a.i] + (tube.floor[a.i + 1] - tube.floor[a.i]) * a.f + clr,
      tc = tube.floor[c.i] + (tube.floor[c.i + 1] - tube.floor[c.i]) * c.f + clr;
    b.quad(
      P(a, -(iL - CHAMFER), ta),
      P(c, -(iL - CHAMFER), tc),
      P(c, iR - CHAMFER, tc),
      P(a, iR - CHAMFER, ta),
      C_CEILING,
    );
  }
  // the light band: lamps along the ceiling, over the edge lines (a little under the ceiling, facing down)
  for (let s = tube.sA + LAMP_EVERY / 2; s + LAMP_LENGTH < tube.sB; s += LAMP_EVERY) {
    const a = frameAt(tube, s),
      c = frameAt(tube, s + LAMP_LENGTH);
    const ya = tube.floor[a.i] + (tube.floor[a.i + 1] - tube.floor[a.i]) * a.f + clr - 0.04,
      yc = tube.floor[c.i] + (tube.floor[c.i + 1] - tube.floor[c.i]) * c.f + clr - 0.04;
    for (const lat of [-(iL - CHAMFER - 0.3), iR - CHAMFER - 0.3]) {
      b.quad(
        P(a, lat - LAMP_WIDTH, ya),
        P(c, lat - LAMP_WIDTH, yc),
        P(c, lat + LAMP_WIDTH, yc),
        P(a, lat + LAMP_WIDTH, ya),
        C_LAMP,
      );
    }
  }
  // the lane lines (facing up)
  for (const [lat, dashed] of linesOf(tube)) {
    for (let s = tube.sA; s < tube.sB; s += dashed ? DASH + GAP : STEP) {
      const s1 = Math.min(tube.sB, s + (dashed ? DASH : STEP));
      const a = frameAt(tube, s),
        c = frameAt(tube, s1);
      const l0 = lat - LINE_WIDTH / 2,
        l1 = lat + LINE_WIDTH / 2;
      b.quad(
        P(a, l1, floorY(a, l1) + LINE_LIFT),
        P(c, l1, floorY(c, l1) + LINE_LIFT),
        P(c, l0, floorY(c, l0) + LINE_LIFT),
        P(a, l0, floorY(a, l0) + LINE_LIFT),
        C_LINE,
      );
    }
  }
}

/** The (x, z) of a point [x, y, z]. */
const xzOf = (p) => [p[0], p[2]];

/** A box in a frame (u to the side, v along +s, y up) into builder b; all six faces outward. */
function box(b, P, u0, u1, v0, v1, ya, yc, col) {
  b.quad(P(u0, v0, ya), P(u1, v0, ya), P(u1, v0, yc), P(u0, v0, yc), col);
  b.quad(P(u1, v1, ya), P(u0, v1, ya), P(u0, v1, yc), P(u1, v1, yc), col);
  b.quad(P(u0, v1, ya), P(u0, v0, ya), P(u0, v0, yc), P(u0, v1, yc), col);
  b.quad(P(u1, v0, ya), P(u1, v1, ya), P(u1, v1, yc), P(u1, v0, yc), col);
  b.quad(P(u0, v0, yc), P(u1, v0, yc), P(u1, v1, yc), P(u0, v1, yc), col);
  b.quad(P(u0, v1, ya), P(u1, v1, ya), P(u1, v0, ya), P(u0, v0, ya), col);
}

/** The roof top of a tube at a frame (flat across, over the highest corner of its floor). */
const roofAt = (tube, fr) =>
  tube.floor[fr.i] +
  (tube.floor[fr.i + 1] - tube.floor[fr.i]) * fr.f +
  Math.abs(tube.cross[fr.i]) * tube.outerHalf +
  tube.roofDepth; // (as tunnel-tubes.js)

/**
 * The outside of one tube into builder b: the shell (outer walls and roof top) and the headwalls of its two portals.  heightAt: the drawn ground; onRoad(x, z): is the
 * point on a drawn carriageway (optional: without it every earth stop needs EARTH_RISE).
 */
export function buildOutside(tube, b, heightAt, onRoad = null) {
  const st = stationsOf(tube),
    oL = tube.outerL,
    oR = tube.outerR;
  const P = (fr, lat, y) => [fr.x + fr.rx * lat, y, fr.z + fr.rz * lat];
  for (let k = 0; k + 1 < st.length; k++) {
    const a = frameAt(tube, st[k]),
      c = frameAt(tube, st[k + 1]);
    const ra = roofAt(tube, a) + TUBE.maskLift,
      rc = roofAt(tube, c) + TUBE.maskLift;
    const fa = Math.min(floorOf(tube, a.i, a.f, -oL), floorOf(tube, a.i, a.f, oR)) - 1,
      fc = Math.min(floorOf(tube, c.i, c.f, -oL), floorOf(tube, c.i, c.f, oR)) - 1;
    b.quad(P(a, oR, ra), P(c, oR, rc), P(c, -oL, rc), P(a, -oL, ra), C_SHELL); // the roof top (facing up)
    b.quad(P(a, oR, fa), P(c, oR, fc), P(c, oR, rc), P(a, oR, ra), C_SHELL); // the right outer wall (facing out)
    b.quad(P(c, -oL, fc), P(a, -oL, fa), P(a, -oL, ra), P(c, -oL, rc), C_SHELL); // the left one
  }
  // the headwalls: a frame of concrete round the open mouth, set into the cut, at each face (v into the tube)
  for (const [sFace, into] of [
    [tube.sA, 1],
    [tube.sB, -1],
  ]) {
    if (into > 0 ? !tube.start : !tube.end) continue;
    const fr = frameAt(tube, sFace);
    // u to the right looking INTO the tube, e into it (the tangent of s is (rz, -rx))
    const ux = fr.rx * into,
      uz = fr.rz * into,
      ex = fr.rz * into,
      ez = -fr.rx * into;
    const PP = (u, v, y) => [fr.x + ux * u + ex * v, y, fr.z + uz * u + ez * v];
    const floor0 = floorOf(tube, fr.i, fr.f, 0),
      top = floor0 + tube.clearance;
    const roof = roofAt(tube, fr);
    // (u > 0 is the side lat = into: the pillar there ends at that side's head)
    const headP = into > 0 ? tube.headR : tube.headL,
      headN = into > 0 ? tube.headL : tube.headR,
      inP = into > 0 ? tube.innerR : tube.innerL,
      inN = into > 0 ? tube.innerL : tube.innerR;
    let base = Infinity,
      behind = -Infinity;
    for (let u = -headN; u <= headP + 1e-6; u += (headN + headP) / 8) {
      base = Math.min(
        base,
        heightAt(fr.x + ux * u - ex * 0.5, fr.z + uz * u - ez * 0.5),
        heightAt(fr.x + ux * u + ex * (TUBE.headDepth + 0.5), fr.z + uz * u + ez * (TUBE.headDepth + 0.5)),
      );
      behind = Math.max(
        behind,
        heightAt(fr.x + ux * u + ex * (TUBE.headDepth + 1.5), fr.z + uz * u + ez * (TUBE.headDepth + 1.5)),
      );
    }
    base = Math.min(base, floor0) - 1.2;
    const wallTop = Math.max(roof + TUBE.parapet, Math.min(behind + 0.2, roof + TUBE.headMax));
    box(b, PP, -headN, -inN, 0, TUBE.headDepth, base, wallTop, C_HEAD); // the pillars beside the mouth
    box(b, PP, inP, headP, 0, TUBE.headDepth, base, wallTop, C_HEAD);
    box(b, PP, -inN, inP, 0, TUBE.headDepth, top, wallTop, C_HEAD); // the lintel over it
    box(
      b,
      PP,
      -headN - (headN > tube.outerHalf ? 0.2 : 0),
      headP + (headP > tube.outerHalf ? 0.2 : 0),
      -0.15,
      TUBE.headDepth,
      wallTop,
      wallTop + 0.25,
      C_COPING,
    );
  }
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function tunnels(day) {
  const insideMaterial = createTubeInsideMaterial(day.env);
  function cell() {
    const inside = new FlatBuilder(),
      outside = new FlatBuilder();
    function add(e, join, world, shared) {
      const inner = e.w + 0.56,
        outer = inner + 0.39,
        head = inner + 1.15;
      const clearance = e.kind === 0 ? 5.0 : 4.75;
      const tube = {
        join,
        sA: 0,
        sB: e.len,
        innerL: inner,
        innerR: inner,
        outerL: outer,
        outerR: outer,
        outerHalf: outer,
        headL: head,
        headR: head,
        cross: [0],
        clearance,
        roofDepth: clearance + 0.41,
        start: e.a.tubes === 1,
        end: e.b.tubes === 1,
        lanes: e.lanes,
        oneway: e.one,
        width: e.w * 2,
        floor: [e.a.y + 0.07, e.b.y + 0.07],
      };
      // Two tubes meet: no wall of the one stands on the lanes of the other.
      const open = (target, low) => ({
        quad(a, b, c, d, color) {
          const at = (u, v) =>
            a.map((p, i) => (p * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v);
          const nu = Math.ceil(Math.max(dist(a, b), dist(d, c)) / CELL),
            nv = Math.ceil(Math.max(dist(a, d), dist(b, c)) / CELL);
          const free = [];
          for (let i = 0; i < nu; i++)
            for (let j = 0; j < nv; j++)
              if (!world.inBore(...at((i + 0.5) / nu, (j + 0.5) / nv), e, low, 0.4)) free.push([i, j]);
          if (free.length === nu * nv) target.quad(a, b, c, d, color);
          else
            for (const [i, j] of free)
              target.quad(
                at(i / nu, j / nv),
                at((i + 1) / nu, j / nv),
                at((i + 1) / nu, (j + 1) / nv),
                at(i / nu, (j + 1) / nv),
                color,
              );
        },
      });
      buildInside(tube, shared ? open(inside, 0.2) : inside, world.bed);
      buildOutside(tube, shared ? open(outside, -0.4) : outside, world.bed);
    }
    function meshes() {
      if (!inside.count) return [];
      return [new THREE.Mesh(inside.build(), insideMaterial), new THREE.Mesh(outside.build(), day.solid)];
    }
    return { add, meshes };
  }
  return cell;
}
