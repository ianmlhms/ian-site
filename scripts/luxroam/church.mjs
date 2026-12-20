// Adapt Lux Drive's Oberanven model to the nearest mapped church, in Hostert.
// Keep the original spire, fit the east-facing nave to the surveyed footprint.
import { buildOberanven } from '../../pb/lux-drive/landmark-buildings.js';
import { edgeFrame, roundArch, lancet, course, portal } from '../../pb/lux-drive/landmark-facade.js';
import { PALETTE as C } from '../../pb/lux-drive/landmark-palette.js';
export function hostert(x0, z0) {
  const x = 13285,
    z = 3652;
  const ring = [
    [x - 9, z - 17],
    [x + 9, z - 17],
    [x + 9, z + 17],
    [x - 9, z + 17],
  ];
  const { soup } = buildOberanven({ buildings: [{ id: 1, pts: ring.flat() }], ground: () => 0 });
  const glass = [0.15, 0.18, 0.21],
    frame = [0.74, 0.61, 0.41];
  for (const i of [1, 3]) {
    const f = edgeFrame(ring, i);
    course(soup, f, 8.5, 9, 0.33, C.sandstone);
    for (let n = 0; n < 7; n++) lancet(soup, f, 2.4 + n * 4.86, 2.2, 1.9, 5.6, frame, glass);
  }
  const tower = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => [x + i * 2.3, z - 18.3 + j * 2.3]);
  for (const i of [0, 1, 3]) {
    const f = edgeFrame(tower, i);
    for (const s of [1.32, 3.28]) roundArch(soup, f, s, 12, 1.32, 3.3, frame, glass);
    if (!i) {
      portal(soup, f, 2.3, 0, 2.5, 3.6, frame, [0.25, 0.18, 0.13]);
      lancet(soup, f, 2.3, 4.7, 1.3, 5.4, frame, glass);
    }
  }
  soup.box(x, -7, z, 19, 7, 35, 0, [0.61, 0.53, 0.42]);
  const move = (X, Z) => [44675.6 - x0 - (Z - z), 69591.1 - z0 + (X - x)];
  for (let i = 0; i < soup.pos.length; i += 3)
    [soup.pos[i], soup.pos[i + 2]] = move(soup.pos[i], soup.pos[i + 2]);
  const b = soup.bounds();
  return {
    soup,
    bounds: [b[0], b[2], b[3], b[5]],
    bottom: b[1],
    top: b[4],
    foot: ring.map((p) => move(...p)),
  };
}
