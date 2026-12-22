/* Round 7-C: the snow the skis throw (replaces the small puffs of effects.js createSpray; same update call from main.js).
 *   carve   a visible spray ARC off the outside ski on every carve: a fan of grains thrown out and up, more and further the faster and the
 *           higher the edge angle; skids and the snowplough throw a lower sheet ahead
 *   powder  a rolling plume behind the loaded edge, a thinner one on groomers, bursts at the lip and on landing
 *   light   backlit snow dust: grains between the camera and a low sun light up warm (forward scattering), only when the sun is out
 *   tracks  two ski tracks pressed into the fresh snow off the piste (a ring buffer of ground quads, fading out after a minute)
 * Budget: Niddreg 160 grains + 90 track segments, Mëttel 320 + 260, Héich 520 + 420; two draw calls (points, tracks). */
const THREE = window.THREE;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const SPRAY_BUDGET = Object.freeze({
  low: { grains: 160, tracks: 90, rate: 135, mist: 26, maxPoint: 132 },
  medium: { grains: 320, tracks: 260, rate: 190, mist: 45, maxPoint: 240 },
  high: { grains: 520, tracks: 420, rate: 230, mist: 65, maxPoint: 380 },
});
const TRACK_STEP = 0.7;            // m between track segments
const TRACK_LIFE = 60;             // s

