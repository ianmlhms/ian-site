// Bake the Glacis from Schueberfouer Tycoon's own stands, rides and pitches.
// Run under Playwright with the worktree server. No source game files change.
const fs = require('node:fs'),
  { gzipSync, gunzipSync } = require('node:zlib'),
  { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ['--use-angle=metal', '--enable-gpu'],
  });
  try {
    const p = await b.newPage();
    await p.goto('http://127.0.0.1:8743/pb/lux-roam.html?test');
    await p.waitForFunction(() => window.roam);
    const data = await p.evaluate(async () => {
      const models = await import('/pb/fouer/models/index.js');
      const { ITEMS, SIZES } = await import('/pb/fouer/data.js');
      const { makeFrame, YAW } = await import('/pb/fouer/world/frame.js');
      await models.loadBigModels();
      const pitches = await (await fetch('/pb/fouer/pitches.json')).json();
      const frame = makeFrame({ anchorLocal: [36792.9454, 74203.9768] });
      const order = {
        M: [
          'hangover',
          'kette',
          'infinity',
          'break',
          'gold',
          'musik',
          'bayern',
          'takeoff',
          'happy',
          'jules',
          'fesch',
        ],
        L: ['maus', 'scooter', 'booster', 'tent', 'splash'],
        XL: ['looping', 'alpina'],
      };
      const modelsBySize = {};
      for (const size of Object.keys(SIZES)) {
        const choices = order[size] || ITEMS.filter((i) => i.size === size && !i.special).map((i) => i.id);
        modelsBySize[size] = choices.filter((id) => models.hasModel(id));
      }
      const points = [],
        counts = {},
        used = {};
      const a = new THREE.Vector3(),
        v = new THREE.Vector3(),
        u = new THREE.Vector3(),
        n = new THREE.Vector3(),
        w = new THREE.Vector3(),
        color = new THREE.Color();
      const locations = [];
      for (const pitch of pitches) {
        const { u: U, w: W, face, size } = pitch,
          choices = modelsBySize[size];
        const [x, z] = frame.toLocal(U, W);
        const q = roam.world.near(x, z);
        const pad = SIZES[size];
        if (q && q.dist < q.e.w + 0.47 * Math.min(pad.u, pad.w) && !q.e.tube) continue;
        const i = used[size] || 0;
        used[size] = i + 1;
        const name = choices[i % choices.length];
        const group = models.buildModel(name, {
          quality: 'low',
          far: true,
          look: i % 3,
          level: 2,
          seed: 42 + i,
        });
        group.userData.setLOD?.(0);
        group.rotation.y = YAW + { '+w': 0, '-w': Math.PI, '+u': Math.PI / 2, '-u': -Math.PI / 2 }[face];
        const y = roam.world.bed(x, z);
        locations.push([name, x, z, y, pad.u, pad.w, YAW]);
        group.position.set(x - 36793, y - 270, z - 74204);
        group.updateMatrixWorld(true);
        counts[name] ??= 0;
        group.traverseVisible((m) => {
          if (!m.isMesh) return;
          const { position: P, color: C } = m.geometry.attributes,
            idx = m.geometry.index;
          if (!P) return;
          const read = (i, to) =>
            to.fromBufferAttribute(P, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
          for (let i = 0; i + 2 < (idx || P).count; i += 3) {
            read(i, a);
            read(i + 1, v);
            read(i + 2, u);
            n.subVectors(v, a).cross(w.subVectors(u, a));
            if (n.lengthSq() < 0.00021) continue;
            if (C) color.fromBufferAttribute(C, idx ? idx.getX(i) : i);
            else color.copy(m.material.color || { r: 0.8, g: 0.72, b: 0.55 });
            color.convertLinearToSRGB();
            points.push(
              ...[a, v, u].flatMap((t) => t.toArray().map((c) => Math.round(c * 40))),
              ...color.toArray().map((c) => Math.round(Math.min(1, c) * 255)),
            );
            counts[name]++;
          }
        });
        group.userData.dispose?.();
      }
      const bytes = new Uint8Array((points.length / 12) * 21),
        d = new DataView(bytes.buffer);
      for (let i = 0, j = 0; i < points.length; i++) {
        if (i % 12 < 9) {
          d.setUint16(j, points[i] + 32768, true);
          j += 2;
        } else d.setUint8(j++, points[i]);
      }
      const zipped = new Uint8Array(
        await new Response(
          new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')),
        ).arrayBuffer(),
      );
      let base64 = '';
      for (let i = 0; i < zipped.length; i += 32000)
        base64 += String.fromCharCode(...zipped.subarray(i, i + 32000));
      return { file: btoa(base64), counts, locations };
    });
    const buf = Buffer.from(data.file, 'base64');
    console.log(data.counts, 'pitches', data.locations.length, 'bytes', buf.length);
    fs.writeFileSync(process.env.C + '/fair-models.json', JSON.stringify(data.locations));
    if (!data.counts.wheel || buf.length > 1500000 || data.locations.length < 20)
      throw Error('Missing rides or budget exceeded');
    const packed = Buffer.alloc(1 + data.locations.length * 10);
    packed[0] = data.locations.length;
    let offset = 1;
    for (const [name, x, z, y, w, h] of data.locations) {
      for (const v of [x - 36793, z - 74204, y - 270, w, h]) {
        packed.writeInt16LE(Math.round(v * 40), offset);
        offset += 2;
      }
    }
    const file = gzipSync(Buffer.concat([packed, gunzipSync(buf)]), { level: 9 });
    if (file.length > 1500000) throw Error('Fair data too large');
    fs.writeFileSync('pb/lux-roam/data/fair.bin', file);
  } finally {
    await b.close();
  }
})();
