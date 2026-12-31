// The number plates of the three cars, front and back, all over the country: world coordinates are only good to 4-8 mm in a shader, and a plate that
// lies closer to the body than that is swallowed by it. Reads the drawn pixels near the corners of each plate.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const PLACES = ['Niederanven', 'Esch-sur-Alzette', 'Vianden', 'Clervaux', 'Rambrouch', 'Echternach'];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 } }), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto((process.env.HOST || 'http://127.0.0.1:8743') + '/pb/lux-roam.html?test');
    await page.waitForFunction(() => window.roam);
    for (const place of PLACES) {
      const bad = await page.evaluate(async (place) => {
        const { world, car, model, camera, renderer, scene } = roam, { departure } = await import('/pb/lux-roam/departures.js'), s = car.state, bad = [];
        roam.setManual(true);
        roam.start(departure(world, place, world.places[place]));
        for (let k = 0; k < 60; k++) { roam.land.update(s); await new Promise((done) => setTimeout(done, 12)); }
        const gl = renderer.getContext(), size = renderer.getDrawingBufferSize(new THREE.Vector2()), pixel = new Uint8Array(4);
        for (const id of ['hatch', 'coupe', 'taxi']) {
          model.setDesign(id, false);
          const { position, aMat } = model.body.geometry.attributes, corners = [];
          for (let i = 0; i < position.count; i++) if (aMat.getZ(i) === 4) corners.push(new THREE.Vector3().fromBufferAttribute(position, i));
          for (const end of [1, -1]) for (let step = 0; step < 4; step++) {
            for (let k = 0; k < step * 7; k++) roam.advance(1 / 60, false);
            roam.display(0); roam.paint(0.016);
            const c = Math.cos(s.heading) * end, q = Math.sin(s.heading) * end, far = 5 + step * 1.7;
            camera.position.set(s.x + c * far, s.y + 1.2, s.z + q * far); camera.lookAt(s.x, s.y + 0.3, s.z); camera.updateMatrixWorld();
            renderer.render(scene, camera);
            const plate = corners.filter((p) => p.x * end > 0), middle = plate.reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / plate.length);
            for (const p of plate) {
              const at = p.clone().lerp(middle, 0.5);
              at.z = middle.z + (p.z - middle.z) * 0.7;        // yellow on both sides: past the blue strip, beside the letters
              at.applyMatrix4(model.body.matrixWorld).project(camera);
              gl.readPixels(Math.round((at.x + 1) / 2 * size.x), Math.round((at.y + 1) / 2 * size.y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
              const [r, g, b] = pixel, yellow = r > 90 && g > 60 && b < 0.6 * r;
              if (!yellow) bad.push([id, end, step, r, g, b].join(' '));
            }
          }
        }
        return bad;
      }, place);
      console.log(place, bad.length ? bad : 'plates whole');
      assert.deepEqual(bad, []);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
