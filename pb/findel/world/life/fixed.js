/* The fixed pieces the living airport needs, added to the buildings' mesh (no extra draw call): sliding doors, the zebra, the way to the tram. */
import { PAT } from '../solid.js';
import { CROSSING_X, DECK, DOORS, PLATFORM, heights } from './paths.js';

export function buildLifeFixed(chunk, groundY) {
  const s = chunk(760, -650), y = DECK.y; s.seed = 1;
  for (const x of DOORS) {
    s.box(x, -642.12, 4.4, 0.2, y, y + 3.1, 0xd9dcd8); s.box(x, -642.25, 3.8, 0.06, y, y + 2.75, 0x29404a, PAT.glass);
    s.box(x, -642.3, 0.1, 0.06, y, y + 2.75, 0xd9dcd8); s.box(x, -643.3, 5.4, 2.2, y + 3.1, y + 3.35, 0x4a5052, 0, { bottom: true });
  }
  for (let z = -671.1; z < -663.4; z += 1.1) s.quad([CROSSING_X - 2, y + 0.13, z + 0.55], [CROSSING_X + 2, y + 0.13, z + 0.55], [CROSSING_X + 2, y + 0.13, z], [CROSSING_X - 2, y + 0.13, z], 0xf2f1ea);
  const end = heights(groundY)(PLATFORM.x0, PLATFORM.walk), x0 = DECK.x1, x1 = PLATFORM.x0 + 0.5, z0 = -661, z1 = -651.6, grey = 0xb7b0a3;
  s.quad([x0, y, z1], [x1, end, z1], [x1, end, z0], [x0, y, z0], grey, PAT.stone);
  s.quad([x0, y - 6, z1], [x1, end - 6, z1], [x1, end, z1], [x0, y, z1], grey, PAT.stone); s.quad([x1, end - 6, z0], [x0, y - 6, z0], [x0, y, z0], [x1, end, z0], grey, PAT.stone);
}
