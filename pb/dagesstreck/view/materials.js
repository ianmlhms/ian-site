/* The painted surfaces: land, road, things, water. All of them share the light of lux-roam/light-glsl.js. Colours are display values. */
import { PAINT_LIGHT_GLSL } from '../../lux-roam/light-glsl.js';
import { createRng } from '../../lux-roam/noise.js';

const T = window.THREE;
const HEAD = `varying vec3 vWorld, vN; varying float vDist; ${PAINT_LIGHT_GLSL}
  const vec3 LAMPS = vec3(1.0, 0.74, 0.42);                       // the street lamps, baked per corner
`;
const PLACE = `vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vec4 mv = viewMatrix * wp; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv;`;

/** One tile with three paintings in its colours: red broad strokes, green courses of stone, blue boards. */
export function brushTexture(renderer) {
  const S = 512, cv = document.createElement('canvas'), g = cv.getContext('2d'), rng = createRng(77), layers = [];
  cv.width = cv.height = S;
  const wrapped = (x, y, m, draw) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (x + dx > -m && x + dx < S + m && y + dy > -m && y + dy < S + m) { g.save(); g.translate(x + dx, y + dy); draw(); g.restore(); } };
  const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
  const keep = () => layers.push(g.getImageData(0, 0, S, S).data);
  // strokes of a broad brush, a little slanted, the later ones thinner
  g.fillStyle = grey(140); g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const big = i < 340, w = big ? 50 + rng() * 80 : 16 + rng() * 40, h = big ? 9 + rng() * 16 : 3 + rng() * 6, v = 140 + (rng() - 0.5) * (big ? 90 : 120), a = (rng() - 0.5) * 0.5;
    wrapped(rng() * S, rng() * S, w, () => { g.rotate(a); g.fillStyle = grey(v, 0.34); g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, 7); g.fill(); g.strokeStyle = grey(v + 26, 0.16); g.lineWidth = 1.4; for (let k = -2; k < 3; k++) { g.beginPath(); g.moveTo(-w * 0.8, (k * h) / 3); g.lineTo(w * 0.8, (k * h) / 3 + (rng() - 0.5) * 3); g.stroke(); } });
  }
  keep();
  // stones in courses with dark joints
  g.fillStyle = grey(84); g.fillRect(0, 0, S, S);
  for (let r = 0, y = 0; r < 12; r++) {
    const h = S / 12; let x = -rng() * 40;
    const first = x;
    while (x < S + first) {
      let w = 34 + rng() * 52; if (x + w > S + first - 20) w = S + first - x;
      const v = 128 + (rng() - 0.5) * 66;
      for (const dx of [0, S]) { g.fillStyle = grey(v); g.beginPath(); g.roundRect(x + dx + 2, y + 2, w - 4, h - 4, 6); g.fill(); g.fillStyle = grey(v + 26, 0.5); g.fillRect(x + dx + 5, y + 4, w - 10, 4); g.fillStyle = grey(v - 30, 0.35); g.fillRect(x + dx + 4, y + h - 9, w - 8, 5); }
      x += w;
    }
    y += h;
  }
  keep();
  // boards
  for (let r = 0; r < 8; r++) {
    const h = S / 8, v = 128 + (rng() - 0.5) * 50;
    g.fillStyle = grey(v); g.fillRect(0, r * h, S, h);
    for (let i = 0; i < 26; i++) { g.strokeStyle = grey(v + (rng() - 0.5) * 60, 0.35); g.lineWidth = 1 + rng() * 2; const y = r * h + 4 + rng() * (h - 8); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y + 5 * (rng() - 0.5), S * 0.6, y + 5 * (rng() - 0.5), S, y); g.stroke(); }
    g.fillStyle = grey(60, 0.85); g.fillRect(0, r * h, S, 3); g.fillStyle = grey(70, 0.8); g.fillRect(rng() * S, r * h, 3, h);
  }
  keep();
  const out = g.createImageData(S, S);
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = layers[0][i]; out.data[i + 1] = layers[1][i]; out.data[i + 2] = layers[2][i]; out.data[i + 3] = 255; }
  g.putImageData(out, 0, 0);
  const t = new T.CanvasTexture(cv);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.NoColorSpace; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return t;
}

