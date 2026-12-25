/* The picture in the wet apron: planes, vehicles, buildings and lamps seen from below the ground, painted at scaled
 * size while it is wet. The ground shader (env/atmosphere.js) mixes it in. Only things on layer MIRRORED are drawn,
 * so the ground itself does not hide them. Render target is allocated lazily and freed whenever puddles are off. */
export const MIRRORED = 2;

export function createMirror(THREE, { renderer, scene, air }) {
  const camera = new THREE.PerspectiveCamera(), size = new THREE.Vector2(), clear = new THREE.Color();
  const flipX = new THREE.Matrix4().makeScale(-1, 1, 1), flipY = new THREE.Matrix4().makeScale(1, -1, 1);
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false; camera.layers.set(MIRRORED);
  let target = null, on = true, scale = 0.5, every = 1, tick = 0, dirty = true;

  function dropTarget() {
    if (!target) return;
    target.dispose();
    target = null;
    air.atmPicture.value = null;
    dirty = true;
  }

  return {
    get enabled() { return on && scale > 0; },
    set enabled(v) {
      on = Boolean(v);
      if (!on) dropTarget();
      else dirty = true;
    },
    setProfile(p) {
      if (!p) return;
      const nextScale = Number.isFinite(p.mirrorScale) ? p.mirrorScale : scale;
      const nextEvery = Number.isFinite(p.mirrorEvery) ? p.mirrorEvery : every;
      scale = nextScale;
      every = Math.max(0, Math.floor(nextEvery));
      if (scale <= 0 || every <= 0) dropTarget();
      else dirty = true;
    },
    /** everything below `object` that stands up from the ground (it throws a shadow) shows in the puddles; the trees stand far from the paving */
    add(object, all = false, show = true) {
      object.traverse((o) => { if (o.name !== 'trees' && (all || o.castShadow || o.isLight)) o.layers[show ? 'enable' : 'disable'](MIRRORED); });
    },
    render(view, wet) {
      renderer.getDrawingBufferSize(size);
      const active = on && scale > 0 && every > 0 && wet > 0.4;
      air.atmView.value.x = 1 / Math.max(1, size.x); air.atmView.value.y = 1 / Math.max(1, size.y);
      air.atmView.value.z = active ? 1 : 0;      // a damp ground (fog) shines too little to pay for a second picture
      if (!active) return;
      const w = Math.max(4, Math.ceil(size.x * scale)), h = Math.max(4, Math.ceil(size.y * scale));
      if (!target) {
        target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
        dirty = true;
      } else if (target.width !== w || target.height !== h) {
        target.setSize(w, h);
        dirty = true;
      }
      if (!dirty && every > 1 && (tick++ % every) !== 0) {
        air.atmPicture.value = target.texture;
        return;
      }
      dirty = false;
      view.updateMatrixWorld();
      camera.matrixWorld.copy(flipY).multiply(view.matrixWorld).multiply(flipX); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      camera.projectionMatrix.copy(view.projectionMatrix); camera.projectionMatrixInverse.copy(view.projectionMatrixInverse); camera.near = view.near; camera.far = view.far;
      const before = renderer.shadowMap.autoUpdate, alpha = renderer.getClearAlpha(); renderer.getClearColor(clear);
      renderer.shadowMap.autoUpdate = false; air.atmPicture.value = null; renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
      renderer.setClearColor(clear, alpha); renderer.shadowMap.autoUpdate = before; air.atmPicture.value = target.texture;
    },
    dispose() { dropTarget(); },
  };
}
