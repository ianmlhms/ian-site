/* Findel, fly part: what glows and smokes around the landing: approach frames, touchdown zone, PAPI, tyre smoke and spray, rain on the window. */
import { APPROACH, DEG, clamp, pathY } from "./config.js";

const SIGN = [1, 0.8, 0.04];      // the yellow of the airport signs (written to the screen as it is, no tone mapping)

/** Frames in the sky along the ideal path: one instanced mesh. The next one shines, a hit one turns green and opens up. */
export function createGates(THREE, max = 14) {
  const outer = 0.5, inner = 0.462, corner = 0.13;
  const square = (P, r, c) => { P.moveTo(-r + c, -r); P.lineTo(r - c, -r); P.quadraticCurveTo(r, -r, r, -r + c); P.lineTo(r, r - c); P.quadraticCurveTo(r, r, r - c, r); P.lineTo(-r + c, r); P.quadraticCurveTo(-r, r, -r, r - c); P.lineTo(-r, -r + c); P.quadraticCurveTo(-r, -r, -r + c, -r); return P; };
  const shape = square(new THREE.Shape(), outer, corner); shape.holes.push(square(new THREE.Path(), inner, corner * 0.8));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -0.025).rotateY(Math.PI / 2);
  geo.setAttribute("glow", new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uBright: { value: 1 } },
    vertexShader: "attribute vec4 glow; varying vec4 vGlow; varying float vEdge; void main(){ vGlow = glow; vEdge = normal.x; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float uBright; varying vec4 vGlow; varying float vEdge; void main(){ gl_FragColor = vec4(vGlow.rgb * uBright * (0.7 + 0.3 * abs(vEdge)), vGlow.a); }",
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.count = 0;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3(), glow = geo.attributes.glow, age = new Float32Array(max);
  return {
    object: mesh,
    update(gates, body, frame, dt, t, night) {
      mesh.count = Math.min(max, gates.length); let next = true;
      for (let i = 0; i < mesh.count; i++) {
        const g = gates[i], ahead = g.s - body.s;
        let a, size = g.size, r = SIGN[0], gr = SIGN[1], b = SIGN[2];
        if (g.state === 0) {
          age[i] = 0;
          a = next ? 0.95 : g.bright ? 0.8 : 0.5 * clamp(1 - (ahead - 900) / 3800, 0.25, 1); if (next) size *= 1 + 0.02 * Math.sin(t * 5); next = false;
        } else {      // passed: a big frame would sweep across the whole picture, so a hit leaves only a small green one just ahead of the plane
          age[i] += dt; a = g.state === 1 ? clamp(1 - age[i] / 0.5, 0, 1) * 0.9 : 0; size = 6 + age[i] * 8; r = 0.08; gr = 0.9; b = 0.25;
        }
        const hit = g.state !== 0;
        m.compose(p.set(frame.x(hit ? body.s + 12 : g.s), hit ? body.y : g.y, frame.z(hit ? body.c : 0)), q, k.set(size, size, size)); mesh.setMatrixAt(i, m);
        glow.setXYZW(i, r, gr, b, a);
      }
      mat.uniforms.uBright.value = 1 - 0.25 * night;
      mesh.instanceMatrix.needsUpdate = true; glow.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}

/** The yellow landing zone painted in light on the runway: chevrons that run along it. */
export function createZone(THREE) {
  const [a, b] = APPROACH.zone, baseLen = b - a, geo = new THREE.PlaneGeometry(baseLen, 44).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    uniforms: { uT: { value: 0 }, uA: { value: 1 }, uL: { value: baseLen }, uBase: { value: baseLen }, uSide: { value: 1 } },
    vertexShader: "varying vec2 vP; uniform float uL; uniform float uBase; uniform float uSide; void main(){ vP = vec2(position.x * (uL / uBase) * uSide + uL * 0.5, position.z); vec4 w = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `varying vec2 vP; uniform float uT, uA, uL;
      void main(){ float e = min(min(vP.x, uL - vP.x), 22.0 - abs(vP.y)); float line = 1.0 - smoothstep(1.4, 2.0, e);
        float s = fract((vP.x - (22.0 - abs(vP.y)) * 1.2 - uT * 60.0) / 64.0); float chev = smoothstep(0.0, 0.03, s) * (1.0 - smoothstep(0.2, 0.23, s));
        float a = max(line * 0.95, 0.1 + chev * 0.34); gl_FragColor = vec4(${SIGN.map((v) => v.toFixed(3)).join(",")}, a * uA); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 4;
  return { object: mesh, place(frame, range = APPROACH.zone) { const [za, zb] = range, len = Math.max(10, zb - za); mesh.position.set(frame.x((za + zb) / 2), 0.16, 0); mesh.scale.x = len / baseLen; mat.uniforms.uL.value = len; mat.uniforms.uSide.value = frame.sign; }, update(t, alpha) { mat.uniforms.uT.value = t; mat.uniforms.uA.value = alpha; mesh.visible = alpha > 0.01; }, dispose() { geo.dispose(); mat.dispose(); } };
}

/** Four lamps left of the aim point. Red = too low, white = too high, two and two = right. Drawn a little larger and wider apart far away. */
export function createPapi(THREE) {
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3)); geo.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(12), 3));
  const mat = glowMaterial(THREE), points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 6;
  const LIMITS = [3.5, 3.17, 2.83, 2.5], pos = geo.attributes.position, tint = geo.attributes.tint;     // from the outer lamp to the one beside the runway
  return {
    object: points,
    update(body, frame, pixels, clear) {
      const d = Math.max(30, APPROACH.aim - body.s), angle = Math.atan2(body.y, d) / DEG, gap = Math.max(9, d * 0.0075);
      for (let i = 0; i < 4; i++) {
        pos.setXYZ(i, frame.x(APPROACH.aim), 2.2, frame.z(-(44 + (3 - i) * gap)));
        const white = clamp((angle - LIMITS[i]) / 0.08 + 0.5, 0, 1);
        tint.setXYZ(i, 1, 0.08 + 0.92 * white, 0.04 + 0.9 * white);
      }
      pos.needsUpdate = tint.needsUpdate = true;
      mat.uniforms.uMin.value = 5.5 * pixels; mat.uniforms.uScale.value = 1100 * pixels; mat.uniforms.uA.value = body.s > APPROACH.aim + 60 ? 0 : clamp(Math.exp(-Math.hypot(d, body.y) / clear), 0, 1);
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
function glowMaterial(THREE) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uMin: { value: 6 }, uScale: { value: 1000 }, uA: { value: 1 } },
    vertexShader: "attribute vec3 tint; varying vec3 vT; uniform float uMin, uScale; void main(){ vT = tint; vec4 v = viewMatrix * modelMatrix * vec4(position,1.0); gl_Position = projectionMatrix * v; gl_PointSize = 2.2 * max(uMin, uScale * 1.4 / max(1.0, -v.z)); }",
    fragmentShader: "varying vec3 vT; uniform float uA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float core = 1.0 - smoothstep(0.34, 0.46, d); float halo = pow(max(0.0, 1.0 - d), 2.5) * 0.55; gl_FragColor = vec4(mix(vT, vec3(1.0), smoothstep(0.3, 0.0, d) * 0.45), min(1.0, core + halo) * uA); }",
  });
}

