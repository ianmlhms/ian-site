/* The material of the city buses: the shared painted light, and in ONE draw call everything a bus is made of (bus-parts.js KIND): paint, the inside behind the glass, lamps, the
 * destination board, tinted glass, and at night the shine of the lamps.  The solid faces come first in the geometry and the clear ones last, blended with premultiplied colours
 * (alpha 1 = solid, alpha 0 = light that is only added). */
import { PAINT_LIGHT_GLSL } from './light-glsl.js';
import { KIND, MOVE, WHEEL, JOINT } from './bus-parts.js';

const THREE = window.THREE;
const f = (x) => Number(x).toFixed(3);
const VERTEX = `
  attribute vec3 color; attribute vec4 info; attribute float part;
  attribute vec4 iRear;        // the rear section: where its joint is, and w: 1 = there is one (the 18 m bus)
  attribute vec3 iRearX;       // ... and its heading
  attribute vec4 iState;       // how far the wheels have turned, the steering, the row of the board, the doors
  attribute float iBrake;
  uniform float uNight, uRows;
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying float vDist; varying float vBrake; varying vec3 vUse;
  void main(){
    vec3 p = position, n = normal;
    float kind = info.x, move = info.y;
    vUse = vec3(kind, info.zw); vC = color; vBrake = iBrake;
    if (move > ${f(MOVE.none + 0.5)} && move < ${f(MOVE.steered + 0.5)}) {
      float c = cos(iState.x), s = sin(iState.x);
      vec2 d = p.xy - vec2(info.z, ${f(WHEEL.r)});
      p.xy = vec2(info.z, ${f(WHEEL.r)}) + vec2(d.x * c + d.y * s, d.y * c - d.x * s);
      n.xy = vec2(n.x * c + n.y * s, n.y * c - n.x * s);
      if (move > ${f(MOVE.wheel + 0.5)}) {
        float cs = cos(iState.y), sn = sin(iState.y); vec2 e = p.xz - info.zw;
        p.xz = info.zw + vec2(e.x * cs - e.y * sn, e.x * sn + e.y * cs);
        n.xz = vec2(n.x * cs - n.z * sn, n.x * sn + n.z * cs);
      }
    } else if (move > ${f(MOVE.door - 0.5)}) { p.x += info.z * iState.w; p.z += 0.075 * smoothstep(0.0, 0.12, iState.w); }
    if (kind > ${f(KIND.board - 0.5)} && kind < ${f(KIND.board + 0.5)}) vUse.z = 1.0 - (iState.z + 1.0 - info.w) / uRows;
    if (iRear.w > 0.5 && part < 0.5) p.x = max(p.x, ${f(JOINT.cut)});
    vec4 wp = instanceMatrix * vec4(p, 1.0);
    vec3 wn = mat3(instanceMatrix) * n;
    if (part > 0.5) {
      float k = part > 1.5 ? part - 2.0 : 1.0;
      vec3 X = iRearX, Z = normalize(vec3(-X.z, 0.0, X.x)), Y = cross(Z, X), q = vec3(p.x - ${f(JOINT.x)}, p.yz);
      wp.xyz = mix(wp.xyz, iRear.xyz + X * q.x + Y * q.y + Z * q.z, k);
      wn = mix(wn, X * n.x + Y * n.y + Z * n.z, k);
    }
    vN = normalize(wn); vWorld = (modelMatrix * wp).xyz;
    vec4 mv = viewMatrix * vec4(vWorld, 1.0); vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
    bool light = kind > ${f(KIND.halo - 0.5)} && kind < ${f(KIND.pool + 0.5)} || kind > ${f(KIND.redHalo - 0.5)};
    if (part > 0.5 && iRear.w < 0.5 || light && uNight < 0.05) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }
`;
const is = (k) => `(vUse.x > ${f(KIND[k] - 0.5)} && vUse.x < ${f(KIND[k] + 0.5)})`;
const FRAGMENT = `
  precision highp float;
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying float vDist; varying float vBrake; varying vec3 vUse;
  uniform sampler2D uBoards;
  ${PAINT_LIGHT_GLSL}
  // what a pane mirrors: the bright sky above, the dark street below
  vec3 mirrored(vec3 N, vec3 V){
    vec3 r = reflect(V, N);
    vec3 sky = mix(uFogColor, uAmbSky * 0.8, smoothstep(0.05, 0.7, r.y));
    return mix(uFogColor * 0.34, sky, smoothstep(-0.12, 0.10, r.y));
  }
  void main(){
    vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(vWorld - cameraPosition);
    float facing = abs(dot(N, V));
    if (${is('shade')}) {
      vec2 e = 1.0 - smoothstep(vec2(0.62, 0.5), vec2(1.0), abs(vUse.yz));
      gl_FragColor = vec4(0.0, 0.0, 0.0, e.x * e.y * mix(0.62, 0.42, uNight)); return;
    }
    if (${is('halo')} || ${is('redHalo')} || ${is('pool')}) {
      float clear = exp(-pow(vDist * uFogDensity, 2.0)) * uNight;
      vec3 c;
      if (${is('pool')}) {
        float x = vUse.y, side = abs(vUse.z) / (0.34 + 0.66 * x);
        c = vec3(1.0, 0.93, 0.76) * 0.42 * smoothstep(0.0, 0.10, x) * pow(1.0 - x, 1.6) * (1.0 - smoothstep(0.35, 1.0, side));
      } else {
        float r = length(vUse.yz), core = max(0.0, 1.0 - r), red = ${is('redHalo')} ? 1.0 : 0.0;
        float front = gl_FrontFacing ? smoothstep(0.10, 0.9, facing) : 0.0;
        c = mix(vec3(1.0, 0.95, 0.82) * (0.75 * pow(core, 3.0) + 0.25 * core * core), vec3(1.0, 0.08, 0.05) * (0.16 + 0.34 * vBrake) * pow(core, 2.4), red) * front;
      }
      gl_FragColor = vec4(c * clear, 0.0); return;
    }
    if (${is('glass')}) {
      float edge = pow(1.0 - facing, 3.0);
      vec3 c = mix(paintLightW(vC, N, 0.7, 1.0, vWorld), mirrored(N, V), 0.16 + 0.62 * edge);
      float a = gl_FrontFacing ? mix(mix(0.62, 0.95, edge), mix(0.20, 0.7, edge), uNight) : mix(0.30, 0.16, uNight);
      gl_FragColor = vec4(applyFogW(c, vDist, vWorld.y) * a, a); return;
    }
    vec3 c;
    if (${is('board')}) {
      vec3 led = texture2D(uBoards, vUse.yz).rgb;
      c = vec3(0.025, 0.026, 0.03) + led * mix(1.0, 1.12, uNight) + mirrored(N, V) * 0.05 * (1.0 - uNight);
    } else {
      bool within = ${is('inside')} || ${is('paint')} && !gl_FrontFacing;
      vec3 albedo = ${is('paint')} && !gl_FrontFacing ? vec3(0.50, 0.51, 0.52) : vC;
      c = paintLightW(albedo * (within ? 1.0 : 1.0 - 0.12 * uWet), N, mix(within ? 0.55 : 1.0, 0.8, uCloud * 0.6), within ? 0.95 : 1.15, vWorld);
      if (within) c = mix(c, albedo * vec3(1.06, 0.98, 0.82) * (0.72 + 0.34 * abs(N.y) + 0.12 * N.x), uNight);
      else if (${is('paint')}) c += mirrored(N, V) * 0.10 * pow(1.0 - facing, 2.0) * (1.0 - uNight);
      else if (${is('window')}) { c = mix(c, mirrored(N, V), 0.26 + 0.4 * pow(1.0 - facing, 3.0)); c = mix(c, mix(vec3(0.30, 0.20, 0.14), vec3(0.98, 0.84, 0.60), smoothstep(0.12, 0.95, vUse.z)) * 0.80, 0.85 * uNight); }
      else if (${is('head')}) c = mix(max(c, vec3(0.80, 0.82, 0.84)), vec3(1.0, 0.98, 0.90), uNight);
      else if (${is('tail')}) c = max(c, mix(vec3(0.62, 0.03, 0.03) * uNight, vec3(1.0, 0.16, 0.10), vBrake));
    }
    gl_FragColor = vec4(applyFogW(pow(c, vec3(0.97)), vDist, vWorld.y), 1.0);
  }
`;

export function createBusMaterial(env, boards, rows) {
  return new THREE.ShaderMaterial({
    uniforms: { ...env.uniforms, uBoards: { value: boards }, uRows: { value: rows } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
    transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
  });
}