const v3 = (a) => ({ value: new T.Vector3(...a) });

/** Houses, rocks, bridges. Attributes: color, info = (painting: 0 strokes, 1 stone, 2 boards, 3 metal, 4 slates, 5 rock; glow at night). */
export function thingMaterial(env, brush) {
  const m = new T.ShaderMaterial({
    uniforms: { ...env.uniforms, uBrush: { value: brush } }, side: T.DoubleSide,
    vertexShader: `attribute vec3 color; attribute vec2 info; varying vec3 vC; varying vec2 vInfo; varying vec3 vWorld, vN; varying float vDist; void main(){ ${PLACE} vC = color; vInfo = info; }`,
    fragmentShader: `precision highp float; ${HEAD} varying vec3 vC; varying vec2 vInfo; uniform sampler2D uBrush; uniform float uGlow;
      void main(){
        vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
        vec2 q = abs(N.y) > 0.72 ? vWorld.xz : vec2(dot(vWorld, normalize(vec3(-N.z, 0.0, N.x + 1e-4))), vWorld.y);
        float k = vInfo.x, far = 1.0 - smoothstep(60.0, 190.0, vDist), tone;
        float wide = texture2D(uBrush, q * 0.085).r;
        if (k < 0.5) tone = mix(0.5, texture2D(uBrush, q * 0.31).r, far) * 0.6 + wide * 0.4;
        else if (k < 1.5) tone = mix(0.5, texture2D(uBrush, q * 0.21).g, far) * 0.75 + wide * 0.25;
        else if (k < 2.5) tone = mix(0.5, texture2D(uBrush, q * 0.42).b, far) * 0.75 + wide * 0.25;
        else if (k < 3.5) { float s = abs(fract(q.x * 0.55) - 0.5); tone = 0.5 + 0.10 * smoothstep(0.42, 0.5, s) * far + (wide - 0.5) * 0.5; }
        else if (k > 4.5) { float y = vWorld.y + 0.9 * (texture2D(uBrush, vWorld.xz * 0.021).r - 0.5), bed = abs(fract(y * 0.52) - 0.5), fine_ = abs(fract(y * 1.9) - 0.5), up = texture2D(uBrush, vec2(q.x * 0.035, q.y * 0.006)).r; tone = 0.50 + (wide - 0.5) * 0.8 + (texture2D(uBrush, q * 0.33).r - 0.5) * 0.5 * far - 0.20 * smoothstep(0.40, 0.5, bed) - 0.07 * smoothstep(0.38, 0.5, fine_) * far - 0.26 * smoothstep(0.40, 0.28, up); }
        else { vec2 r = vec2(q.x * 2.2 + 0.5 * mod(floor(q.y * 2.6), 2.0), q.y * 2.6), f = fract(r); tone = 0.53 + (wide - 0.5) * 0.45 + far * (0.10 * (f.y - 0.5) - 0.16 * smoothstep(0.84, 1.0, f.y) - 0.07 * smoothstep(0.9, 1.0, f.x)); }
        vec3 c = vC * (0.50 + 0.98 * tone) * (1.0 - 0.18 * uWet);
        float glow = vInfo.y;
        c = paintLightW(snowCoat(c, N, vWorld), N, mix(1.0, 0.8, uCloud * 0.6), 1.12, vWorld);
        // a lit window: dark glass by day, warm light in the evening; glow above 1 shines at any hour
        float on = glow > 1.5 ? 1.0 : glow * clamp(uNight * 1.2 + uLampOn * 1.3 + uGlow * 0.7, 0.0, 1.0);
        c += vC * LAMPS * 0.13 * uNight * uLampOn * (0.6 + 0.4 * tone);                              // the town lights its walls a little
        vec3 lit = glow > 1.5 ? vC * 1.15 : vec3(1.0, 0.78, 0.42) * (0.80 + 0.35 * wide);
        c = mix(c, lit, on);
        gl_FragColor = vec4(applyFogW(c, vDist, vWorld.y), 1.0);
      }`,
  });
  m.userData.casts = true;
  return m;
}

