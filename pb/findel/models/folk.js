/* Light instanced people for the landside and the fence (under 200 triangles; crowd.js has 890). Faces +x, feet at y = 0.
 * Per instance: act = (walk phase or -1, arm pose, prop bits, seed). instanceColor paints the coat. */
import { Builder, rgb } from './geo.js';

export const ARMS = { swing: 0, wave: 1, hug: 2, camera: 3, shovel: 4, umbrella: 5, cheer: 6 };
export const PROP = { case: 1, umbrella: 2, camera: 4, ladder: 8, shovel: 16 };
const PART = { body: 0, legL: 1, legR: 2, armL: 3, armR: 4, case: 6, umbrella: 7, camera: 8, ladder: 9, shovel: 10 };

function figure() {
  const b = new Builder(), box = (size, at, part, color, glow = 0) => b.box(size, { at, bevel: 0, part, color, glow });
  const card = (w, h, at, part, color) => { const [x, y, z] = at; b.poly([[x, y - h / 2, z - w / 2], [x, y - h / 2, z + w / 2], [x, y + h / 2, z + w / 2], [x, y + h / 2, z - w / 2]], { part, color, both: true }); };
  const trousers = rgb(0x36415c), skin = rgb(0xe3b08c), hair = rgb(0x4a3527), dark = rgb(0x22252b), white = [1, 1, 1], wood = rgb(0xc9ced2);
  for (const s of [-1, 1]) {
    box([.17, .84, .15], [0, .42, s * .1], s < 0 ? PART.legL : PART.legR, trousers);
    box([.11, .56, .1], [0, 1.1, s * .25], s < 0 ? PART.armL : PART.armR, white, 1);
  }
  box([.24, .62, .38], [0, 1.14, 0], PART.body, white, 1);
  box([.25, .25, .25], [0, 1.6, 0], PART.body, skin);
  box([.28, .1, .28], [-.02, 1.76, 0], PART.body, hair);
  box([.22, .5, .34], [-.46, .34, .34], PART.case, white, 2);
  card(.04, .46, [-.3, .74, .31], PART.case, dark);
  box([.18, .12, .15], [.33, 1.42, 0], PART.camera, dark);
  card(.04, .85, [.2, 1.55, .22], PART.umbrella, dark);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, c = (i + 1) / 8 * Math.PI * 2, at = (q) => [.1 + Math.cos(q) * .72, 1.92, .1 + Math.sin(q) * .72];
    b.poly([[.1, 2.2, .1], at(c), at(a)], { part: PART.umbrella, color: white, glow: 2, both: true });
  }
  for (const s of [-1, 1]) card(.07, 1, [0, -.5, s * .28], PART.ladder, wood);
  for (const y of [-.02, -.38, -.72]) card(.56, .07, [0, y, 0], PART.ladder, wood);
  card(.05, 1.1, [.42, .62, .12], PART.shovel, hair);
  card(.42, .24, [.5, .14, .12], PART.shovel, dark);
  return b;
}

const HEAD = `attribute float part; attribute float tint; attribute vec4 act; varying vec3 vPaint;
vec3 swing(vec3 p, float hip, float a) { float c = cos(a), s = sin(a), y = p.y - hip; return vec3(p.x * c - y * s, p.x * s + y * c + hip, p.z); }
vec3 posePerson(vec3 p) {
  float ph = act.x, arms = act.y, bits = act.z, w = ph < 0.0 ? 0.0 : sin(ph * 6.2832);
  if (part > 5.5 && mod(floor((bits + 0.5) / floor(exp2(part - 6.0) + 0.5)), 2.0) < 0.5) return vec3(0.0, 1.1, 0.0);
  if (part == 1.0) p = swing(p, 0.86, w * 0.6);
  if (part == 2.0) p = swing(p, 0.86, -w * 0.6);
  if (part == 3.0 || part == 4.0) {
    float right = part == 4.0 ? 1.0 : -1.0, a = -right * w * 0.5;
    if (arms == 1.0 && right > 0.0) a = 2.7 + sin(act.w) * 0.35;
    if (arms == 2.0) a = 1.45;
    if (arms == 3.0) a = 1.9;
    if (arms == 4.0) a = 0.8 + sin(act.w) * 0.35;
    if (arms == 5.0 && right > 0.0) a = 1.3;
    if (arms == 6.0) a = 2.8 + sin(act.w + right) * 0.4;
    p = swing(p, 1.38, a);
  }
  if (part == 10.0) p = swing(p, 1.1, sin(act.w) * 0.25);
  return p;
}`;
const PAINT = `#include <color_vertex>
  vPaint = color.rgb;
  #ifdef USE_INSTANCING_COLOR
  if (tint > 1.5) vPaint = instanceColor.gbr * 0.85 + 0.04; else if (tint > 0.5) vPaint = instanceColor.rgb;
  #endif`;

export function folkMesh(THREE, max) {
  const b = figure(), g = b.geometry(THREE, { skin: false });
  g.setAttribute('part', new THREE.Float32BufferAttribute(b.part, 1)); g.setAttribute('tint', new THREE.Float32BufferAttribute(b.glow, 1)); g.deleteAttribute('uv');
  const act = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); act.setUsage(THREE.DynamicDrawUsage); g.setAttribute('act', act);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', 'vec3 transformed = posePerson(position);').replace('#include <color_vertex>', PAINT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaint;').replace('#include <color_fragment>', 'diffuseColor.rgb = vPaint;');
  };
  material.customProgramCacheKey = () => 'findel-folk'; material.defines = { ATM_ACTOR: 1 };
  const mesh = new THREE.InstancedMesh(g, material, max); mesh.name = 'folk';
  return { mesh, act, tris: g.index.count / 3 };
}