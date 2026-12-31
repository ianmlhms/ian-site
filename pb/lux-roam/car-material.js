/* The paint of every car: clear coat over the painted light of the world. What it mirrors (sky, clouds, the dark line of trees and houses at the
 * horizon, the road) is worked out in the shader from the uniforms of the day, so it follows the hour, the weather and the season without a cube map.
 *
 * One skin texture per design (car-body.js): where it is clear the body colour shows, everything else (glass, lamps, shut lines, trim) is painted on it.
 *   aMat = (gloss of what is not body paint, glass, lamp, body paint of a plain face)
 *   lamp: 1 the rear of the car (red glows as tail and brake light, white as reversing lamp), 2 the front, 3 a lit sign, 4 a plate
 *   uv.x < 0: a plain face in its vertex colour, no texture */
import { PAINT_LIGHT_GLSL } from './light-glsl.js';

const THREE = window.THREE;
// The shadows in the sun come from light-glsl.js where it has them.
const SHADOW = PAINT_LIGHT_GLSL.includes('float sunShadow(') ? 'sunShadow(vWorld, N)' : '1.0';
const VERTEX = `
  attribute vec3 color; attribute vec4 aMat;
  #ifdef USE_INSTANCING
    attribute vec3 iBody; attribute vec3 iLights;
  #else
    uniform vec3 uBody, uLights;
  #endif
  varying vec3 vN, vC, vWorld, vRel, vBody, vLights; varying vec4 vMat; varying vec2 vUv; varying float vDist, vHigh;
  void main(){
    mat4 M = modelMatrix;
    #ifdef USE_INSTANCING
      M = modelMatrix * instanceMatrix; vBody = iBody; vLights = iLights;
    #else
      vBody = uBody; vLights = uLights;
    #endif
    vec4 wp = M * vec4(position, 1.0);
    vN = mat3(M) * normal; vC = color; vMat = aMat; vUv = uv; vWorld = wp.xyz; vHigh = position.y;
    // The country is 80 km wide: world coordinates in the shader are only good to 4-8 mm, enough to push a number plate into the body. So the picture is
    // worked out from the position against the camera.
    #ifdef USE_INSTANCING
      vRel = mat3(M) * position + (M[3].xyz - cameraPosition);
      vec4 mv = vec4(mat3(viewMatrix) * vRel, 1.0);
    #else
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vRel = mv.xyz * mat3(viewMatrix);
    #endif
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAGMENT = `
  precision highp float;
  varying vec3 vN, vC, vWorld, vRel, vBody, vLights; varying vec4 vMat; varying vec2 vUv; varying float vDist, vHigh;
  uniform vec3 uSkyTop, uSkyHorizon; uniform float uOvercast, uWhite, uOpen; uniform sampler2D uSkin, uSkyPaint; uniform vec2 uWind;
  ${PAINT_LIGHT_GLSL}
  #ifdef PLAYER
    uniform vec4 uPools[12];
  #endif
  // the world as the body mirrors it
  vec3 mirrored(vec3 R, vec3 P){
    vec3 day = uAmbSky * 0.8 + uSunColor * 0.45;
    vec3 sky = mix(uSkyHorizon, uSkyTop, pow(max(R.y, 0.0), 0.62));
    #ifdef PLAYER
      if (R.y > 0.0) {
        float cloud = texture2D(uSkyPaint, R.xz / (R.y + 0.22) * 0.42 + uWind * uTime * 0.006).r;
        sky = mix(sky, uSkyHorizon * 1.12, smoothstep(0.64 - uCloud * 0.34, 0.9 - uCloud * 0.34, cloud) * 0.36 * smoothstep(0.05, 0.4, R.y) * (1.0 - uNight));
      }
    #endif
    vec3 road = vec3(0.17, 0.18, 0.2) * day;
    vec3 far = vec3(0.16, 0.2, 0.17) * day;
    // houses and trees pass by along the horizon
    float az = R.x * 5.0 + R.z * 3.0;
    float skyline = 0.10 + 0.05 * sin(az + P.x * 0.11) + 0.04 * sin(az * 2.3 + P.z * 0.17);
    vec3 c = mix(road, far, smoothstep(-0.16, -0.02, R.y));
    c = mix(c, sky, smoothstep(skyline - 0.03, skyline + 0.05, R.y));
    return mix(road * 0.5, c, uOpen);
  }
  void main(){
    vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
    vec4 skin = vUv.x < 0.0 ? vec4(vC, 1.0) : texture2D(uSkin, vUv);
    float paint = vUv.x < 0.0 ? vMat.w : 1.0 - skin.a;
    vec3 trim = skin.rgb;                                  // already times its cover (premultiplied)
    float glass = vMat.y * (1.0 - paint);
    // the lower half of the body gets less light: a painted ramp
    vec3 body = vBody * mix(0.68, 1.06, smoothstep(0.12, 0.85, vHigh));
    vec3 albedo = vUv.x < 0.0 ? mix(vC, vC * body, paint) : body * paint + trim;
    vec3 V = normalize(-vRel);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    float cover = uSnow * uWhite > 0.01 ? snowCover(N, vWorld) * uWhite : 0.0;
    // the light of paintLightW without its steps, which would show as stripes on a curved body
    float shadow = ${SHADOW};
    float diff = smoothstep(-0.12, 0.85, dot(N, normalize(uSunDir))) * shadow * uOpen * mix(1.0, 0.8, uCloud * 0.6);
    vec3 coat = mix(albedo, SNOW, cover);
    vec3 lit = tonemapPaint(coat * (mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5) * 0.9 + uSunColor * diff * 0.7)) + coat * lampLight(vWorld, N);

    float gloss = mix(vMat.x, 1.0, paint) * (1.0 - cover);
    float f = 1.0 - facing;
    float fresnel = mix(0.085 + 0.62 * f * f * f, 0.24 + 0.66 * f * f * f, glass) * gloss * (1.0 + 0.35 * uWet);
    vec3 R = reflect(-V, N);
    vec3 world = mirrored(R, vWorld);
    vec3 c = lit * (1.0 - fresnel) + world * fresnel;
    float sun = max(dot(R, normalize(uSunDir)), 0.0);
    c += uSunColor * shadow * uOpen * gloss * (1.0 - uOvercast * 0.9) * (1.0 - 0.8 * uNight) * (pow(sun, 420.0) * 1.3 + pow(sun, 28.0) * 0.12);
    #ifdef PLAYER
      // the street lamps slide over the car at night
      if (uNight > 0.05) for (int i = 0; i < 12; i++) {
        float g = max(dot(R, normalize(uPools[i].xyz - vRel)), 0.0);
        c += vec3(1.0, 0.76, 0.46) * uPools[i].w * uNight * gloss * uOpen * (pow(g, 260.0) * 0.9 + pow(g, 22.0) * 0.07);
      }
    #endif

    if (vMat.z > 0.5) {
      float red = smoothstep(0.12, 0.42, trim.r - max(trim.g, trim.b)), pale = smoothstep(0.5, 0.72, min(trim.r, min(trim.g, trim.b)));
      if (vMat.z < 1.5) {
        c += trim * vec3(1.15, 0.75, 0.75) * red * vLights.x;
        c = mix(c, vec3(1.0, 0.98, 0.92), pale * vLights.y);
      } else if (vMat.z < 2.5) c = mix(c, vec3(1.0, 0.97, 0.86), clamp(pale * vLights.z, 0.0, 1.0));
      else if (vMat.z < 3.5) c = max(c, trim * uNight * 1.15);
      else c = max(c, trim * (0.8 - 0.4 * uNight));      // a plate throws the light back
    }
    gl_FragColor = vec4(applyFogW(c, vDist, vWorld.y), 1.0);
  }
`;

/** `uniforms` are those of the day. `snow`: how much of the snow stays on the car. */
export function createCarMaterial(uniforms, { skin, snow = 0, player = false }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms, uSkin: { value: skin }, uWhite: { value: snow }, uOpen: { value: 1 },
      uBody: { value: new THREE.Vector3(1, 1, 1) }, uLights: { value: new THREE.Vector3() },
    },
    defines: player ? { PLAYER: 1 } : {}, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
  });
}

/** The soft shadow on the ground under a car, darkest between the wheels. */
export function contactShadow() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d'), image = g.createImageData(c.width, c.height);
  for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
    const x = Math.abs((i + 0.5) / 64 - 1), y = Math.abs((j + 0.5) / 32 - 1);
    const d = (x ** 5 + y ** 3.6) ** (1 / 4.4), soft = Math.min(1, Math.max(0, (1 - d) / 0.34));
    image.data[4 * (j * c.width + i) + 3] = 255 * soft * soft * (3 - 2 * soft);
  }
  g.putImageData(image, 0, 0);
  return new THREE.CanvasTexture(c);
}
