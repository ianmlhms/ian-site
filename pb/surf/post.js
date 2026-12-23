/* The "Héich" picture: the scene goes into an HDR render target, then one full-screen pass adds a soft depth of field around the surfer,
 * a touch of radial motion blur at speed, a gentle vignette, tone mapping and the sRGB output. Lower levels render straight to the screen. */
const THREE = window.THREE;

const VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = /* glsl */`
uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear; uniform float uFar;
uniform float uFocus; uniform float uAperture; uniform float uMotion; uniform float uUnder;
varying vec2 vUv;
float viewZ(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float coc(float d) { float z = viewZ(d); return clamp(abs(1.0 / uFocus - 1.0 / z) * uAperture, 0.0, 1.0); }
void main() {
  float c0 = coc(texture2D(tDepth, vUv).r);
  vec3 col = texture2D(tColor, vUv).rgb;
  float radius = c0 * mix(9.0, 1.6, uUnder) + uUnder * 0.6;      // (under water the haze hides the distance, and a strong blur made snowflakes of the bubbles)
  if (radius > 0.6) {
    vec3 acc = col; float wsum = 1.0;
    const float GA = 2.39996;
    float taps = radius < 3.2 ? 8.0 : 18.0;      // (a blur of 2-3 dots, the whole distance, needs no 17 looks at the picture)
    for (int i = 1; i < 18; i++) {
      float fi = float(i);
      if (fi >= taps) break;
      float r = sqrt(fi / taps) * radius;
      vec2 o = vec2(cos(fi * GA), sin(fi * GA)) * r / uRes;
      float cs = coc(texture2D(tDepth, vUv + o).r);
      float w = smoothstep(0.0, 0.25, cs * 9.0 - r * 0.6 + 0.6);
      acc += texture2D(tColor, vUv + o).rgb * w; wsum += w;
    }
    col = acc / wsum;
  }
  if (uMotion > 0.001) {
    vec2 dir = (vUv - 0.5) * uMotion;
    float edge = smoothstep(0.15, 0.6, length(vUv - 0.5));
    vec3 m = col;
    // the samples start at a different point for every pixel: fixed steps drew thin spray five times over, like a barcode
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 5; i++) m += texture2D(tColor, vUv - dir * (float(i) + j) / 5.0).rgb;
    col = mix(col, m / 6.0, edge);
  }
  float vig = smoothstep(0.95, 0.35, length((vUv - 0.5) * vec2(1.0, 0.8)));
  col *= mix(0.82, 1.0, vig);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createPost(renderer) {
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const depthTexture = new THREE.DepthTexture(size.x, size.y);
  depthTexture.type = THREE.UnsignedIntType;
  // HDR when the GPU can render to half floats (WebGL2 + EXT_color_buffer_float / _half_float), else 8 bit (the glints clip a little)
  const ext = renderer.extensions;
  const hdr = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthTexture, samples: renderer.getPixelRatio() < 1.6 ? 4 : 0 });      // (smooth edges where one screen pixel is one picture pixel)
  const uniforms = {
    tColor: { value: rt.texture }, tDepth: { value: depthTexture }, uRes: { value: size.clone() }, uNear: { value: 0.1 }, uFar: { value: 2500 },
    uFocus: { value: 6 }, uAperture: { value: 1.7 }, uMotion: { value: 0 }, uUnder: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    uniforms,
    resize() {
      renderer.getDrawingBufferSize(size);
      rt.setSize(size.x, size.y);
      uniforms.uRes.value.copy(size);
    },
    render(mainScene, camera, { focus = 6, motion = 0, under = 0 } = {}) {
      uniforms.uNear.value = camera.near; uniforms.uFar.value = camera.far;
      uniforms.uFocus.value = Math.max(1.5, focus); uniforms.uMotion.value = motion; uniforms.uUnder.value = under;
      renderer.setRenderTarget(rt);
      renderer.render(mainScene, camera);
      renderer.setRenderTarget(null);
      renderer.render(scene, cam);
    },
    dispose() { rt.dispose(); depthTexture.dispose(); mat.dispose(); },
  };
}
