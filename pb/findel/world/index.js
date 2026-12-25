/* The world of Findel: ground, airfield, buildings, surroundings. First simple stage behind the final API (DESIGN 4.4). */
const COL = { grass: 0x7fa650, asphalt: 0x565a60, runway: 0x44474c, concrete: 0xa9a89f, line: 0xf0c020, white: 0xf4f4ee, wall: 0xd8d6cf };

export function createWorld(THREE, { site, quality = 'medium', stage = null }) {
  const group = new THREE.Group(), owned = [];
  group.name = 'world';
  const mat = (o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.9, ...o }); owned.push(m); return m; };
  const mesh = (geo, material, order = 0) => { owned.push(geo); const m = new THREE.Mesh(geo, material); m.renderOrder = order; group.add(m); return m; };

  const pos = [], col = [], idx = [], c = new THREE.Color();
  const put = (p, colour) => { c.setHex(colour); pos.push(p[0], 0, p[1]); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
  const area = (points, colour) => {
    const pts = points.map((p) => new THREE.Vector2(p[0], p[1]));
    if (pts[0].equals(pts[pts.length - 1])) pts.pop();
    const base = pos.length / 3; pts.forEach((p) => put([p.x, p.y], colour));
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const up = (pts[b].x - pts[a].x) * (pts[d].y - pts[a].y) - (pts[b].y - pts[a].y) * (pts[d].x - pts[a].x) < 0;
      idx.push(base + a, base + (up ? b : d), base + (up ? d : b));
    }
  };
  const strip = (points, width, colour) => {
    let last = null;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l * width / 2, nz = (b[0] - a[0]) / l * width / 2;
      const now = [put([p[0] - nx, p[1] - nz], colour), put([p[0] + nx, p[1] + nz], colour)];
      if (last) idx.push(last[0], last[1], now[0], last[1], now[1], now[0]);
      last = now;
    });
  };
  const aero = site.aero || {};
  for (const t of aero.taxiway || []) strip(t.p, parseFloat(t.width) || 20, COL.asphalt);
  for (const a of aero.apron || []) if (a.p.length > 3) area(a.p, COL.concrete);
  strip([[-1998, 0], [1998, 0]], 60, COL.runway);
  for (const t of aero.taxiway || []) strip(t.p, 0.5, COL.line);
  for (let x = -1880; x < 1880; x += 60) strip([[x, 0], [x + 30, 0]], 0.9, COL.white);
  for (const end of [-1, 1]) for (let i = 0; i < 16; i++) { const z = (i - 7.5) * 3.4; strip([[end * 1920, z], [end * 1950, z]], 1.8, COL.white); }
  const flat = new THREE.BufferGeometry();
  flat.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  flat.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  flat.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  flat.setIndex(idx);
  mesh(new THREE.PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2), mat({ color: COL.grass })).receiveShadow = true;
  const paint = mesh(flat, mat({ vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, side: THREE.DoubleSide }), 1);
  paint.receiveShadow = true;

  const wall = mat({ color: COL.wall }), boxes = [];
  for (const b of site.buildings || []) {
    const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    if (Math.abs(x0) < 3000 && Math.abs(z0) < 1500) boxes.push([(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 3.3 * (parseFloat(b['building:levels']) || 3)]);
  }
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), houses = new THREE.InstancedMesh(box, wall, boxes.length), m4 = new THREE.Matrix4();
  boxes.forEach(([x, z, w, d, h], i) => houses.setMatrixAt(i, m4.makeScale(w, h, d).setPosition(x, 0, z)));
  houses.castShadow = houses.receiveShadow = true; owned.push(box, houses); group.add(houses);

  return {
    group, ready: Promise.resolve(), setStage() {}, update() {}, groundY: () => 0,
    standMarks: { show() {}, hide() {} }, bridge() {}, quality() {},
    stats: () => ({ stage: 'simple', buildings: boxes.length }),
    dispose() { group.removeFromParent(); owned.forEach((o) => o.dispose()); },
  };
}