/** The ground. Attributes: near = (metres to the nearest road, 0..1 how wet). */
export function landMaterial(env, tex, look, rows) {
  const L = look.land;
  return new T.ShaderMaterial({
    uniforms: { ...env.uniforms, uGround: { value: tex.ground }, uTone: { value: tex.noise }, uA: v3(L.a), uB: v3(L.b), uEarth: v3(L.earth), uRock: v3(L.rock), uHow: { value: new T.Vector3(L.bare, L.layers, rows ? 1 : 0) }, uEdge: { value: L.edge || 4.2 }, uRows: { value: new T.Vector2(rows ? rows[0] : 1, rows ? rows[1] : 0) } },
    vertexShader: `attribute vec3 near; varying vec3 vNear; varying vec3 vWorld, vN; varying float vDist; void main(){ ${PLACE} vNear = near; }`,
    fragmentShader: `precision highp float; ${HEAD} varying vec3 vNear; uniform sampler2D uGround, uTone; uniform vec3 uA, uB, uEarth, uRock, uHow; uniform vec2 uRows; uniform float uEdge;
      void main(){
        vec3 N = normalize(vN); vec2 P = vWorld.xz;
        vec3 wide = texture2D(uTone, P * 0.0052).rgb, mid = texture2D(uTone, P * 0.027).rgb, fine = texture2D(uTone, P * 0.19).rgb;
        float close = 1.0 - smoothstep(50.0, 170.0, vDist);
        vec3 g = mix(vec3(0.57), texture2D(uGround, P * 0.10).rgb, close), g2 = texture2D(uGround, P * 0.021).rgb;
        vec3 c = mix(uA, uB, smoothstep(0.30, 0.70, wide.r + (mid.g - 0.5) * 0.7));
        c = mix(c, uEarth, smoothstep(0.52, 0.68, mid.r * 0.55 + wide.g * 0.45 + (fine.r - 0.5) * 0.12) * uHow.x);
        // rows of vines, seen from far away
        if (uHow.z > 0.5) { float s = abs(fract(dot(P, uRows) / 3.2) - 0.5) * 2.0, f = smoothstep(0.46, 0.50, wide.b + wide.r * 0.2 - 0.1) * smoothstep(9.0, 16.0, vNear.x); c = mix(c, mix(uEarth * 1.05, uA * vec3(0.86, 0.95, 0.7), smoothstep(0.35, 0.65, s)), f * 0.85); }
        // steep ground is rock, in layers
        float steep = smoothstep(0.86, 0.70, N.y + (fine.g - 0.5) * 0.16 + (mid.b - 0.5) * 0.1);
        float band = texture2D(uTone, vec2(vWorld.y * 0.085 + mid.g * 0.10, 0.37)).b, crack = texture2D(uTone, vec2(dot(P, vec2(0.07, 0.05)), vWorld.y * 0.02)).a;
        vec3 rock = uRock * (0.72 + 0.56 * mix(mid.r, band, uHow.y)) * (0.80 + 0.35 * crack);
        c = mix(c, rock, steep);
        // trodden earth along the road and along the water
        float edge = smoothstep(uEdge, uEdge * 0.15, vNear.x + (fine.r - 0.5) * 3.6 + (mid.r - 0.5) * 2.2);
        c = mix(c, uEarth * 0.96, edge * 0.72); c = mix(c, uEarth * 0.60, vNear.y * 0.7);
        c *= (0.26 + 0.72 * (g.g / 0.62)) * (0.62 + 0.42 * g2.g / 0.62) * (0.86 + 0.30 * smoothstep(0.3, 0.7, mid.g)) * (1.0 - 0.14 * uWet);
        float near_ = 1.0 - smoothstep(10.0, 42.0, vDist); c *= 1.0 + near_ * (1.0 - steep) * 0.55 * (texture2D(uGround, P * 0.43).g / 0.62 - 1.0);
        float cover = uSnow * smoothstep(0.55, 0.80, N.y + (fine.r - 0.5) * 0.25) * (1.0 - 0.45 * edge * smoothstep(0.35, 0.7, fine.g));
        c = mix(c, SNOW * (0.90 + 0.14 * mid.r), cover);
        vec3 raw = c; c = paintLightW(c, N, mix(1.0, 0.8, uCloud * 0.6), 1.1, vWorld) + raw * LAMPS * vNear.z * uLampOn;
        gl_FragColor = vec4(applyFogW(c, vDist, vWorld.y), 1.0);
      }`,
  });
}

