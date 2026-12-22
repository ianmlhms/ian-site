/* The trodden ground round the lift stations: where people queue, step into their skis and come off a lift the snow is packed, grey and
 * full of boot marks, melting to a dark seam against the building, and it lies in the soft shade of the roof.
 * One decal per station end on the ground's own 2.5 m lattice (surface.js diagonalIsMain), MULTIPLIED over the snow: it only darkens what
 * lies there, so the light, the shadows and the weather stay the ground's. Built when the camera first comes within SHOW m, drawn only
 * there; a floor or a street above it hides it. */
import { diagonalIsMain } from './surface.js';
import { gpuOnly } from './gpu-mem.js';

const THREE = window.THREE;
const LAT = 2.5, REACH = 7, LIFT = 0.012;
const SHOW = 170, DROP = 420;

function material(env) {
  return new THREE.ShaderMaterial({
    uniforms: env.u, transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3,
    vertexShader: `
      attribute vec2 aOut; varying vec2 vOut; varying vec3 vW; varying float vDist;
      void main(){ vOut = aOut; vW = position; vec4 mv = viewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform sampler2D uNoise, uDetail; uniform float uFogDensity, uSnowfall;
      varying vec2 vOut; varying vec3 vW; varying float vDist;
      void main(){
        vec2 p = vW.xz;
        vec4 n = texture2D(uNoise, p * 0.043), d = texture2D(uDetail, p * 0.41), b = texture2D(uDetail, p * 0.13 + 0.31);
        // vOut = metres outside the station's footprint / outside its queue (0 inside)
        float far = min(vOut.x, vOut.y), rag = (n.r - 0.5) * 4.6 + (b.a - 0.5) * 2.2;
        float trod = 1.0 - smoothstep(1.2, ${REACH.toFixed(1)} - 0.8, far + rag);
        float marks = smoothstep(0.40, 0.62, d.a * 0.55 + d.b * 0.45);
        float wet = (1.0 - smoothstep(0.1, 1.15, vOut.x + (b.b - 0.5) * 1.5 + (n.g - 0.5) * 0.9));
        float nearK = 1.0 - smoothstep(18.0, 70.0, vDist);
        vec3 k = mix(vec3(1.0), vec3(0.915, 0.91, 0.905) * (1.0 - 0.17 * marks * nearK) * (1.0 + 0.14 * (n.b - 0.5)), trod * (1.0 - 0.45 * uSnowfall));
        k *= mix(vec3(1.0), vec3(0.72, 0.735, 0.755), wet * (1.0 - 0.4 * uSnowfall));
        k *= 1.0 - 0.17 * (1.0 - smoothstep(-0.5, 3.2, vOut.x));                                    // the sky the roof takes away
        float air = max(1.0 - exp(-uFogDensity * vDist * 1.4), smoothstep(${(SHOW * 0.6).toFixed(1)}, ${SHOW.toFixed(1)}, vDist));
        gl_FragColor = vec4(mix(k, vec3(1.0), clamp(air, 0.0, 1.0)), 1.0);
      }`,
  });
}

/** Metres outside a rect { a0, a1, b0, b1 } (0 inside). */
const outside = (r, l) => Math.hypot(Math.max(r.a0 - l.a, 0, l.a - r.a1), Math.max(r.b0 - l.b, 0, l.b - r.b1));

/** sites = lift-site.js sites; height(x, z) = the ground they stand on. */
export function createStationAprons({ group, env, sites, height }) {
  const mat = material(env), spots = [];
  for (const site of sites) for (const f of site.ends) spots.push({ f, queue: f === site.bottom ? site.queue : null, mesh: null });
  function build({ f, queue }) {
    const areas = [f, queue].filter(Boolean), tmp = {};
    const c = areas.flatMap((o) => { const r = o.rect; return [[r.a0, r.b0], [r.a1, r.b0], [r.a0, r.b1], [r.a1, r.b1]].map(([a, b]) => o.toWorld(a, b, {})); });
    const lo = (k) => Math.floor((Math.min(...c.map((p) => p[k])) - REACH) / LAT), hi = (k) => Math.ceil((Math.max(...c.map((p) => p[k])) + REACH) / LAT);
    const i0 = lo('x'), i1 = hi('x'), j0 = lo('z'), j1 = hi('z'), nodes = new Map(), pos = [], out = [];
    const node = (i, j) => {
      const key = i * 100003 + j;
      let n = nodes.get(key);
      if (!n) { const x = i * LAT, z = j * LAT; nodes.set(key, (n = [x, height(x, z) + LIFT, z, outside(f.rect, f.toLocal(x, z, tmp)), queue ? outside(queue.rect, queue.toLocal(x, z, tmp)) : 99])); }
      return n;
    };
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const a = node(i, j), b = node(i + 1, j), e = node(i, j + 1), d = node(i + 1, j + 1);
      if (Math.min(...[a, b, e, d].map((n) => Math.min(n[3], n[4]))) > REACH) continue;
      for (const n of diagonalIsMain(i, j) ? [a, d, b, a, e, d] : [a, e, b, b, e, d]) { pos.push(n[0], n[1], n[2]); out.push(n[3], n[4]); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(gpuOnly(g), mat);
    m.name = 'ski-lift-apron'; m.renderOrder = 1;
    group.add(m);
    return m;
  }
  return {
    spots,
    update(x, z) {
      for (const s of spots) {
        const d = Math.hypot(s.f.x - x, s.f.z - z);
        if (d < SHOW && !s.mesh) s.mesh = build(s);
        else if (d > DROP && s.mesh) { group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; }
        if (s.mesh) s.mesh.visible = d < SHOW + 30;
      }
    },
    dispose() { for (const s of spots) if (s.mesh) s.mesh.geometry.dispose(); mat.dispose(); },
  };
}
