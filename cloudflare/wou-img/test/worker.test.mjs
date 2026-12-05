import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { sealToken, openToken, stripJpeg, bearing, distM } from '../src/worker.js';

// throwaway keys for the tests (the real ones are Worker secrets + Supabase Vault)
const env = { WOU_TOKEN_KEY: '11'.repeat(32), WOU_MAC_KEY: '22'.repeat(32), ALLOWED_ORIGINS: 'https://ian.lu' };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const IMG = 'aaaaaaaa-0000-4000-8000-000000000001';
const COL = 'bbbbbbbb-0000-4000-8000-000000000002';
const payload = (o = {}) => ({ i: IMG, c: COL, h: 'https://panoramax.openstreetmap.fr', a: 49.6, o: 6.1, m: 1, p: 1, e: Math.floor(Date.now() / 1000) + 3600, ...o });
const req = (path, origin = 'https://ian.lu') => ({ method: 'GET', url: 'https://wou-img.example' + path, headers: new Headers(origin ? { origin } : {}) });

/** a minimal JPEG: SOI, APP0, APP1 "Exif..GPS", COM, DQT, SOS + data, EOI, then a trailing second picture with EXIF */
function fakeJpeg() {
  const seg = (marker, body) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
  const ascii = (s) => [...Buffer.from(s, 'latin1')];
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, ascii('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
    ...seg(0xe1, ascii('Exif\0\0GPSLatitude 49.6')),
    ...seg(0xe1, ascii('http://ns.adobe.com/xap/1.0/\0<x:GPano/>')),
    ...seg(0xfe, ascii('comment')),
    ...seg(0xdb, [0, ...new Array(64).fill(1)]),
    ...seg(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd3, 0x56,
    0xff, 0xd9,
    0xff, 0xd8, ...seg(0xe1, ascii('Exif\0\0GPS again')), 0xff, 0xd9,
  ]);
}

test('a sealed token opens again; a changed byte or an old token does not', async () => {
  const t = await sealToken(payload(), env);
  assert.match(t, /^[A-Za-z0-9_-]+$/);
  assert.equal((await openToken(t, env)).i, IMG);
  const flipped = t.slice(0, 30) + (t[30] === 'A' ? 'B' : 'A') + t.slice(31);
  assert.equal(await openToken(flipped, env), null);
  const old = await sealToken(payload({ e: Math.floor(Date.now() / 1000) - 5 }), env);
  assert.equal(await openToken(old, env), null);
  const otherKeys = { ...env, WOU_MAC_KEY: '33'.repeat(32) };
  assert.equal(await openToken(t, otherKeys), null);
});

test('a token for a host that is not Panoramax is refused', async () => {
  const t = await sealToken(payload({ h: 'https://evil.example' }), env);
  assert.equal(await openToken(t, env), null);
});

test('stripJpeg drops EXIF, XMP, comments and anything after the first EOI', () => {
  const out = Buffer.from(stripJpeg(fakeJpeg()));
  assert.equal(out[0], 0xff); assert.equal(out[1], 0xd8);
  assert.ok(out.includes('JFIF'));
  for (const s of ['Exif', 'GPS', 'xap', 'GPano', 'comment']) assert.ok(!out.includes(s), s + ' is gone');
  assert.deepEqual([...out.subarray(-2)], [0xff, 0xd9]);
  assert.equal(stripJpeg(new Uint8Array([1, 2, 3])), null);
});

test('the picture is fetched by id from the token, cleaned, and only ian.lu gets CORS', async () => {
  const urls = [];
  globalThis.fetch = async (url) => { urls.push(String(url)); return new Response(fakeJpeg(), { status: 200, headers: { 'content-type': 'image/jpeg' } }); };
  const t = await sealToken(payload(), env);
  const res = await worker.fetch(req(`/i/${t}/sd`), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://ian.lu');
  assert.deepEqual(urls, [`https://panoramax.openstreetmap.fr/api/pictures/${IMG}/sd.jpg`]);
  const body = Buffer.from(await res.arrayBuffer());
  assert.ok(!body.includes('GPS'));
  const other = await worker.fetch(req(`/i/${t}/sd`, 'https://other.example'), env);
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  const tile = await worker.fetch(req(`/i/${t}/t/3_1`), env);
  assert.equal(tile.status, 200);
  assert.equal(urls.at(-1), `https://panoramax.openstreetmap.fr/api/pictures/${IMG}/tiled/3_1.jpg`);
});

test('walking: neighbours come back as new tokens with a bearing, never as ids or coordinates', async () => {
  const next = { rel: 'next', id: 'cccccccc-0000-4000-8000-000000000003', geometry: { type: 'Point', coordinates: [6.10012, 49.60008] } };
  const prev = { rel: 'prev', id: 'dddddddd-0000-4000-8000-000000000004', geometry: { type: 'Point', coordinates: [6.09988, 49.59992] } };
  const far = { rel: 'next', id: 'eeeeeeee-0000-4000-8000-000000000005', geometry: { type: 'Point', coordinates: [6.3, 49.9] } };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/search?')) return Response.json({ features: [{ collection: 'ffffffff-0000-4000-8000-000000000006', geometry: { coordinates: [6.10005, 49.6] }, links: [{ rel: 'via', href: 'https://panoramax.ign.fr' }, far] }] });
    return Response.json({ geometry: { coordinates: [6.1, 49.6] }, properties: { 'view:azimuth': 42, 'pers:interior_orientation': { field_of_view: 360 }, 'tiles:tile_matrix_sets': { g: { tileMatrix: [{ matrixWidth: 8, matrixHeight: 4, tileWidth: 720 }] } } }, links: [next, prev] });
  };
  const t = await sealToken(payload(), env);
  const res = await worker.fetch(req(`/n/${t}`), env);
  const text = await res.text();
  const nav = JSON.parse(text);
  assert.equal(nav.heading, 42);
  assert.deepEqual(nav.tiles, { cols: 8, rows: 4, size: 720 });
  assert.equal(nav.links.length, 2, 'own next + prev; the far frame of the other road is out of reach');
  assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}/.test(text) && !/49\.6|6\.1/.test(text), 'no id, no coordinate in the answer');
  const opened = await openToken(nav.links[0].token, env);
  assert.equal(opened.i, next.id);
  assert.equal(opened.a, 49.6, 'the round start travels on in the new token');
  const noMove = await sealToken(payload({ m: 0 }), env);
  assert.deepEqual(JSON.parse(await (await worker.fetch(req(`/n/${noMove}`), env)).text()).links, []);
});

test('bad requests', async () => {
  assert.equal((await worker.fetch(req('/n/' + 'A'.repeat(60)), env)).status, 403);
  assert.equal((await worker.fetch(req('/nope'), env)).status, 404);
  assert.equal((await worker.fetch({ ...req('/n/x'), method: 'POST' }, env)).status, 405);
});

test('geometry helpers', () => {
  assert.ok(Math.abs(distM(49.6, 6.1, 49.6, 6.2) - 7224) < 20);
  assert.ok(Math.abs(bearing(49.6, 6.1, 49.7, 6.1)) < 0.01);
  assert.ok(Math.abs(bearing(49.6, 6.1, 49.6, 6.2) - 90) < 0.1);
});