/** The road. Attributes: lane = (metres from the middle, metres along, half width, ground kind), kerb. */
export function roadMaterial(env, tex, brush, look, sign) {
  return new T.ShaderMaterial({
    uniforms: { ...env.uniforms, uAsphalt: { value: tex.asphalt }, uCobble: { value: tex.cobble }, uGround: { value: tex.ground }, uTone: { value: tex.noise }, uBrush: { value: brush }, uEarth: v3(look.land.earth), uSign: v3(sign), uWood: v3(look.wood) },
    vertexShader: `attribute vec4 lane; attribute vec2 kerb; varying vec4 vLane; varying vec2 vKerb; varying vec3 vWorld, vN; varying float vDist; void main(){ ${PLACE} vLane = lane; vKerb = kerb; }`,
    fragmentShader: `precision highp float; ${HEAD} varying vec4 vLane; varying vec2 vKerb; uniform vec3 uSkyTop, uSkyHorizon, uEarth, uSign, uWood; uniform sampler2D uAsphalt, uCobble, uGround, uTone, uBrush;
      float h1(float n){ return fract(sin(n * 12.9898) * 43758.547); }
      void main(){
        vec3 N = normalize(vN); float x = vLane.x, s = vLane.y, half_ = vLane.z, k = vLane.w, side = half_ - abs(x);
        vec2 q = vec2(x, s);
        vec3 wide = texture2D(uTone, vWorld.xz * 0.012).rgb, mid = texture2D(uTone, q * 0.055).rgb, fine = texture2D(uTone, q * 0.31).rgb;
        float close = 1.0 - smoothstep(25.0, 90.0, vDist), shine = 0.0, snow = 1.0; vec3 c;
        if (k < 0.5) {                                                   // asphalt: worn lanes, a painted edge, kerbs in the bends
          float worn = smoothstep(0.9, 0.0, abs(abs(x) - 1.15));
          c = vec3(0.415, 0.405, 0.405) * (0.84 + 0.28 * wide.r + 0.16 * (mid.g - 0.5)) * mix(1.0, texture2D(uAsphalt, q * 0.33).g / 0.252, close * 0.55);
          c *= 1.0 - 0.10 * worn;
          float patch_ = step(0.90, h1(floor(s / 9.0) + 3.0)) * step(abs(x - (h1(floor(s / 9.0)) - 0.5) * 5.0), 1.5); c *= 1.0 - 0.12 * patch_;
          float line = smoothstep(0.34, 0.38, side) * smoothstep(0.58, 0.54, side) * smoothstep(0.28, 0.42, fine.g + 0.10);
          c = mix(c, vec3(0.93, 0.91, 0.84), line * 0.86);
          float mid_ = smoothstep(0.085, 0.06, abs(x)) * step(0.0, 3.0 - mod(s, 9.0)) * step(3.6, half_) * smoothstep(0.26, 0.40, fine.g + 0.10); c = mix(c, vec3(0.93, 0.91, 0.84), mid_ * 0.8);
          float kerb = step(side, 0.95) * step(0.5, vKerb.x);
          c = mix(c, (fract(s / 3.0) < 0.5 ? uSign : vec3(0.95, 0.93, 0.87)) * (0.86 + 0.22 * fine.r), kerb);
          c = mix(c, uEarth * 0.9, smoothstep(0.30, 0.0, side + (fine.r - 0.5) * 0.5) * (1.0 - kerb) * 0.8);
          snow = 0.55 * smoothstep(0.2, 1.5, abs(abs(x) - 1.3)) + 0.10;
        } else if (k < 1.5) { c = texture2D(uCobble, q * 0.30).rgb * vec3(1.38, 1.30, 1.20) * (0.82 + 0.36 * wide.r); snow = 0.5; }
        else if (k < 2.5) { c = uEarth * 1.16 * (0.66 + 0.5 * texture2D(uGround, q * 0.22).g + 0.3 * (fine.r - 0.5)); c *= 1.0 - 0.15 * smoothstep(0.8, 0.0, abs(abs(x) - 1.15)); snow = 0.7; }
        else if (k < 3.5) {                                              // ice: blue, with white cracks and blown snow
          float crack = smoothstep(0.035, 0.0, abs(mid.r - 0.5)) + 0.6 * smoothstep(0.03, 0.0, abs(fine.g - 0.5));
          c = mix(vec3(0.44, 0.66, 0.80), vec3(0.66, 0.84, 0.92), wide.r * 0.6 + mid.b * 0.5); c += crack * 0.16; shine = 1.0;
          snow = smoothstep(0.58, 0.72, mid.r + wide.g * 0.3 - 0.05) * 0.9 + smoothstep(1.2, 0.0, side);
        } else if (k < 4.5) {                                            // boards across
          float b = floor(s / 0.34), f = fract(s / 0.34); c = uWood * (0.80 + 0.42 * h1(b)) * (0.66 + 0.68 * texture2D(uBrush, vec2(x * 0.16 + h1(b), s * 0.12)).b);
          c *= 1.0 - 0.55 * smoothstep(0.10, 0.0, min(f, 1.0 - f)) * close; c = mix(c, uSign * 0.9, step(side, 0.28) * 0.75); snow = 0.5;
        } else if (k < 5.5) {                                            // steel plates
          vec2 p = q / vec2(2.2, 2.6), f = abs(fract(p) - 0.5); c = vec3(0.44, 0.47, 0.50) * (0.80 + 0.28 * h1(floor(p.x) + 7.0 * floor(p.y))) * (0.86 + 0.3 * fine.r);
          c = mix(c, vec3(0.42, 0.26, 0.17), smoothstep(0.56, 0.74, mid.r + fine.g * 0.2) * 0.55); c *= 1.0 - 0.4 * smoothstep(0.475, 0.5, max(f.x, f.y)) * close; c = mix(c, uSign, step(side, 0.34) * step(0.5, fract(s / 1.6)) * 0.9); shine = 0.35; snow = 0.5;
        } else {                                                         // a flat roof: sheets with seams, a painted edge
          float seam = smoothstep(0.44, 0.5, abs(fract(x / 0.9) - 0.5)); c = vec3(0.40, 0.44, 0.47) * (0.84 + 0.30 * wide.r + 0.2 * (fine.r - 0.5)) * (1.0 - 0.35 * seam * close); c = mix(c, uSign, step(side, 0.45) * 0.9); shine = 0.25; snow = 0.6;
        }
        c *= 1.0 - 0.30 * uWet;
        c = mix(c, SNOW * (0.84 + 0.14 * fine.r), clamp(uSnow * snow * smoothstep(0.35, 0.6, fine.r * 0.5 + mid.g * 0.5 + snow * 0.35), 0.0, 1.0));
        vec3 lit = paintLightW(c, N, mix(1.0, 0.8, uCloud * 0.6), 1.1, vWorld) + c * LAMPS * vKerb.y * uLampOn * 1.7;
        // wet tar and ice give the sky back
        vec3 V = normalize(cameraPosition - vWorld); float f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0), gloss = max(shine * 0.55, uWet * (0.35 + 0.5 * smoothstep(0.5, 0.62, mid.r)));
        lit = mix(lit, mix(uSkyHorizon, uSkyTop, 0.35), clamp(f * gloss * 1.5 + 0.06 * gloss, 0.0, 0.8));
        gl_FragColor = vec4(applyFogW(lit, vDist, vWorld.y), 1.0);
      }`,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: T.DoubleSide,
  });
}

