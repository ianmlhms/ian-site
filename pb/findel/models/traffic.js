/* Road and airfield-side vehicles for the living airport, drawn as two instanced meshes: plain cars, and one mesh that holds every special vehicle
 * (per instance `kind` shows its own part only). They drive towards +x, origin on the ground in the middle. instanceColor paints the body. */
import { Builder, rgb } from './geo.js';

export const KIND = { car: 0, taxi: 1, bus: 2, van: 3, mower: 4, plough: 5, fire: 6 };
export const LENGTH = [4.4, 4.4, 12, 5.4, 3.6, 8.5, 9];

const WHITE = [1, 1, 1], GLASS = rgb(0x17232e), TYRE = rgb(0x1b1c1f), HEAD = rgb(0xfff2cf), TAIL = rgb(0xc01410), AMBER = rgb(0xffa318), BLUE = rgb(0x2a63ff), YELLOW = rgb(0xffc61a), RED = rgb(0xd62a1e), STEEL = rgb(0xa9b0b6), GREEN = rgb(0x3d8b45);

/* glow: 0 plain, 1 body (instance colour), 2 lamp (lit at night), 3 flashing beacon */
function side(b, part, pts, w, color, glow = 0) {      // a side outline [x, y] pushed out to a width
  const z = w / 2, ccw = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0, o = ccw ? pts : [...pts].reverse(), opt = { part, color, glow };
  b.poly(o.map(([x, y]) => [x, y, z]), opt); b.poly([...o].reverse().map(([x, y]) => [x, y, -z]), opt);
  o.forEach(([x, y], i) => { const [u, v] = o[(i + 1) % o.length]; b.poly([[x, y, z], [x, y, -z], [u, v, -z], [u, v, z]], opt); });
}
const block = (b, part, size, at, color, glow = 0) => b.box(size, { at, bevel: 0, part, color, glow });
function wheels(b, part, xs, r, w) { for (const x of xs) block(b, part, [r * 2, r * 2, w], [x, r, 0], TYRE); }
function lamps(b, part, front, rear, y, w) {
  const face = (x, z, color, way) => { const q = [[x, y - .08, z + .16], [x, y - .08, z - .16], [x, y + .08, z - .16], [x, y + .08, z + .16]]; b.poly(way > 0 ? q : q.reverse(), { part, color, glow: 2 }); };
  for (const s of [-1, 1]) { face(front + .02, s * w, HEAD, 1); face(rear - .02, s * w, TAIL, -1); }
}

export function carShape() {
  const b = new Builder();
  side(b, 0, [[-2.15, .34], [2.15, .34], [2.15, .86], [1.1, .98], [-2.15, 1]], 1.84, WHITE, 1);
  side(b, 0, [[-1.75, .98], [1.15, .96], [.4, 1.46], [-1.35, 1.46]], 1.66, GLASS);
  block(b, 0, [1.75, .09, 1.68], [-.47, 1.5, 0], WHITE, 1);
  wheels(b, 0, [-1.4, 1.4], .34, 1.9); lamps(b, 0, 2.14, -2.14, .7, .6);
  block(b, KIND.taxi, [.3, .2, .7], [-.4, 1.65, 0], YELLOW, 2);
  return b;
}

