// The sun shadow around the car: one depth map seen from the sun. Houses, trees and the ground stand
// still, so they are drawn once and kept until the car has moved a few metres. What drives is drawn on
// a copy of that map in every frame. The materials read it through sunShadow() in light-glsl.js.
// Whatever moves and casts a shadow is on layer MOVING. A material with userData.casts makes its meshes
// stand on layer STILL, the blocks of the ground get there in ground.js.
import { CASTER_VERTEX, CASTER_FRAGMENT } from './foliage.js';
const T = THREE;
export const MOVING = 2,
  STILL = 3;
const SIZE = 1536, // px
  HALF = 78, // m, half of the width of the map
  AHEAD = 34, // m from the camera to the middle of the map
  LEASH = 11, // m the middle may be off before the map is drawn again
  DEPTH = 210, // m in front of and behind the middle
  LOWEST = Math.sin((11 * Math.PI) / 180), // the shadows of a lower sun would be endless
  REST = 160; // ms between two maps while the scenery loads

function target() {
  const depth = new T.DepthTexture(SIZE, SIZE, T.UnsignedShortType);
  depth.compareFunction = T.LessEqualCompare;
  depth.minFilter = depth.magFilter = T.LinearFilter;
  return new T.WebGLRenderTarget(SIZE, SIZE, { format: T.RedFormat, depthTexture: depth, generateMipmaps: false });
}

export function sunShadow(scene, renderer, env, foliage) {
  const u = env.uniforms,
    kept = target(), // only what stands still
    whole = target(),
    eye = new T.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0, 2 * DEPTH),
    middle = new T.Vector3(),
    wish = new T.Vector3(),
    sun = new T.Vector3(),
    drawnSun = new T.Vector3(),
    shift = new T.Matrix4(),
    toMap = new T.Matrix4().makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5);
  const caster = new T.ShaderMaterial({
    uniforms: { uYear: u.uYear, uSpray: foliage.uniforms.uSpray, uTwigs: foliage.uniforms.uTwigs },
    vertexShader: CASTER_VERTEX,
    fragmentShader: CASTER_FRAGMENT,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1.6,
    polygonOffsetUnits: 2,
  });
  let drawing = false,
    known = 0,
    stamp = -1e9,
    fresh = false; // the copy holds the still map and nothing else
  for (const t of [kept, whole]) {
    renderer.setRenderTarget(t);
    renderer.clear();
  }
  renderer.setRenderTarget(null);
  u.uSunMap.value = whole.depthTexture;

  function draw(into, layer, clear) {
    const { background, overrideMaterial } = scene,
      { autoClear } = renderer;
    drawing = true;
    scene.background = null;
    scene.overrideMaterial = caster;
    scene.matrixWorldAutoUpdate = false;
    renderer.autoClear = clear;
    eye.layers.set(layer);
    renderer.setRenderTarget(into);
    renderer.render(scene, eye);
    Object.assign(scene, { background, overrideMaterial, matrixWorldAutoUpdate: true });
    renderer.autoClear = autoClear;
    drawing = false;
  }
  function copy() {
    const gl = renderer.getContext(),
      frame = (t) => renderer.properties.get(t).__webglFramebuffer;
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, frame(kept));
    renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame(whole));
    gl.blitFramebuffer(0, 0, SIZE, SIZE, 0, 0, SIZE, SIZE, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
  function place() {
    drawnSun.copy(sun);
    // Whole texels: the edge of a shadow stays put while the map travels.
    eye.position.set(0, 0, 0);
    eye.up.set(0, 1, 0);
    eye.lookAt(-sun.x, -sun.y, -sun.z);
    eye.updateMatrixWorld();
    const texel = (2 * HALF) / SIZE,
      back = shift.copy(eye.matrixWorld).invert();
    middle.copy(wish).applyMatrix4(back);
    middle.x = Math.round(middle.x / texel) * texel;
    middle.y = Math.round(middle.y / texel) * texel;
    middle.applyMatrix4(eye.matrixWorld);
    eye.position.copy(middle).addScaledVector(sun, DEPTH);
    eye.updateMatrixWorld();
  }
  function settle(mesh) {
    if (mesh.material?.userData.casts && !(mesh.layers.mask & (1 << MOVING))) mesh.layers.enable(STILL);
  }
  function update(camera, size) {
    // A low sun leaves whole streets in the shade: let some of its glow through.
    const strength = env.state.sunUp ? (1 - env.state.night) * (0.66 + 0.34 * Math.min(1, Math.max(0, (u.uSunDir.value.y - 0.1) / 0.3))) : 0;
    u.uSunAt.value.z = strength;
    if (strength < 0.02) return;
    sun.copy(u.uSunDir.value);
    sun.y = Math.max(sun.y, LOWEST);
    sun.normalize();
    camera.getWorldDirection(wish);
    wish.y = 0;
    wish.normalize().multiplyScalar(AHEAD).add(camera.position);
    u.uSunAt.value.x = wish.x - camera.position.x;
    u.uSunAt.value.y = wish.z - camera.position.z;
    let sum = u.uYear.value.z,
      moving = false;
    for (const mesh of scene.children) {
      if (!mesh.visible) continue;
      if (mesh.layers.mask & (1 << MOVING) || mesh.isGroup) moving = true;
      else sum += mesh.id * 1.37 + (mesh.material?.userData.casts ? mesh.count || 0 : 0);
    }
    const now = performance.now();
    if (sun.distanceToSquared(drawnSun) > 1e-6 || wish.distanceTo(middle) > LEASH || (sum !== known && now - stamp > REST)) {
      known = sum;
      stamp = now;
      place();
      scene.traverse(settle);
      draw(kept, STILL, true);
      fresh = false;
    }
    if (moving || !fresh) {
      copy();
      if (moving) draw(whole, MOVING, false);
      fresh = !moving;
    }
    renderer.setRenderTarget(size);
    // From metres around the camera to the map. World coordinates are too large for the shader.
    shift.makeTranslation(camera.position.x, camera.position.y, camera.position.z);
    u.uSunMatrix.value.copy(toMap).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse).multiply(shift);
  }
  // Every car and wheel has its place by now, the picture itself comes next.
  scene.onBeforeRender = (_, __, camera, into) => {
    if (!drawing) update(camera, into);
  };
}
