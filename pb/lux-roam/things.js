// The small things of a village street, where the map has them: bus shelters, bins,
// post boxes, wayside crosses and fountains, and the plate of a town hall.
import { PartBuilder } from './part-builder.js';
import { createPartMaterial } from './part-material.js';
import { mulberry } from './motor-pool.js';
const T = THREE;
const SEEN = 160; // m
const STEEL = [0.3, 0.33, 0.35],
  GLASS = [0.62, 0.74, 0.78],
  WOOD = [0.55, 0.4, 0.26],
  STONE = [0.72, 0.66, 0.54],
  POST = [0.96, 0.78, 0.1],
  WATER = [0.42, 0.62, 0.7],
  BLUE = [0.1, 0.27, 0.56],
  WHITE = [0.93, 0.93, 0.9];
// Local +z looks at the street.
const MODELS = {
  shelter(b) {
    b.box(-1.9, 1.9, -0.6, 0.02, -0.75, 0.75, [0.66, 0.65, 0.62]);
    for (const x of [-1.6, 1.6]) for (const z of [-0.62, 0.5]) b.box(x - 0.04, x + 0.04, 0, 2.35, z - 0.04, z + 0.04, STEEL);
    b.box(-1.85, 1.85, 2.35, 2.47, -0.8, 0.85, STEEL);
    b.box(-1.56, 1.56, 0.25, 2.1, -0.64, -0.61, GLASS);
    b.box(-0.02, 0.02, 0.2, 2.35, -0.67, -0.6, STEEL);
    b.box(-1.62, -1.59, 0.25, 2.1, -0.58, 0.46, GLASS);
    b.box(-1.0, 1.0, 0.44, 0.5, -0.5, -0.12, WOOD);
    for (const x of [-0.8, 0.8]) b.box(x - 0.03, x + 0.03, 0, 0.44, -0.4, -0.22, STEEL);
    b.box(2.3, 2.36, -0.5, 2.9, 0.4, 0.46, STEEL); // the pole of the stop
    b.box(2.02, 2.64, 2.3, 2.85, 0.41, 0.45, BLUE);
    b.box(2.12, 2.54, 2.45, 2.7, 0.4, 0.46, WHITE);
    b.box(2.12, 2.54, 1.1, 1.75, 0.4, 0.46, WHITE);
  },
  bin(b) {
    b.box(-0.04, 0.04, -0.4, 1.0, -0.2, -0.12, STEEL);
    b.box(-0.2, 0.2, 0.4, 0.95, -0.12, 0.2, [0.22, 0.36, 0.3]);
    b.box(-0.22, 0.22, 0.95, 1.0, -0.15, 0.22, STEEL);
  },
  post(b) {
    b.box(-0.05, 0.05, -0.4, 0.8, -0.05, 0.05, STEEL);
    b.box(-0.24, 0.24, 0.8, 1.45, -0.17, 0.17, POST);
    b.box(-0.16, 0.16, 1.26, 1.31, 0.16, 0.18, STEEL);
  },
  cross(b) {
    b.box(-0.55, 0.55, -0.5, 0.25, -0.45, 0.45, STONE);
    b.box(-0.32, 0.32, 0.25, 1.15, -0.26, 0.26, STONE);
    b.box(-0.4, 0.4, 1.15, 1.25, -0.33, 0.33, STONE);
    b.box(-0.11, 0.11, 1.25, 2.75, -0.1, 0.1, STONE);
    b.box(-0.45, 0.45, 2.05, 2.27, -0.1, 0.1, STONE);
  },
  fountain(b) {
    b.box(-1.25, 1.25, -0.5, 0.55, -0.8, 0.8, STONE, 0, WATER);
    for (const [x0, x1, z0, z1] of [[-1.35, 1.35, -0.92, -0.76], [-1.35, 1.35, 0.76, 0.92], [-1.35, -1.19, -0.76, 0.76], [1.19, 1.35, -0.76, 0.76]])
      b.box(x0, x1, -0.5, 0.66, z0, z1, STONE);
    b.box(-0.22, 0.22, -0.5, 1.7, -1.3, -0.9, STONE);
    b.box(-0.3, 0.3, 1.7, 1.85, -1.38, -0.82, STONE);
    b.box(-0.03, 0.03, 1.2, 1.27, -0.92, -0.5, STEEL);
  },
};
const MOST = { shelter: 16, bin: 40, post: 10, cross: 12, fountain: 6 };
// Room round the thing, for hedges and cars.
export const SIZE = { shelter: 3, bin: 0.7, post: 0.7, cross: 1, fountain: 1.9 };

function plateTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const g = canvas.getContext('2d');
  g.fillStyle = '#f3efe2';
  g.fillRect(0, 0, 256, 48);
  g.strokeStyle = '#3a3a38';
  g.lineWidth = 3;
  g.strokeRect(3, 3, 250, 42);
  g.fillStyle = '#26282a';
  g.font = 'bold 30px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('GEMENG', 128, 26, 230);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function streetLife(scene, day, blocks, pool) {
  const material = createPartMaterial(day.env),
    M = new T.Matrix4();
  const make = (geometry, mat, n) => {
    const mesh = new T.InstancedMesh(geometry, mat, n);
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const meshes = Object.fromEntries(
    Object.entries(MODELS).map(([kind, model]) => {
      const b = new PartBuilder();
      model(b);
      return [kind, make(b.build(T), material, MOST[kind])];
    }),
  );
  meshes.hall = make(new T.PlaneGeometry(3.2, 0.6), new T.MeshBasicMaterial({ map: plateTexture() }), 4);
  let origin = { x: -1e4, z: -1e4 },
    size = 0,
    parked = [];
  function nearest(list, s, most) {
    return list
      .map((c) => ({ c, d: Math.hypot(c.x - s.x, c.z - s.z) }))
      .filter(({ d }) => d < SEEN)
      .sort((a, b) => a.d - b.d)
      .slice(0, most)
      .map(({ c }) => c);
  }
  function update(s) {
    const detailed = [...blocks.values()].filter((b) => b.life);
    const cars = detailed.flatMap((b) => b.life.cars),
      things = detailed.flatMap((b) => b.life.things),
      total = cars.length + things.length;
    if (total === size && Math.hypot(s.x - origin.x, s.z - origin.z) < 20) return;
    origin = { x: s.x, z: s.z };
    size = total;
    parked = nearest(cars, s, pool.capacity).map((c) => ({ ...c, paint: pool.paint(c.type, mulberry(c.seed)) }));
    pool.draw(parked);
    for (const [kind, mesh] of Object.entries(meshes)) {
      const list = nearest(things.filter((t) => t.kind === kind), s, mesh.instanceMatrix.count);
      list.forEach((t, i) => mesh.setMatrixAt(i, M.makeRotationY(t.yaw).setPosition(t.x, t.y, t.z)));
      mesh.count = list.length;
      mesh.visible = list.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    update,
    /** A car was taken out of a block. */
    refresh() {
      size = -1;
    },
    get parked() {
      return parked;
    },
  };
}
