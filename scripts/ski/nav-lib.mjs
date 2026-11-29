/* Loads a resort the way the game does (Node, no browser) for the navigation checks: resort, field, pistes, lift net, nav graph. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
globalThis.window = globalThis.window || {};
const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '../../pb/ski');
const imp = (p) => import(path.join(root, p));
const { decodeGrid, decodeRle } = await imp('codec.js');
const { createField, createPisteNet } = await imp('field.js');
const { unpackResort } = await imp('linepack.js');
const { createPisteSet } = await imp('pistes.js');
const { createLiftNet } = await imp('modes/freeride.js');
const { createParkLayout } = await imp('modes/park.js');
export const nav = await imp('modes/nav.js');
export const run = await imp('modes/nav-run.js');
export const ALL = ['killy', '3vallees', 'zermatt', 'arlberg', 'kronplatz', 'vialattea', 'obertauern', 'livigno', 'davos', 'laax', 'soelden'];

export function loadResort(rid, { tiles = false } = {}) {
  const dir = path.join(root, 'data', rid);
  const resort = unpackResort(JSON.parse(fs.readFileSync(path.join(dir, 'resort.json'), 'utf8')));
  const far = decodeGrid(new Uint8Array(fs.readFileSync(path.join(dir, 'far.bin'))));
  const classes = decodeRle(new Uint8Array(fs.readFileSync(path.join(dir, 'classes.bin'))));
  const field = createField({ resort, far, classes, net: createPisteNet(resort.network), park: createParkLayout(resort.park) });
  if (tiles) for (const [tx, tz] of resort.tiles.list) field.addTile(tx, tz, decodeGrid(new Uint8Array(fs.readFileSync(path.join(dir, 't', `${tx}_${tz}.bin`)))));
  const pistes = createPisteSet(resort);
  const lifts = createLiftNet(resort, field.farHeight, pistes);
  const t0 = performance.now();
  const tp = path.join(dir, 'transfers.json');
  resort.transfers = fs.existsSync(tp) ? JSON.parse(fs.readFileSync(tp, 'utf8')) : null;
  const graph = nav.createNavGraph({ pistes, lifts, places: resort.places, heightAt: field.farHeight, transfers: resort.transfers });
  return { rid, resort, field, pistes, lifts, graph, buildMs: performance.now() - t0 };
}