export function bigShape() {
  const b = new Builder();
  let k = KIND.bus;
  side(b, k, [[-6, .45], [6, .45], [6, 1.3], [-6, 1.3]], 2.5, WHITE, 1);
  side(b, k, [[-5.95, 1.3], [5.95, 1.3], [5.8, 2.6], [-5.9, 2.6]], 2.46, GLASS);
  side(b, k, [[-6, 2.6], [5.9, 2.6], [5.6, 3.15], [-6, 3.15]], 2.52, WHITE, 1);
  for (const x of [-4, -1.2, 1.6, 4.4]) block(b, k, [.14, 1.3, 2.52], [x, 1.95, 0], WHITE, 1);
  for (const x of [4.9, -.4]) block(b, k, [1.1, 2.1, .06], [x, 1.55, 1.27], GLASS);
  wheels(b, k, [-3.6, 4], .5, 2.56); lamps(b, k, 6.02, -6.02, .85, .85);
  k = KIND.van;
  side(b, k, [[-2.7, .45], [2.7, .45], [2.7, 1.3], [1.7, 1.45], [-2.7, 1.45]], 2.1, YELLOW);
  side(b, k, [[-2.6, 1.45], [1.7, 1.45], [1.05, 2.3], [-2.6, 2.3]], 2.0, GLASS);
  block(b, k, [3.6, .12, 2.04], [-.8, 2.36, 0], YELLOW);
  block(b, k, [.3, .2, 1.1], [-.2, 2.52, 0], AMBER, 3);
  wheels(b, k, [-1.8, 1.8], .42, 2.16); lamps(b, k, 2.72, -2.72, 1, .75);
  k = KIND.mower;
  side(b, k, [[-1.2, .5], [1, .5], [1, 1.2], [-1.2, 1.35]], 1.2, GREEN);
  side(b, k, [[-.9, 1.3], [.3, 1.3], [.2, 2.3], [-.8, 2.3]], 1.1, GLASS); block(b, k, [1.2, .12, 1.2], [-.3, 2.36, 0], GREEN);
  block(b, k, [1.3, .28, 2.6], [1.7, .34, 0], YELLOW);
  block(b, k, [.16, .14, .3], [-.3, 2.49, 0], AMBER, 3);
  wheels(b, k, [-.8, .7], .45, 1.5);
  k = KIND.plough;
  side(b, k, [[-3.6, .8], [2.6, .8], [2.6, 1.6], [-3.6, 1.6]], 2.4, YELLOW);
  side(b, k, [[.4, 1.6], [2.6, 1.6], [2.3, 3], [.4, 3]], 2.3, GLASS); block(b, k, [2.1, .16, 2.34], [1.35, 3.08, 0], YELLOW);
  b.poly([[3.6, .1, -2.3], [4.6, .1, 2.3], [4.4, 1.5, 2.3], [3.4, 1.5, -2.3]], { part: k, color: RED, both: true });
  block(b, k, [1.2, .3, .5], [3.2, .8, 0], STEEL);
  block(b, k, [.3, .24, 1.2], [1.35, 3.28, 0], AMBER, 3);
  wheels(b, k, [-2.4, 1.6], .65, 2.56); lamps(b, k, 2.62, -3.62, 1.3, .9);
  k = KIND.fire;
  side(b, k, [[-4.4, .8], [4.4, .8], [4.4, 2.2], [3.2, 2.3], [-4.4, 2.3]], 2.8, RED);
  side(b, k, [[2, 2.3], [4.35, 2.3], [3.7, 3.4], [2, 3.4]], 2.7, GLASS); block(b, k, [1.9, .18, 2.74], [2.85, 3.48, 0], RED);
  block(b, k, [5.6, .9, 2.6], [-1.4, 2.75, 0], RED);
  block(b, k, [6.2, .14, 2.84], [-1, 1.9, 0], WHITE);
  block(b, k, [2.6, .3, .3], [1.2, 3.85, 0], STEEL); block(b, k, [.7, .3, .5], [0, 3.4, 0], STEEL);
  block(b, k, [.3, .24, 1.6], [3.1, 3.68, 0], BLUE, 3);
  wheels(b, k, [-3, -1.3, 3], .7, 2.9); lamps(b, k, 4.42, -4.42, 1.2, 1);
  return b;
}

const HEADER = 'attribute float part; attribute float tint; attribute float kind; uniform float uNight, uTime; varying vec3 vPaint; varying vec3 vGlow;';
const PAINT = `#include <color_vertex>
  vPaint = color.rgb; vGlow = vec3(0.0);
  #ifdef USE_INSTANCING_COLOR
  if (tint > 0.5 && tint < 1.5) vPaint = instanceColor.rgb;
  #endif
  if (tint > 2.5) vGlow = color.rgb * (0.25 + 1.6 * step(0.5, fract(uTime * 1.6)));
  else if (tint > 1.5) vGlow = color.rgb * uNight * 2.2;`;

/** shape: carShape() or bigShape(); uniforms: { uNight, uTime } shared */
export function trafficMesh(THREE, shape, max, uniforms, name) {
  const g = shape.geometry(THREE, { skin: false });
  g.setAttribute('part', new THREE.Float32BufferAttribute(shape.part, 1)); g.setAttribute('tint', new THREE.Float32BufferAttribute(shape.glow, 1)); g.deleteAttribute('uv');
  const kind = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); kind.setUsage(THREE.DynamicDrawUsage); g.setAttribute('kind', kind);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEADER}`).replace('#include <color_vertex>', PAINT)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  if (part > 0.5 && abs(part - kind) > 0.5) transformed = vec3(0.0, 0.5, 0.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaint; varying vec3 vGlow;').replace('#include <color_fragment>', 'diffuseColor.rgb = vPaint;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vGlow;');
  };
  material.customProgramCacheKey = () => 'findel-traffic'; material.defines = { ATM_ACTOR: 1 };
  const mesh = new THREE.InstancedMesh(g, material, max); mesh.name = name;
  return { mesh, kind, tris: g.index.count / 3 };
}
