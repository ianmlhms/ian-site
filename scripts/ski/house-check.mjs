/* Node check (no browser): how the village houses stand on the ground.   node scripts/ski/house-check.mjs [resort ...]
 *   plinth   no house or block on more than one storey of bare stone on its low side (village.js deepRow)
 * Listed only: houses sunk to the eaves. Exit code 1 on a failed check. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis.window || {};
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'pb', 'ski');
const imp = (p) => import(path.join(root, p));
const { decodeGrid, decodeRle } = await imp('codec.js');
const { createField, createPisteNet } = await imp('field.js');
const { unpackResort } = await imp('linepack.js');
const { createParkLayout } = await imp('modes/park.js');
const { ALPINE_RESORTS, deepRow, lowestGround, seatRows, tameRow } = await imp('village.js');

const PLINTH_MAX = 3.3, SUNK = 2.2;          // m
const ALL = ['killy', '3vallees', 'zermatt', 'arlberg', 'kronplatz', 'vialattea', 'obertauern', 'livigno', 'davos', 'laax', 'soelden'];
const rids = process.argv.slice(2);
let failed = 0;
for (const rid of rids.length ? rids : ALL) {
  const dir = path.join(root, 'data', rid), read = (f) => new Uint8Array(fs.readFileSync(path.join(dir, f)));
  const resort = unpackResort(JSON.parse(fs.readFileSync(path.join(dir, 'resort.json'), 'utf8')));
  const field = createField({ resort, far: decodeGrid(read('far.bin')), classes: decodeRle(read('classes.bin')), net: createPisteNet(resort.network), park: createParkLayout(resort.park) });
  for (const [tx, tz] of resort.tiles.list) field.addTile(tx, tz, decodeGrid(read(`t/${tx}_${tz}.bin`)));
  const height = (x, z) => field.baseHeight(x, z);
  const rows = seatRows(JSON.parse(fs.readFileSync(path.join(dir, 'buildings.json'), 'utf8')), height).map((b) => deepRow(tameRow(b, ALPINE_RESORTS.has(rid)), height));
  const bare = [], sunk = [];
  for (const b of rows) {
    if ((b[8] !== 0 && b[8] !== 1) || !(b[5] > 0)) continue;
    const c = Math.cos(b[4]), s = Math.sin(b[4]);
    const ground = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]].map(([u, v]) => height(b[0] + c * u * b[2] / 2 - s * v * b[3] / 2, b[1] + s * u * b[2] / 2 + c * v * b[3] / 2));
    const plinth = b[7] - lowestGround(b, height), out = ground.reduce((n, g) => n + Math.max(0, b[7] + b[5] - g), 0) / ground.length;
    if (plinth > PLINTH_MAX) bare.push(`${plinth.toFixed(0)} m at ${Math.round(b[0])},${Math.round(b[1])}`);
    if (out < SUNK && b[2] * b[3] > 150) sunk.push(`${Math.round(b[0])},${Math.round(b[1])}`);
  }
  if (bare.length) failed++;
  console.log(`${bare.length ? '  FAIL' : '  ok  '} ${rid}: ${rows.length} houses, ${bare.length} on more than ${PLINTH_MAX} m of bare plinth ${bare.slice(0, 6).join('; ')} (sunk to the eaves: ${sunk.length}${sunk.length ? ` ${sunk.slice(0, 4).join(' ')}` : ''})`);
}
process.exit(failed ? 1 : 0);
