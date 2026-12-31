// Woods, water and towns under the big map, 50 m per pixel, from the masks of the tiles:
// node scripts/luxroam/atlas.mjs
import fs from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
globalThis.fetch = async (url) => new Response(fs.readFileSync(new URL(url)));
const { tileReader } = await import('../../pb/lux-roam/tiles.js');
const world = JSON.parse(fs.readFileSync('pb/lux-roam/data/world.json')),
  tile = tileReader(world);
const W = 1600, H = 2000, SIDE = 20; // pixels per kilometre tile
// [class of the mask, how many of the 25 cells of 10 m, colour with alpha]
const KINDS = [[2, 4, [150, 200, 226, 255]], [1, 11, [184, 211, 164, 255]], [5, 11, [228, 225, 212, 255]]];
const pixels = new Uint8Array(W * H);
for (const key of Object.keys(world.tiles).map(Number)) {
  const mask = new Uint8Array(await tile(key), 0, 10000), X = Math.floor(key / 100) * SIDE, Z = (key % 100) * SIDE;
  if (X >= W || Z >= H) continue;
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const count = new Uint8Array(10);
      for (let v = 0; v < 5; v++) for (let u = 0; u < 5; u++) count[mask[(j * 5 + v) * 100 + i * 5 + u]]++;
      pixels[(Z + j) * W + X + i] = KINDS.findIndex(([c, least]) => count[c] >= least) + 1;
    }
}
// A PNG with a palette of four colours, two bits per pixel.
const rows = Buffer.alloc((W / 4 + 1) * H);
for (let z = 0; z < H; z++)
  for (let x = 0; x < W; x++) rows[z * (W / 4 + 1) + 1 + (x >> 2)] |= pixels[z * W + x] << (6 - 2 * (x & 3));
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, sum]);
};
const head = Buffer.alloc(13);
head.writeUInt32BE(W, 0);
head.writeUInt32BE(H, 4);
head.set([2, 3, 0, 0, 0], 8);
const colours = [[219, 232, 207, 0], ...KINDS.map(([, , c]) => c)];
fs.writeFileSync('pb/lux-roam/data/atlas.png', Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', head),
  chunk('PLTE', Buffer.from(colours.flatMap((c) => c.slice(0, 3)))),
  chunk('tRNS', Buffer.from(colours.map((c) => c[3]))),
  chunk('IDAT', deflateSync(rows, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]));
console.log('atlas.png', fs.statSync('pb/lux-roam/data/atlas.png').size, 'bytes, pixels', [0, 1, 2, 3].map((k) => pixels.filter((p) => p === k).length).join(' '));