/** Round soft puffs in one draw call: tyre smoke, spray on a wet runway, snow dust. */
export function createSmoke(THREE, max = 200) {
  const geo = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(max * 3), 3), look = new THREE.BufferAttribute(new Float32Array(max * 3), 3);
  geo.setAttribute("position", pos); geo.setAttribute("look", look);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uScale: { value: 1000 }, uLight: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: "attribute vec3 look; varying vec2 vL; uniform float uScale; void main(){ vec4 v = viewMatrix * modelMatrix * vec4(position,1.0); gl_Position = projectionMatrix * v; gl_PointSize = min(900.0, uScale * look.x / max(0.5, -v.z)); vL = vec2(look.y * smoothstep(8.0, 45.0, -v.z), look.z); if (look.y <= 0.0) gl_Position = vec4(2.0); }",
    fragmentShader: "varying vec2 vL; uniform vec3 uLight; void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0; p += 0.05 * vec2(sin(p.y * 9.0 + vL.y * 40.0), sin(p.x * 11.0 - vL.y * 23.0)); d = max(d, length(p) * 2.1); float a = smoothstep(1.0, 0.05, d); a *= a * (3.0 - 2.0 * a) * vL.x; if (a < 0.004) discard; gl_FragColor = vec4(uLight * (0.9 + 0.2 * (0.5 - p.y)), a); }",
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 7;
  const P = Array.from({ length: max }, () => ({ life: 0, span: 1, vx: 0, vy: 0, vz: 0, size: 1, grow: 1, a: 0 })); let head = 0, wobble = 0;
  return {
    object: points,
    puff(x, y, z, vx, vy, vz, size, grow, span, a) { const i = head; head = (head + 1) % max; const p = P[i]; p.life = p.span = span; p.vx = vx; p.vy = vy; p.vz = vz; p.size = size; p.grow = grow; p.a = a; pos.setXYZ(i, x, y, z); look.setZ(i, (wobble = (wobble + 0.37) % 1)); },
    update(dt, height, fov, night) {
      for (let i = 0; i < max; i++) {
        const p = P[i]; if (p.life <= 0) { look.setY(i, 0); continue; }
        p.life -= dt; const drag = Math.exp(-1.6 * dt); p.vx *= drag; p.vy *= drag; p.vz *= drag; p.size += p.grow * dt;
        pos.setXYZ(i, pos.getX(i) + p.vx * dt, Math.max(p.size * 0.2, pos.getY(i) + p.vy * dt), pos.getZ(i) + p.vz * dt);
        const k = clamp(p.life / p.span, 0, 1); look.setXYZ(i, p.size, p.a * Math.min(1, k * 1.6), look.getZ(i));
      }
      pos.needsUpdate = look.needsUpdate = true;
      mat.uniforms.uScale.value = height / (2 * Math.tan(fov * DEG / 2)); mat.uniforms.uLight.value.setScalar(0.92 - 0.72 * night);
    },
    clear() { P.forEach((p) => { p.life = 0; }); },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

/** Drops on the windscreen: beads that sit and slip, blown upwards by the speed. A plane right behind the cockpit frame. */
export function createWindow(THREE) {
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, uniforms: { uT: { value: 0 }, uRain: { value: 0 }, uAspect: { value: 1 }, uLight: { value: 1 }, uWind: { value: 1 }, uWipe: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uT, uRain, uAspect, uLight, uWind, uWipe;
      vec3 h3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
      vec2 layer(vec2 uv, float n, float speed){ uv *= n; uv.y -= uT * speed * uWind; vec2 id = floor(uv); vec3 r = h3(id); vec2 p = fract(uv) - 0.5; p.x += (r.x - 0.5) * 0.55; p.y += (r.y - 0.5) * 0.4;
        float t = fract(uT * (0.12 + r.z * 0.22) + r.x * 7.0); float size = 0.05 + 0.13 * r.y; float live = step(r.z, uRain * 0.85) * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.7, 1.0, t));
        p.y *= 0.62; float d = length(p) / size; float bead = (1.0 - smoothstep(0.75, 1.0, d)) * live; float shine = p.y / size; return vec2(bead, bead * shine); }
      void main(){ vec2 uv = vec2(vUv.x * uAspect, vUv.y); vec2 a = layer(uv, 11.0, 0.02), b = layer(uv + 3.7, 21.0, 0.05), c = layer(uv + 9.1, 34.0, 0.0); vec2 s = a + b * 0.8 + c * 0.6;
        float light = 0.45 + 0.55 * clamp(0.5 - s.y * 0.9, 0.0, 1.0); float al = clamp(s.x, 0.0, 1.0) * 0.42; gl_FragColor = vec4(vec3(light) * uLight, al * smoothstep(0.0, 0.05, uRain)); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 48; mesh.visible = false;
  return { object: mesh, update(t, rain, aspect, night, speed) { mesh.visible = rain > 0.02; const u = mat.uniforms; u.uT.value = t; u.uRain.value = rain; u.uAspect.value = aspect; u.uLight.value = 1 - 0.75 * night; u.uWind.value = speed / 60; }, dispose() { geo.dispose(); mat.dispose(); } };
}
export { pathY };
