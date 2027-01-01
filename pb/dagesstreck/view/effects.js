/* What moves around the car: dust, spray and water drops, the marks of the tyres, and the rain or snow of the day. */
import { PAINT_LIGHT_GLSL } from '../../lux-roam/light-glsl.js';
import { MAT } from '../worlds.js';
const T = window.THREE;
const PUFFS = 140, MARKS = 700, DROPS = 1500, BOX = 30;

export function createEffects(env, look, weather) {
  const group = new T.Group(); group.matrixAutoUpdate = false;
  // ---- puffs
  const at = new Float32Array(PUFFS * 3), how = new Float32Array(PUFFS * 4), life = new Float32Array(PUFFS), speed = new Float32Array(PUFFS * 3), span = new Float32Array(PUFFS);
  const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(at, 3).setUsage(T.DynamicDrawUsage)); pg.setAttribute('how', new T.BufferAttribute(how, 4).setUsage(T.DynamicDrawUsage));
  const puffs = new T.Points(pg, new T.ShaderMaterial({
    uniforms: { ...env.uniforms, uSize: { value: 700 } }, transparent: true, depthWrite: false,
    vertexShader: 'attribute vec4 how; uniform float uSize; varying vec4 vC; varying float vTurn; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = vec4(how.rgb, fract(how.a)); vTurn = position.x * 3.0; gl_PointSize = min(260.0, floor(how.a) * 0.01 * uSize / max(-mv.z, 0.5)); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `precision highp float; ${PAINT_LIGHT_GLSL} varying vec4 vC; varying float vTurn; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = length(p), edge = 0.82 + 0.16 * sin(atan(p.y, p.x) * 5.0 + vTurn); if (d > edge) discard; vec3 c = paintLight(vC.rgb, normalize(vec3(p.x * 0.5, 1.0 - p.y * 0.6, 0.3)), 0.8, 1.15); gl_FragColor = vec4(c, vC.a * smoothstep(edge, edge * 0.45, d)); }`,
  }));
  puffs.frustumCulled = false; puffs.renderOrder = 14; group.add(puffs);
  let next = 0;
  const puff = (x, y, z, vx, vy, vz, size, seconds, colour, alpha) => { const i = next; next = (next + 1) % PUFFS; at.set([x, y, z], i * 3); speed.set([vx, vy, vz], i * 3); life[i] = span[i] = seconds; how.set([...colour, Math.round(size * 100) + Math.min(0.95, alpha)], i * 4); };
  // ---- tyre marks: a ring of flat pieces
  const mp = new Float32Array(MARKS * 12), ma = new Float32Array(MARKS * 4), mi = []; for (let i = 0; i < MARKS; i++) mi.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  const mg = new T.BufferGeometry(); mg.setAttribute('position', new T.BufferAttribute(mp, 3).setUsage(T.DynamicDrawUsage)); mg.setAttribute('dark', new T.BufferAttribute(ma, 1).setUsage(T.DynamicDrawUsage)); mg.setIndex(mi);
  const marks = new T.Mesh(mg, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute float dark; varying float vD; void main(){ vD = dark; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float vD; void main(){ gl_FragColor = vec4(0.05, 0.045, 0.05, vD); }' }));
  marks.frustumCulled = false; group.add(marks);
  let mark = 0; const last = [null, null];
  // ---- rain or snow: points or strokes that repeat in a box around the camera
  let fall = null;
  if (weather === 'rain' || weather === 'snow') {
    const snow = weather === 'snow', n = snow ? DROPS : DROPS * 2, p = new Float32Array(n * 3), e = new Float32Array(n); for (let i = 0; i < DROPS; i++) { const q = [Math.random() * BOX, Math.random() * BOX, Math.random() * BOX]; if (snow) { p.set(q, i * 3); e[i] = Math.random(); } else { p.set(q, i * 6); p.set(q, i * 6 + 3); e[i * 2 + 1] = 1; } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('end', new T.BufferAttribute(e, 1));
    const m = new T.ShaderMaterial({
      uniforms: { uT: env.uniforms.uTime, uCam: { value: new T.Vector3() }, uGo: { value: new T.Vector3() }, uSky: env.uniforms.uSkyHorizon, uSize: { value: 700 } }, transparent: true, depthWrite: false,
      vertexShader: `attribute float end; uniform float uT, uSize; uniform vec3 uCam, uGo; varying float vA; void main(){ vec3 v = vec3(${snow ? '0.9, -2.2, 0.5' : '1.2, -17.0, 0.6'}); vec3 q = position + v * uT; ${snow ? 'q.xz += 0.5 * vec2(sin(uT + end * 40.0), cos(uT * 0.8 + end * 30.0));' : ''} vec3 p = uCam + mod(q - uCam, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)}; ${snow ? '' : 'p += (v - uGo * 0.5) * 0.035 * end;'} vec4 mv = viewMatrix * vec4(p, 1.0); vA = smoothstep(15.0, 6.0, -mv.z) * smoothstep(0.6, 2.0, -mv.z); gl_PointSize = ${snow ? '(0.035 + 0.04 * end) * uSize / max(-mv.z, 0.6)' : '1.0'}; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uSky; varying float vA; void main(){ ${snow ? 'float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(mix(uSky, vec3(1.0), 0.7), vA * 0.85 * smoothstep(0.5, 0.25, d));' : 'gl_FragColor = vec4(mix(uSky, vec3(1.0), 0.5), vA * 0.34);'} }`,
    });
    fall = snow ? new T.Points(g, m) : new T.LineSegments(g, m); fall.frustumCulled = false; fall.renderOrder = 15; group.add(fall);
  }
  const earth = look.land.earth.map((v) => Math.min(1, v * 1.35 + 0.12)), SNOWY = [0.95, 0.97, 1], FOAM = look.water.kind === 1 ? [1, 0.5, 0.12] : [0.85, 0.93, 0.95], SMOKE = [0.78, 0.77, 0.76];
  let due = 0, hits = 0, landed = 0, wasSinking = 0;
  return {
    group,
    /** The car of this frame. */
    update(dt, c, sinking, camera, height) {
      const v = Math.hypot(c.vx, c.vz), ground = c.wheels > 1, loose = c.mat === MAT.gravel || c.mat === MAT.land, slide = ground && (c.slide !== 0 || c.slip > 2.4) && v > 6, snowy = env.uniforms.uSnow.value > 0.5;
      const colour = snowy ? SNOWY : loose ? earth : SMOKE, back = (side, up) => [c.x - c.fx * 1.35 + c.rx * 0.78 * side, c.y - 0.45 + up, c.z - c.fz * 1.35 + c.rz * 0.78 * side];
      due += dt * (slide ? 46 : ground && v > 9 && (loose || snowy) ? 24 : 0);
      for (; due > 1; due--) { const s = Math.random() < 0.5 ? -1 : 1, [x, y, z] = back(s, 0.1); puff(x, y, z, c.vx * 0.22 + (Math.random() - 0.5) * 2, 0.9 + Math.random() * 1.3, c.vz * 0.22 + (Math.random() - 0.5) * 2, 0.7 + Math.random() * 0.5, 0.55 + Math.random() * 0.4, colour, slide ? 0.5 : 0.36); }
      if (c.landed !== landed) { if (c.landed > landed) for (let i = 0; i < 12; i++) { const a = Math.random() * 6.3; puff(c.x + Math.cos(a), c.y - 0.4, c.z + Math.sin(a), Math.cos(a) * 3 + c.vx * 0.5, 0.8, Math.sin(a) * 3 + c.vz * 0.5, 0.8, 0.6, colour, 0.5); } landed = c.landed; }
      if (c.hits !== hits) { if (c.hits > hits) for (let i = 0; i < 7; i++) puff(c.x + c.fx * 1.5, c.y, c.z + c.fz * 1.5, (Math.random() - 0.5) * 6, 1 + Math.random() * 3, (Math.random() - 0.5) * 6, 0.35, 0.4, [1, 0.85, 0.5], 0.8); hits = c.hits; }
      if (sinking && !wasSinking) for (let i = 0; i < 40; i++) { const a = Math.random() * 6.3, r = 1.5 + Math.random() * 4; puff(c.x + Math.cos(a), c.y + 0.2, c.z + Math.sin(a), Math.cos(a) * r + c.vx * 0.2, 4 + Math.random() * 7, Math.sin(a) * r + c.vz * 0.2, 0.6 + Math.random() * 0.6, 0.8 + Math.random() * 0.4, FOAM, 0.85); }
      wasSinking = sinking;
      for (let i = 0; i < PUFFS; i++) { if (life[i] <= 0) { how[i * 4 + 3] = 0; continue; } life[i] -= dt; speed[i * 3 + 1] -= dt * (span[i] > 0.79 ? 11 : 1.2); for (let k = 0; k < 3; k++) at[i * 3 + k] += speed[i * 3 + k] * dt; const size = Math.floor(how[i * 4 + 3]) + dt * 130, a = Math.max(0, (life[i] / span[i]) * 0.55); how[i * 4 + 3] = life[i] > 0 ? Math.round(size) + a : 0; }
      pg.attributes.position.needsUpdate = pg.attributes.how.needsUpdate = true;
      // marks on hard ground
      [-1, 1].forEach((s, k) => {
        if (!slide || (loose && !snowy)) { last[k] = null; return; }
        const [x, y, z] = back(s, 0.02), S = c.track.surface, h = S.query(x, z, y + 0.6) + 0.02, now = [x - c.rx * 0.12, h, z - c.rz * 0.12, x + c.rx * 0.12, h, z + c.rz * 0.12], old = last[k];
        if (old && Math.hypot(old[0] - now[0], old[2] - now[2]) < 0.35) return;
        if (old && Math.hypot(old[0] - now[0], old[2] - now[2]) < 4) { mp.set([...old, now[3], now[4], now[5], now[0], now[1], now[2]], mark * 12); ma.fill(snowy ? 0.16 : 0.36, mark * 4, mark * 4 + 4); mark = (mark + 1) % MARKS; mg.attributes.position.needsUpdate = mg.attributes.dark.needsUpdate = true; }
        last[k] = now;
      });
      puffs.material.uniforms.uSize.value = height * 0.9;
      if (fall) { const u = fall.material.uniforms; u.uCam.value.copy(camera.position); u.uGo.value.set(c.vx, c.vy, c.vz); u.uSize.value = height; }
    },
    clear() { life.fill(0); ma.fill(0); mg.attributes.dark.needsUpdate = true; last.fill(null); hits = landed = wasSinking = 0; },
  };
}