export function createSnowSpray({ scene, env, level = 'medium', height, nearBough = null }) {
  const budget = SPRAY_BUDGET[level] || SPRAY_BUDGET.medium;
  const N = budget.grains;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N), size = new Float32Array(N), kind = new Float32Array(N), decay = new Float32Array(N);
  const floor = new Float32Array(N * 3);  // height above the snow at this centre and two slopes at take-off
  let slopeX = 0, slopeZ = 0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aLife', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aFloor', new THREE.BufferAttribute(floor, 3).setUsage(THREE.DynamicDrawUsage));
  const u = { ...env.u, uScale: { value: 600 }, uMaxPoint: { value: budget.maxPoint }, uRider: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    defines: { POWDER: level === 'high' ? 2 : level === 'low' ? 0 : 1 },
    vertexShader: `attribute float aLife, aSize, aKind; attribute vec3 aFloor; uniform float uScale, uMaxPoint; uniform vec4 uAir;
      uniform vec3 uSunDir; uniform sampler2D uShadow; uniform vec4 uShadowRect; uniform float uShadowOn;
      uniform vec3 uRider;
      varying float vA, vK, vGlow, vAge; varying vec3 vTint, vShade, vFloor, vRider;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        if (aLife <= 0.0 || mv.z > -0.75) {
          gl_PointSize = 1.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;
        }
        gl_Position = projectionMatrix * mv;
        vAge = 1.0 - aLife; vK = aKind;
        float grow = aKind > 0.5 ? 0.48 + 2.4 * sqrt(vAge) : 1.0 - vAge * 0.36;
        float px = clamp(aSize * grow * uScale / -mv.z, 1.0, uMaxPoint);
        gl_PointSize = px;
        // Project the local snow plane onto the billboard. Its foot fades without needing a depth texture.
        vec3 normal = mat3(viewMatrix) * vec3(-aFloor.y, 1.0, -aFloor.z);
        vFloor = vec3(normal.x, -normal.y, 0.0) * (0.5 * px * -mv.z / uScale);
        vFloor.z = aFloor.x;
        // Keep the rider readable when the chase camera looks straight through a long plume.
        // Project each puff onto the rider's depth plane, in metres (independent of resolution and FOV).
        vec3 rider = (viewMatrix * vec4(uRider, 1.0)).xyz;
        vRider = vec3(mv.xy * (rider.z / mv.z) - rider.xy, 0.5 * px * -rider.z / uScale);
        if (rider.z > -1.0 || rider.z > mv.z) vRider = vec3(2.0, 0.0, 0.0);
        vec3 toP = normalize(position - cameraPosition);
        float direct = smoothstep(0.23, 0.95, uAir.z);
        #if POWDER > 0
          direct *= mix(1.0, texture2D(uShadow, (position.xz - uShadowRect.xy) / uShadowRect.zw).r, uShadowOn);
        #endif
        vGlow = direct * pow(max(dot(toP, uSunDir), 0.0), 4.0);
        vec3 tint = mix(vec3(0.82, 0.875, 0.965), vec3(0.985, 0.99, 1.0), direct * 0.82);
        vShade = mix(vec3(0.655, 0.735, 0.86), vec3(0.83, 0.885, 0.96), direct);          // in the sun the hollows of the cloud stay bright, or it reads as blue smoke
        vTint = mix(tint, vec3(1.0, 0.957, 0.87), vGlow * (0.32 + 0.34 * uAir.y));
        vA = aLife * smoothstep(0.8, 2.65, -mv.z);
      }`,
    fragmentShader: `varying float vA, vK, vGlow, vAge; varying vec3 vTint, vShade, vFloor, vRider;
      uniform sampler2D uCloudTex;
      void main(){
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float r = dot(c, c);
        if (r >= 1.0) discard;
        if (vK < 0.5) {
          // Small icy chips have a bright core. No texture reads for these, even on Héich.
          float a = (1.0 - smoothstep(0.1, 0.92, r + abs(c.x - 0.54 * c.y) * 0.38)) * vA * (0.8 + 0.2 * vGlow);
          gl_FragColor = vec4(mix(vTint, vec3(1.0), 0.74), a);
          return;
        }
        float body = (1.0 - r) * smoothstep(0.0, 0.24, dot(vec3(c, 1.0), vFloor));
        vec2 offset = (vRider.xy + vec2(c.x, -c.y) * vRider.z) * vec2(1.13, 1.0);
        offset.y -= clamp(offset.y, -1.0, 0.55);                                // the whole figure from the boots to the helmet, not just the chest
        body *= 0.1 + 0.9 * smoothstep(0.05, 0.62, dot(offset, offset));
        float light = -c.y;
        #if POWDER > 0
          // The seed travels with the puff. Erode the fringe into wisps with the sky's existing noise.
          vec2 uv = vec2(vK, vK * 5.7) + c * 0.28 + vec2(0.07, 0.19) * vAge;
          vec4 n = textureLod(uCloudTex, uv, 0.0);
          float billow = (n.r - 0.5) * 1.65 + (n.b - 0.5) * 0.86;
          #if POWDER > 1
            billow += (textureLod(uCloudTex, uv.yx * 2.6 - vAge * 0.32, 0.0).b - 0.5) * 0.62;
          #endif
          body *= smoothstep(-0.51, 0.5, billow + 0.3 - 0.46 * r);
          light += billow * 0.33;
        #else
          body *= body;
        #endif
        float rim = smoothstep(-0.26, 0.58, light + r * 0.34);
        vec3 col = mix(vShade, vTint, rim);
        col += vec3(0.24, 0.145, 0.05) * vGlow * rim;
        gl_FragColor = vec4(col, body * vA * (0.47 + 0.22 * vGlow));
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.name = 'ski-spray';
  points.frustumCulled = false;
  points.renderOrder = 7;
  scene.add(points);

  // tracks: M quads (two triangles each) on the ground, alpha from their age
  const M = budget.tracks * 2;
  const tPos = new Float32Array(M * 6 * 3), tBorn = new Float32Array(M * 6).fill(-1e6);
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage));
  tg.setAttribute('aBorn', new THREE.BufferAttribute(tBorn, 1).setUsage(THREE.DynamicDrawUsage));
  const tu = { uTime: { value: 0 } };
  const tmat = new THREE.ShaderMaterial({
    uniforms: tu, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `attribute float aBorn; uniform float uTime; varying float vA;
      void main(){ vA = 1.0 - clamp((uTime - aBorn) / ${TRACK_LIFE.toFixed(1)}, 0.0, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float vA; void main(){ if (vA <= 0.0) discard; gl_FragColor = vec4(0.55, 0.63, 0.78, 0.34 * vA); }`,
  });
  const tracks = new THREE.Mesh(tg, tmat);
  tracks.name = 'ski-tracks';
  tracks.frustumCulled = false;
  tracks.renderOrder = 2;
  scene.add(tracks);

  let next = 0, carry = 0, puffCarry = 0, wasLanded = 0, wasCrash = 0, tNext = 0, time = 0, lastTrackT = -1e9;
  let wasOnSnow = false, prevX = 0, prevZ = 0, prevY = 0, prevVy = 0;
  let last = null;                                    // last track point { x, z, hx, hz }
  const stats = { emitted: 0, powder: 0, tracks: 0 };
  let branchCheck = 0;
  function emit(x, y, z, vx, vy, vz, sz, k = 0, dec = 1.7) {
    const i = next; next = (next + 1) % N;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz; life[i] = 1; size[i] = sz; kind[i] = k; decay[i] = dec;
    if (k > 0.5) {
      floor[i * 3] = y - height(x, z);
      floor[i * 3 + 1] = slopeX; floor[i * 3 + 2] = slopeZ;
    }
    stats.emitted++;
    if (k > 0.5) stats.powder++;
  }
  function burst(s, power, fresh, lip) {
    const n = Math.round(budget.mist * power * (lip ? 0.39 : 0.57));
    for (let k = 0; k < n; k++) {
      const mist = k % 3 === 0;
      const a = Math.random() * Math.PI * 2, v = power * (1.5 + Math.random() * 3);
      const dx = Math.cos(a), dz = Math.sin(a);
      emit((lip ? prevX : s.x) + dx * 0.26, (lip ? prevY : s.y) + 0.14, (lip ? prevZ : s.z) + dz * 0.26,
        dx * v + s.vx * 0.42, 0.98 + Math.random() * v * 0.88, dz * v + s.vz * 0.42,
        mist ? 0.82 + Math.random() * 0.66 + fresh * 0.4 : 0.026 + Math.random() * 0.052,
        mist ? 1 + Math.random() : 0, mist ? 0.83 : 1.65);
    }
  }
  function trackQuad(ax, az, bx, bz, w) {
    const i = (tNext % M) * 18;
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, rx = -dz / L * w, rz = dx / L * w;
    const ya = height(ax, az) + 0.03, yb = height(bx, bz) + 0.03;
    const v = [ax - rx, ya, az - rz, bx - rx, yb, bz - rz, bx + rx, yb, bz + rz, ax - rx, ya, az - rz, bx + rx, yb, bz + rz, ax + rx, ya, az + rz];
    tPos.set(v, i);
    tBorn.fill(time, (tNext % M) * 6, (tNext % M) * 6 + 6);
    tNext++; stats.tracks++; lastTrackT = time;
  }
  return {
    stats, points, tracks,
    /** amount: 1 = skiing (0 = nothing new is thrown: map / pause); viewH = drawing buffer height (px), fov in degrees; packed = a
     *  ploughed street: no loose powder, no tracks. On a floor without snow (a station deck) the caller passes amount 0. */
    update(dt, s, amount, pixelRatio, camera = null, viewH = 900, board = false, packed = false) {
      time += dt; tu.uTime.value = time;
      u.uRider.value.set(s.x, s.y + 1.18, s.z);
      if (camera) u.uScale.value = viewH / (2 * Math.tan((camera.fov * Math.PI / 180) / 2));
      u.uMaxPoint.value = Math.min(budget.maxPoint * Math.max(1, pixelRatio), viewH * 0.38, 510);
      if (dt <= 0) return;                                          // a paused replay keeps the same cloud
      const speed = s.speed || 0, emitted = stats.emitted;
      const fresh = s.snow !== undefined && !packed ? clamp(1 - s.snow * 1.6, 0, 1) : 0;     // world.snow = the piste share: off the piste = fresh snow
      const onSnow = amount > 0 && !(s.rail >= 0);
      const grounded = s.grounded && !s.crash && onSnow;
      const fx = Math.cos(s.heading), fz = Math.sin(s.heading), sx = -fz, sz = fx;
      const tailX = s.x - fx * 0.61, tailZ = s.z - fz * 0.61;
      let tailY = s.y;
      if (onSnow && s.grounded && (speed > 0.8 || s.crash > 0)) {
        tailY = height(tailX, tailZ);
        const along = (height(s.x, s.z) - tailY) / 0.61;
        const across = height(tailX + sx, tailZ + sz) - tailY;
        slopeX = along * fx + across * sx; slopeZ = along * fz + across * sz;
      }
      // One burst per transition. Leave the lip cloud at the last contact, never at the rider's new altitude.
      if (onSnow && Math.abs(s.x - prevX) + Math.abs(s.z - prevZ) < 8) {
        if (s.crash > 0 && wasCrash <= 0) burst(s, 1.4, fresh, false);
        else if (s.landed > wasLanded && s.landed > 0.14 && speed > 3) {
          burst(s, clamp(0.66 + ((s.vy || 0) - prevVy) * 0.08, 0.65, 1.45), fresh, false);
        } else if (wasOnSnow && !s.grounded && speed > 4) burst(s, 0.85, fresh, true);
        // A little snowfall from an overhanging fir. Use the same pool, gated to ten proximity checks/s on Héich.
        if (level === 'high' && nearBough && grounded && speed > 5 && time >= branchCheck) {
          const b = nearBough(s.x, s.y, s.z);
          branchCheck = time + (b ? 1.7 : 0.1);
          if (b) for (let i = 0; i < 24; i++) {
            const puff = i % 3 === 0;
            emit(b.x + Math.random() - 0.5, b.y + Math.random() * 0.42, b.z + Math.random() - 0.5,
              Math.random() * 2.4 - 1.2, -2.6 - Math.random() * 2.2, Math.random() * 2.4 - 1.2,
              puff ? 1.18 : 0.066 + Math.random() * 0.095, puff ? 1 + Math.random() : 0, puff ? 0.89 : 1.58);
          }
        }
      }
      wasLanded = s.landed || 0; wasCrash = s.crash || 0; wasOnSnow = grounded;
      prevX = s.x; prevZ = s.z; prevY = s.y; prevVy = s.vy || 0;
      const edge = Math.abs(s.edge || 0), turn = Math.sign(s.edge || 0.0001), out = -turn;
      // the carve arc: a fan of grains off the outside ski's tail, out and up; scaled by the speed and the edge angle
      const carve = grounded && speed > 3 ? clamp(edge * 1.1 + (s.slip || 0) * 2.4 + (s.brake || 0) * 0.8, 0, 1.4) * smoothstep(3, 16, speed) : 0;
      const step = Math.min(dt, 0.09);
      carry += carve * step * budget.rate;
      while (carry > 1) {
        carry -= 1;
        const k = Math.random(), j = Math.random();
        const back = -0.25 - 0.75 * j;
        const x = s.x + fx * back + sx * out * 0.25, z = s.z + fz * back + sz * out * 0.25;
        const arc = (Math.random() - 0.3) * 1.2;                           // angle in the fan: mostly out, some back and up
        const power = (2 + 6 * k) * clamp(speed / 16, 0.3, 1.4) * (0.6 + edge * 0.6);
        const brakeFan = s.brake > 0.4 ? 1 : 0;
        const ox = sx * out * Math.cos(arc) - fx * Math.sin(arc) * 0.6, oz = sz * out * Math.cos(arc) - fz * Math.sin(arc) * 0.6;
        emit(x, tailY + 0.065, z,
          ox * power * (1 - brakeFan * 0.5) + fx * power * brakeFan * 0.6 + s.vx * 0.5,
          1.2 + 3.2 * k * (0.5 + edge),
          oz * power * (1 - brakeFan * 0.5) + fz * power * brakeFan * 0.6 + s.vz * 0.5,
          (0.028 + 0.053 * Math.random()) * (1 + 0.38 * fresh), 0, 1.4 + Math.random() * 0.4);
      }
      // Wind off the edge curls into a rolling sheet. The finer suspended snow lags behind the faster chips.
      const loose = grounded && speed > 0.8 ? fresh * (0.66 + 0.28 * smoothstep(2, 16, speed)) : 0;
      puffCarry += (loose + carve * 0.87) * step * budget.mist;
      while (puffCarry > 1) {
        puffCarry -= 1;
        const side = edge < 0.09 || s.brake > 0.45 || Math.random() < 0.17 * fresh ? (Math.random() < 0.5 ? -1 : 1) : out;
        const heightK = Math.random(), sideV = side * (0.39 + Math.random() * (1.35 + carve * 5.6));
        const spread = side * (0.09 + Math.random() * 0.16), follow = 0.36 + Math.random() * 0.27;
        const vx = s.vx * follow + sx * sideV, vz = s.vz * follow + sz * sideV;
        const vy = 0.65 + heightK * (1.02 + 3.75 * carve) + (vx * slopeX + vz * slopeZ) * 0.78;
        emit(tailX + sx * spread, tailY + 0.11 + heightK * 0.12, tailZ + sz * spread, vx, vy, vz,
          (0.61 + 0.55 * Math.random()) * (0.92 + fresh * 0.38 + carve * 0.39), 1 + Math.random(), 1.05 + 0.3 * Math.random() - fresh * 0.45);
      }
      // A board cuts one wide track. Skis leave two narrow parallel grooves.
      const drawn = tNext;
      if (grounded && fresh > 0.5) {
        if (!last) last = { x: s.x, z: s.z };
        const d = Math.hypot(s.x - last.x, s.z - last.z);
        if (d > TRACK_STEP && d < 6) {
          if (board) trackQuad(last.x, last.z, s.x, s.z, 0.13);
          else for (const side of [-0.12, 0.12]) trackQuad(last.x + sx * side, last.z + sz * side, s.x + sx * side, s.z + sz * side, 0.055);
          last = { x: s.x, z: s.z };
        } else if (d >= 6) last = { x: s.x, z: s.z };
      } else last = null;
      let any = false;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt * decay[i];
        if (life[i] <= 0) continue;
        any = true;
        const powder = kind[i] > 0.5;
        vel[i * 3 + 1] -= (powder ? 0.82 : 9.81) * dt;
        const drag = Math.max(0, 1 - (powder ? 1.6 : 2.4) * dt);
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; if (powder) vel[i * 3 + 1] *= drag;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (powder) floor[i * 3] += (vel[i * 3 + 1] - floor[i * 3 + 1] * vel[i * 3] - floor[i * 3 + 2] * vel[i * 3 + 2]) * dt;
      }
      points.visible = any;
      if (any) {
        g.attributes.position.needsUpdate = true; g.attributes.aLife.needsUpdate = true;
        g.attributes.aFloor.needsUpdate = true;
        if (stats.emitted !== emitted) { g.attributes.aSize.needsUpdate = true; g.attributes.aKind.needsUpdate = true; }
      }
      if (drawn !== tNext) { tg.attributes.position.needsUpdate = true; tg.attributes.aBorn.needsUpdate = true; }
      tracks.visible = stats.tracks > 0 && time - lastTrackT < TRACK_LIFE;
    },
    /** Live grains (tests). */
    live() { let n = 0, p = 0; for (let i = 0; i < N; i++) if (life[i] > 0) { n++; if (kind[i] > 0.5) p++; } return { grains: n, powder: p, tracks: Math.min(stats.tracks, M) }; },
    dispose() { scene.remove(points, tracks); g.dispose(); mat.dispose(); tg.dispose(); tmat.dispose(); },
  };
}
