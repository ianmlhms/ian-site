/* The free stands a plane may be sent to: glowing outline with a curtain of light, the best one in gold with an arrow. One draw call, rebuilt only when the
 * list changes. Colours skip exposure, so the marks are as clear at midnight as at noon. */
import { STANDS } from '../airport.js';
import { padOf } from './airfield.js';

const FREE = 0, BEST = 1, EDGE = 1.4, CURTAIN = 9, ARROW_Y = 26;
const VS = `attribute vec3 aKind; varying vec3 vKind; varying vec2 vAt; uniform float uTime; attribute vec2 aAt;
void main() { vKind = aKind; vAt = aAt; vec3 p = position; if (aKind.x > 2.5) p.y += 2.5 * sin(uTime * 3.2); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_Position.z -= 0.00004 * gl_Position.w; }`;
const FS = `varying vec3 vKind; varying vec2 vAt; uniform float uTime;
void main() { float best = vKind.y, pulse = 0.5 + 0.5 * sin(uTime * 3.2); vec3 c = mix(vec3(0.16, 0.95, 0.52), vec3(1.0, 0.74, 0.12), best); float a;
  if (vKind.x < 0.5) a = mix(0.16, 0.30, best) + 0.09 * pulse + 0.10 * smoothstep(0.35, 0.5, abs(fract(vAt.x / 9.0 - uTime * 0.35) - 0.5));
  else if (vKind.x < 1.5) a = 0.95;
  else if (vKind.x < 2.5) a = (0.55 + 0.25 * best) * (1.0 - vAt.y) * (1.0 - vAt.y);
  else { a = 0.96; c *= vAt.y; }
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

export function createStandMarks(THREE) {
  const uniforms = { uTime: { value: 0 } }, byId = new Map(STANDS.map((s) => [s.id, s]));
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  mesh.name = 'marks'; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 6; let key = '';

  function build(ids, best) {
    const pos = [], kind = [], at = [], quad = (pts, k, b, uv) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...pts[i]); kind.push(k, b, 0); at.push(...uv[i]); } };
    for (const id of ids) {
      const s = byId.get(id); if (!s) continue;
      const [front, back, half] = padOf(s), b = id === best ? BEST : FREE, c = Math.cos(s.h), n = Math.sin(s.h), P = (u, v, y) => [s.x + c * u - n * v, y, s.z + n * u + c * v];
      const ring = [[front, -half], [front, half], [-back, half], [-back, -half]], shrink = ([u, v]) => [u - Math.sign(u) * EDGE * (1 + b), v - Math.sign(v) * EDGE * (1 + b)];
      quad(ring.map(([u, v]) => P(u, v, 0.12)), 0, b, ring);
      ring.forEach((p, i) => { const q = ring[(i + 1) % 4], a = shrink(p), d = shrink(q), tall = CURTAIN * (1 + 0.6 * b); quad([P(...p, 0.16), P(...q, 0.16), P(...d, 0.16), P(...a, 0.16)], 1, b, ring); quad([P(...p, 0.2), P(...q, 0.2), P(...q, tall), P(...p, tall)], 2, b, [[0, 0], [1, 0], [1, 1], [0, 1]]); });
      if (b) for (let k = 0; k < 4; k++) {      // four-sided arrow, point down
        const w = 7, e = [[-w, -w], [w, -w], [w, w], [-w, w]], [p, q] = [e[k], e[(k + 1) % 4]], tone = [0.78, 1, 0.9, 0.7][k], uv = Array(4).fill([0, tone]), tip = [s.x, ARROW_Y - 13, s.z], hi = (v, r, y) => [s.x + v[0] * r, y, s.z + v[1] * r];
        quad([hi(p, 1, ARROW_Y), hi(q, 1, ARROW_Y), tip, tip], 3, b, uv); quad([hi(p, 0.42, ARROW_Y + 11), hi(q, 0.42, ARROW_Y + 11), hi(q, 0.42, ARROW_Y), hi(p, 0.42, ARROW_Y)], 3, b, uv); quad([hi(p, 1, ARROW_Y), hi(q, 1, ARROW_Y), hi(q, 0.42, ARROW_Y), hi(p, 0.42, ARROW_Y)], 3, b, uv);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 3)); g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2));
    mesh.geometry.dispose(); mesh.geometry = g;
  }
  return {
    mesh,
    show(ids, best) { const k = `${ids.join()}|${best}`; if (k !== key) { build(ids, best); key = k; } mesh.visible = ids.length > 0; },
    hide() { mesh.visible = false; },
    update(dt) { uniforms.uTime.value = (uniforms.uTime.value + dt) % 1000; },
    dispose() { mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}
