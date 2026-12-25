/* Findel, fly part: a flat stand-in world for preview.html?world=stub (field pattern, runway with paint and lamps). Never used by the game. */
export function createStubWorld(THREE) {
  const group = new THREE.Group(), tex = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const fields = tex(1024, 1024, (g) => { let n = 7; const r = () => (n = (n * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 260; i++) { g.fillStyle = ["#6f8f45", "#86a552", "#a9a75c", "#5d7f3f", "#c2b26a", "#4d6d3a"][Math.floor(r() * 6)]; g.save(); g.translate(r() * 1024, r() * 1024); g.rotate(r() * 0.8); g.fillRect(-90, -60, 60 + r() * 160, 50 + r() * 110); g.restore(); } });
  fields.wrapS = fields.wrapT = THREE.RepeatWrapping; fields.repeat.set(16, 16);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: fields, roughness: 1 })); ground.position.y = -0.6; ground.receiveShadow = true;
  const paint = tex(4096, 128, (g) => {
    g.fillStyle = "#4c4f55"; g.fillRect(0, 0, 4096, 128); g.fillStyle = "#fff"; const k = 4096 / 3996;
    for (let x = 120; x < 3900; x += 60) g.fillRect(x * k, 62.5, 30 * k, 3);
    for (const flip of [0, 1]) { const X = (m, l) => (flip ? 4096 - (m + l) * k : m * k); for (let i = 0; i < 6; i++) { g.fillRect(X(66, 30), 8 + i * 9, 30 * k, 4); g.fillRect(X(66, 30), 70 + i * 9, 30 * k, 4); } for (const y of [22, 88]) g.fillRect(X(460, 60), y, 60 * k, 18); }
    g.fillRect(0, 2, 4096, 2); g.fillRect(0, 124, 4096, 2);
  });
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(3996, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: paint, roughness: 0.9 })); runway.receiveShadow = true;
  const P = []; for (let x = -1998; x <= 1998; x += 60) P.push(x, 0.5, -31, x, 0.5, 31); for (const s of [-1, 1]) for (let i = 1; i < 16; i++) for (let j = -2; j <= 2; j++) P.push(s * (1998 + i * 60), 0.5, j * 3);
  const lamps = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(P, 3)), new THREE.PointsMaterial({ color: 0xfff0c0, size: 3, sizeAttenuation: false, transparent: true }));
  group.add(ground, runway, lamps);
  return { group, update(dt, env) { lamps.material.opacity = 0.25 + 0.75 * Math.max(env.night, env.fog); }, groundY: () => 0, ready: Promise.resolve(), stats: () => ({}) };
}
