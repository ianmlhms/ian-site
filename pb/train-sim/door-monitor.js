/* Capture two small platform views in the main WebGL renderer's scissor,
 * then copy them into the monitor before the regular frame is drawn. */
(function () {
  'use strict';
  const TS = window.TS = window.TS || {};
  const PERIOD_MS = 250, viewCount = 2;

  function create(canvas) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return null;
    const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 42);
    const viewport = new THREE.Vector4(), scissor = new THREE.Vector4();
    const up = new THREE.Vector3(0, 1, 0);
    const anchor = new THREE.Vector3(), outward = new THREE.Vector3(), along = new THREE.Vector3();
    const look = new THREE.Vector3(), projection = new THREE.Vector3();
    let last = -Infinity;

    function draw(now, renderer, scene, { doors, forward, allowed, hidden, person, aspect: whole }) {
      if (!doors.length || now - last < PERIOD_MS) return null;
      last = now;
      const aspect = whole / viewCount;
      const width = Math.min(280, Math.floor(renderer.domElement.clientWidth / viewCount));
      const height = Math.round(width / aspect);
      if (width < 2 || height < 2 || renderer.domElement.clientHeight < height) return null;
      if (canvas.width !== width * viewCount) canvas.width = width * viewCount;
      if (canvas.height !== height) canvas.height = height;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();

      const keep = new Set(allowed.filter(Boolean));
      const parents = new Set();
      for (const root of keep) for (let p = root.parent; p; p = p.parent) parents.add(p);
      const muted = [];
      function hide(group) {
        if (group && group.visible) { muted.push(group); group.visible = false; }
      }
      function limitScene(root) {
        for (const child of root.children) {
          if (keep.has(child) || child.isLight) continue;
          if (parents.has(child)) limitScene(child);
          else hide(child);
        }
      }

      along.copy(forward).setY(0).normalize();
      const ordered = doors.slice().sort((a, b) => along.dot(b.pos) - along.dot(a.pos));
      let personTile = -1;
      if (person) {
        let closest = Infinity;
        for (let i = 0; i < viewCount; i++) {
          const index = Math.round(i * (ordered.length - 1) / (viewCount - 1));
          const distance = ordered[index].pos.distanceToSquared(person);
          if (distance < closest) { closest = distance; personTile = i; }
        }
      }
      renderer.getViewport(viewport);
      renderer.getScissor(scissor);
      const scissorEnabled = renderer.getScissorTest();
      const shadowAuto = renderer.shadowMap.autoUpdate, shadowUpdate = renderer.shadowMap.needsUpdate;
      let personVisible = false, drawCalls = 0;
      try {
        limitScene(scene);
        for (const group of hidden) hide(group);
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = false;
        renderer.setScissorTest(true);
        for (let i = 0; i < viewCount; i++) {
          const at = i * (ordered.length - 1) / (viewCount - 1), index = Math.floor(at);
          const door = ordered[index], next = ordered[Math.min(index + 1, ordered.length - 1)];
          anchor.copy(door.pos).lerp(next.pos, at - index);
          if (ordered.length === 1) anchor.addScaledVector(along, (0.5 - i / (viewCount - 1)) * 10);
          outward.copy(door.dir).lerp(next.dir, at - index).normalize();
          const direction = i < viewCount / 2 ? 1 : -1;
          look.copy(anchor).addScaledVector(outward, 1.2).addScaledVector(up, 0.75);
          if (i === personTile) {
            projection.copy(person).addScaledVector(up, 0.85);
            look.copy(projection);   // only two views: this one goes to the person, wherever along the train they are
          }
          camera.position.copy(look).addScaledVector(outward, 5.3).addScaledVector(up, 2.45).addScaledVector(along, direction * 3);
          camera.lookAt(look);
          camera.updateMatrixWorld(true);
          if (i === personTile) {
            projection.copy(person).addScaledVector(up, 0.85).project(camera);
            if (Math.abs(projection.x) < 0.97 && Math.abs(projection.y) < 0.97 && Math.abs(projection.z) < 1) personVisible = true;
          }
          renderer.setViewport(i * width, 0, width, height);
          renderer.setScissor(i * width, 0, width, height);
          renderer.render(scene, camera);
          drawCalls += renderer.info.render.calls;
        }
        const scale = renderer.getPixelRatio();
        const sw = Math.round(width * viewCount * scale), sh = Math.round(height * scale);
        context.drawImage(renderer.domElement, 0, renderer.domElement.height - sh, sw, sh, 0, 0, canvas.width, canvas.height);
      } finally {
        muted.forEach(group => { group.visible = true; });
        renderer.setViewport(viewport);
        renderer.setScissor(scissor);
        renderer.setScissorTest(scissorEnabled);
        renderer.shadowMap.autoUpdate = shadowAuto;
        renderer.shadowMap.needsUpdate = shadowUpdate;
      }
      return { viewCount, personVisible, personTile: personVisible ? personTile : -1, drawCalls };
    }

    return { draw, reset() { last = -Infinity; } };
  }
  TS.doorMonitor = Object.freeze({ create });
})();