/** Ponds and the river; glowing slag at the steelworks, black water with ice in winter. */
export function waterMaterial(env, tex, look) {
  return new T.ShaderMaterial({
    uniforms: { ...env.uniforms, uTone: { value: tex.noise }, uDeep: v3(look.water.colour), uKind: { value: look.water.kind } },
    vertexShader: `varying vec3 vWorld, vN; varying float vDist; void main(){ ${PLACE} }`,
    fragmentShader: `precision highp float; ${HEAD} uniform vec3 uSkyTop, uSkyHorizon, uDeep; uniform float uKind; uniform sampler2D uTone;
      void main(){
        vec2 P = vWorld.xz; float t = uTime;
        vec3 a = texture2D(uTone, P * 0.021 + vec2(t * 0.006, t * 0.004)).rgb, b = texture2D(uTone, P * 0.063 - vec2(t * 0.011, -t * 0.007)).rgb;
        vec3 V = normalize(cameraPosition - vWorld), c;
        if (uKind > 0.5 && uKind < 1.5) {
          float crust = smoothstep(0.44, 0.58, a.r * 0.6 + b.g * 0.4), vein = smoothstep(0.09, 0.0, abs(a.g - b.r));
          c = mix(mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.78, 0.28), smoothstep(0.46, 0.30, a.r)), vec3(0.16, 0.06, 0.05), crust * 0.86); c += vein * vec3(0.9, 0.36, 0.06) * 0.7; c *= 0.94 + 0.10 * sin(t * 1.3 + P.x * 0.05);
        } else {
          vec3 N = normalize(vec3((a.g - 0.5) * 0.5 + (b.r - 0.5) * 0.35, 1.0, (a.b - 0.5) * 0.5 + (b.g - 0.5) * 0.35));
          float f = 0.05 + 0.85 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0), day = clamp(dot(uAmbSky, vec3(0.4)) + uSunColor.g * 0.5, 0.0, 1.0);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          c = mix(uDeep * (0.25 + 0.85 * day) * (0.85 + 0.3 * b.g), mix(uSkyHorizon, uSkyTop, pow(R.y, 0.6)), f);
          c += uSunColor * pow(max(dot(R, normalize(uSunDir)), 0.0), 180.0) * 0.9 * (1.0 - uCloud * 0.8);
          c = mix(c, c * 1.18 + 0.03, smoothstep(0.60, 0.66, a.r * 0.5 + b.b * 0.5));                     // painted ripples
          if (uKind > 1.5) { float floe = smoothstep(0.50, 0.53, texture2D(uTone, P * 0.019 + t * 0.0008).r + 0.12 * (texture2D(uTone, P * 0.11).g - 0.5)); c = mix(c, paintLight(SNOW * 0.94, vec3(0.0, 1.0, 0.0), 1.0, 1.1), floe); }
          c += lampLight(vWorld, vec3(0.0, 1.0, 0.0)) * 0.15;
        }
        gl_FragColor = vec4(applyFogW(c, vDist, vWorld.y), 1.0);
      }`,
  });
}

/** A flat colour that the fog reaches: ghosts, gate cloths, far hills. */
export function plainMaterial(env, extra = {}) {
  return new T.ShaderMaterial({
    uniforms: { ...env.uniforms, uColour: { value: new T.Vector3(1, 1, 1) }, uAlpha: { value: 1 }, uGlowing: { value: 0 } }, ...extra,
    vertexShader: `varying vec3 vWorld, vN; varying float vDist; void main(){ ${PLACE} }`,
    fragmentShader: `precision highp float; ${HEAD} uniform vec3 uColour; uniform float uAlpha, uGlowing;
      void main(){ vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 c = mix(paintLight(uColour, N, 1.0, 1.1), uColour, uGlowing);
        float rim = pow(1.0 - abs(dot(N, normalize(cameraPosition - vWorld))), 2.0); gl_FragColor = vec4(applyFogW(c + rim * 0.25 * uGlowing, vDist, vWorld.y), uAlpha * (0.6 + 0.4 * rim)); }`,
  });
}
