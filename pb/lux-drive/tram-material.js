/* The two materials of the trams: the solid parts and the glass (with the shine of the lamps).  The painted light of the game (light-glsl.js), plus what a glossy black tram needs: the sky
 * and a dark skyline mirrored in its sides, a saloon that is lit from inside at night, the light strips of the face (white in front, red behind) and the lit board.
 * A vehicle is one instance: `tram` picks its matrices, one per module and bogie (tram-body.js explains the attribute `part`). */
import { PAINT_LIGHT_GLSL } from './light-glsl.js';
import { KIND, MATRICES } from './tram-body.js';

const THREE = window.THREE;
const k = (name) => `${KIND[name]}.0`;
const PANTOGRAPH = 2, FOLD = '3.72';      // its module, and the height (m) from which it folds
const VERTEX = (vehicles) => `
  attribute vec3 color; attribute vec4 part; attribute float tram; attribute float board; attribute vec2 moved;      // moved: how far the doors are open, how far the pantograph is down
  uniform float uCab;      // the vehicle whose own cab is not drawn, -1: none (the player sits in a better one)
  uniform mat4 uPlace[${vehicles * MATRICES}];
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying float vDist; varying float vKind; varying float vRear;
  void main(){
    int at = int(tram + 0.5) * ${MATRICES} + int(part.x + 0.5);
    mat4 M = uPlace[at];
    vec3 p = position;
    if (part.y < 0.0) { p.x += part.z * moved.x; p.z += sign(p.z) * 0.07 * smoothstep(0.0, 0.12, moved.x); }
    if (abs(part.x - ${PANTOGRAPH}.0) < 0.5 && p.y > ${FOLD}) p.y = mix(p.y, ${FOLD} + (p.y - ${FOLD}) * 0.12, moved.y);
    vec4 wp = M * vec4(p, 1.0);
    if (part.y > 0.0) wp = mix(wp, uPlace[at + 1] * vec4(position.x + part.z, position.yz, 1.0), part.y);
    vN = normalize(mat3(M) * normal); vC = color; vWorld = wp.xyz; vRear = step(2.5, part.x); vKind = part.w;
    bool noCab = abs(tram - uCab) < 0.5 && part.x < 0.5 && position.x > 1.9;
    vec4 mv = viewMatrix * wp; vDist = length(mv.xyz);
    if (abs(part.w - ${k('shine')}) < 0.5) mv.xyz *= 1.0 - min(0.35, vDist * 0.02) / max(vDist, 0.1);          // the light on the road lies over the road
    gl_Position = projectionMatrix * mv;
    if (noCab || (abs(part.w - ${k('board')}) < 0.5 && board > 0.5) || (abs(part.w - ${k('boardBack')}) < 0.5 && board < 0.5)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // the other direction's text
  }
`;
const HEAD = (light) => `
  precision highp float;
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying float vDist; varying float vKind; varying float vRear;
  ${light}
  bool is(float kind){ return abs(vKind - kind) < 0.5; }
  // what a glossy side mirrors: the sky over a dark, uneven skyline, the street below, the sun
  vec3 mirrored(vec3 R){
    float turn = atan(R.z, R.x) * 5.0, i = floor(turn);
    float h0 = fract(sin(i * 12.9898) * 43758.5453), h1 = fract(sin((i + 1.0) * 12.9898) * 43758.5453);
    float roofs = 0.05 + 0.16 * mix(h0, h1, smoothstep(0.42, 0.58, fract(turn)));
    vec3 sky = mix(uFogColor, uAmbSky, smoothstep(0.0, 0.8, R.y));
    vec3 below = mix(uFogColor * 0.42, uFogColor * 0.26, smoothstep(0.0, -0.5, R.y));
    vec3 env = mix(below, sky, smoothstep(roofs - 0.05, roofs + 0.05, R.y));
    return env + uSunColor * 0.5 * pow(max(dot(R, normalize(uSunDir)), 0.0), 180.0);
  }
`;
const SOLID = (light) => `${HEAD(light)}
  void main(){
    vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorld), R = reflect(-V, N);
    float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    vec3 c;
    if (is(${k('led')})) c = mix(vec3(0.97, 0.98, 1.0), vec3(1.0, 0.13, 0.12), vRear);
    else if (is(${k('board')}) || is(${k('boardBack')})) c = vec3(1.0, 0.62, 0.13);
    else if (is(${k('lamp')})) c = mix(vec3(0.92, 0.93, 0.92), vec3(1.0, 0.98, 0.92), uNight);
    else if (is(${k('inside')})) {
      // by day the saloon is dimmer than the street, its own lamps help; at night they light it
      vec3 day = paintLightW(vC * 0.9, N, 0.45, 1.3, vWorld);
      c = mix(day, vC * vec3(1.02, 0.97, 0.86) * (0.80 + 0.20 * abs(N.y) - 0.10 * abs(N.x)), mix(0.42, 1.0, uNight));
    } else {
      float gloss = is(${k('gloss')}) || is(${k('pane')}) ? 1.0 : is(${k('paint')}) ? 0.22 : 0.0;
      c = paintLightW(vC * (1.0 - 0.2 * uWet), N, mix(1.0, 0.8, uCloud * 0.6), 1.15, vWorld);
      c += gloss * mirrored(R) * (0.17 + 0.68 * fresnel) + gloss * streetLight(vWorld, R) * 0.10;
      // far away the lit saloon is a warm pane in the side
      if (is(${k('pane')})) c = mix(c, mix(vec3(0.93, 0.86, 0.68), vC * 1.25, 0.35), uNight * 0.85);
    }
    gl_FragColor = vec4(applyFogW(pow(max(c, 0.0), vec3(0.97)), vDist, vWorld.y), 1.0);
  }
`;
const GLASS = (light) => `${HEAD(light)}
  void main(){
    if (is(${k('shine')})) {
      // vC = (across, along, which): 1 the light on the road, 2 the glow round a strip
      float r = length(vC.xy);
      float road = smoothstep(1.0, 0.1, abs(vC.x)) * smoothstep(-1.0, -0.75, vC.y) * pow(max(0.5 - 0.5 * vC.y, 0.0), 1.6);
      float a = vC.z > 1.5 ? pow(max(1.0 - r, 0.0), 2.0) * 0.75 : road * mix(0.62, 0.20 * step(vC.y, -0.1), vRear);
      vec3 tint = mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.10, 0.07), vRear);
      float fogged = exp(-pow(vDist * uFogDensity, 2.0));
      gl_FragColor = vec4(tint * a * fogged * max(uNight, 0.55 * uLampOn), 0.0);
      return;
    }
    vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorld), R = reflect(-V, N);
    float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    bool film = is(${k('film')});
    float a = film ? 0.48 : mix(0.32, 0.12, uNight);
    vec3 body = film ? mix(paintLightW(vC, N, 0.6, 1.15, vWorld), vC * vec3(1.05, 1.0, 0.95), uNight * 0.8) : paintLightW(vC, N, 0.4, 1.15, vWorld);
    vec3 shineOn = gl_FrontFacing ? mirrored(R) * (0.13 + 0.62 * fresnel) + streetLight(vWorld, R) * 0.05 : vec3(0.0);
    a = clamp(a + 0.35 * fresnel, 0.0, 1.0);
    gl_FragColor = vec4(applyFogW(body + shineOn / a, vDist, vWorld.y) * a, a);
  }
`;

/** `light`: the paint light of the game that draws it (light-glsl.js, with streetLight).
 *  { solid, glass, places }: `places` is the array of matrices (vehicles x MATRICES) the view fills every frame. */
export function createTramMaterials(env, vehicles, light = PAINT_LIGHT_GLSL) {
  const places = Array.from({ length: vehicles * MATRICES }, () => new THREE.Matrix4());
  const uniforms = { ...env.uniforms, uPlace: { value: places }, uCab: { value: -1 } };
  const solid = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX(vehicles), fragmentShader: SOLID(light), side: THREE.DoubleSide });
  const glass = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX(vehicles), fragmentShader: GLASS(light), side: THREE.DoubleSide, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,                     // premultiplied: tinted glass and added light in one draw
  });
  return { solid, glass, places, cab: uniforms.uCab };
}
