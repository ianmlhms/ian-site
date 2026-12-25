/* The picture in the wet apron: planes, vehicles, buildings and lamps seen from below the ground, painted once a frame at half size while it is wet.
 * The ground shader (env/atmosphere.js) mixes it in. Only things on layer MIRRORED are drawn, so the ground itself does not hide them. */
export const MIRRORED = 2;

export function createMirror(THREE, { renderer, scene, air }) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const camera = new THREE.PerspectiveCamera(), size = new THREE.Vector2(), clear = new THREE.Color(), flipX = new THREE.Matrix4().makeScale(-1, 1, 1), flipY = new THREE.Matrix4().makeScale(1, -1, 1);
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false; camera.layers.set(MIRRORED);
  let on = true;
  return {
    set enabled(v) { on = v; },
    /** everything below `object` that stands up from the ground (it throws a shadow) shows in the puddles; the trees stand far from the paving */
    add(object, all = false, on = true) { object.traverse((o) => { if (o.name !== 'trees' && (all || o.castShadow || o.isLight)) o.layers[on ? 'enable' : 'disable'](MIRRORED); }); },
    render(view, wet) {
      renderer.getDrawingBufferSize(size);
      air.atmView.value.x = 1 / size.x; air.atmView.value.y = 1 / size.y; air.atmView.value.z = on && wet > 0.4 ? 1 : 0;      // a damp ground (fog) shines too little to pay for a second picture
      if (!air.atmView.value.z) return;
      const w = Math.ceil(size.x / 2), h = Math.ceil(size.y / 2); if (target.width !== w || target.height !== h) target.setSize(w, h);
      view.updateMatrixWorld();
      camera.matrixWorld.copy(flipY).multiply(view.matrixWorld).multiply(flipX); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      camera.projectionMatrix.copy(view.projectionMatrix); camera.projectionMatrixInverse.copy(view.projectionMatrixInverse); camera.near = view.near; camera.far = view.far;
      const before = renderer.shadowMap.autoUpdate, alpha = renderer.getClearAlpha(); renderer.getClearColor(clear);
      renderer.shadowMap.autoUpdate = false; air.atmPicture.value = null; renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
      renderer.setClearColor(clear, alpha); renderer.shadowMap.autoUpdate = before; air.atmPicture.value = target.texture;
    },
    dispose() { target.dispose(); air.atmPicture.value = null; },
  };
}
