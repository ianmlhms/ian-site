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
  assert.ok(Math.abs(nav.view - bearing(49.6, 6.1, 49.60008, 6.10012)) < 0.1, 'view along the sequence: ' + nav.view);
  assert.deepEqual(nav.tiles, { cols: 8, rows: 4, size: 720 });
  assert.equal(nav.links.length, 2, 'own next + prev; the far frame of the other road is out of reach');
  assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}/.test(text) && !/49\.6|6\.1/.test(text), 'no id, no coordinate in the answer');
  const opened = await openToken(nav.links[0].token, env);
  assert.equal(opened.i, next.id);
  assert.equal(opened.a, 49.6, 'the round start travels on in the new token');
  const noMove = await sealToken(payload({ m: 0 }), env);
  assert.deepEqual(JSON.parse(await (await worker.fetch(req(`/n/${noMove}`), env)).text()).links, []);
});

// ---------- Mapillary ----------
const MLY = '1000000000000042';   // made up (no real place in the repo)
const SEQ = 'TestSeqAbCdEf0123456789';
const menv = { ...env, MLY_TOKEN: 'MLY|test|secret' };
const mpayload = (o = {}) => ({ s: 'm', i: MLY, c: SEQ, a: 49.6, o: 6.1, m: 1, p: 1, e: Math.floor(Date.now() / 1000) + 3600, ...o });
const pt = (lon, lat) => ({ type: 'Point', coordinates: [lon, lat] });

test('a Mapillary token needs a numeric image id and a sequence id; a Panoramax-shaped one with s is refused', async () => {
  assert.equal((await openToken(await sealToken(mpayload(), menv), menv)).i, MLY);
  assert.equal(await openToken(await sealToken(mpayload({ i: '../x' }), menv), menv), null);
  assert.equal(await openToken(await sealToken(mpayload({ c: 'a b' }), menv), menv), null);
  assert.equal(await openToken(await sealToken(payload({ s: 'x' }), menv), menv), null);
});

test('a Mapillary picture: fresh CDN link from the Graph API, cleaned, token never leaves the Worker', async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.startsWith('https://graph.mapillary.com/')) return Response.json({ thumb_2048_url: 'https://scontent-fra3-1.xx.fbcdn.net/m1/v/t6/abc?stp=s2048x1024&oh=1&oe=2', thumb_1024_url: 'https://scontent-fra3-1.xx.fbcdn.net/small' });
    return new Response(fakeJpeg(), { status: 200, headers: { 'content-type': 'image/jpeg' } });
  };
  const t = await sealToken(mpayload(), menv);
  const res = await worker.fetch(req(`/i/${t}/sd`), menv);
  assert.equal(res.status, 200);
  const body = Buffer.from(await res.arrayBuffer());
  assert.ok(!body.includes('GPS') && !body.includes('Exif'));
  assert.ok(urls[0].startsWith(`https://graph.mapillary.com/${MLY}?`) && urls[0].includes('access_token='));
  assert.ok(urls[1].startsWith('https://scontent-fra3-1.xx.fbcdn.net/'));
  assert.ok(![...res.headers.values()].some((v) => v.includes('fbcdn') || v.includes('MLY')), 'no CDN link or token in the headers');
  assert.equal((await worker.fetch(req(`/i/${t}/t/0_0`), menv)).status, 404, 'no tiles for Mapillary');
});

test('a Mapillary picture from a host that is not the Mapillary CDN is not fetched', async () => {
  const urls = [];
  globalThis.fetch = async (url) => { urls.push(String(url)); return Response.json({ thumb_2048_url: 'https://evil.example/x.jpg' }); };
  const res = await worker.fetch(req(`/i/${await sealToken(mpayload(), menv)}/sd`), menv);
  assert.equal(res.status, 502);
  assert.equal(urls.length, 1);
});

test('Mapillary walking: steps skip frames closer than 6 m, junctions to other sequences, no ids or coordinates', async () => {
  // own sequence along the latitude: 3 m apart; the picture is at index 3
  const ids = ['100000000001', '100000000002', '100000000003', MLY, '100000000005', '100000000006', '100000000007', '100000000008'];
  const lat0 = 49.6, step = 3 / 110540;
  const pos = Object.fromEntries(ids.map((id, k) => [id, pt(6.1, lat0 + (k - 3) * step)]));
  const calls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    calls.push(u.pathname);
    assert.equal(u.searchParams.get('access_token'), 'MLY|test|secret');
    if (u.pathname === `/${MLY}`) return Response.json({ id: MLY, computed_geometry: pos[MLY], computed_compass_angle: 3.5, is_pano: true, width: 7680, height: 3840, sequence: SEQ });
    if (u.pathname === '/image_ids') return Response.json({ data: ids.map((id) => ({ id })) });
    if (u.pathname === '/' ) return Response.json(Object.fromEntries(u.searchParams.get('ids').split(',').map((id) => [id, { id, computed_geometry: pos[id] }])));
    if (u.pathname === '/images') {
      const east = 12 / (111320 * Math.cos(lat0 * Math.PI / 180));
      return Response.json({ data: [
        { id: '200000000001', sequence: 'OtherSeq001', computed_geometry: pt(6.1 + east, lat0), captured_at: 2 },
        { id: '200000000002', sequence: 'OtherSeq001', computed_geometry: pt(6.1 - east, lat0), captured_at: 2 },
        { id: '200000000003', sequence: 'OtherSeq001', computed_geometry: pt(6.1 + east, lat0 + 0.00002), captured_at: 2 },
        { id: '300000000001', sequence: SEQ, computed_geometry: pt(6.1 + east, lat0), captured_at: 1 },
      ] });
    }
    throw new Error('unexpected ' + u);
  };
  const t = await sealToken(mpayload(), menv);
  const res = await worker.fetch(req(`/n/${t}`), menv);
  const text = await res.text();
  const nav = JSON.parse(text);
  assert.equal(nav.heading, 3.5);
  assert.equal(nav.view, 0, 'the view starts along the sequence (north), not along the camera heading');
  assert.equal(nav.pano, true);
  assert.equal(nav.tiles, null);
  const own = nav.links.filter((l) => l.kind !== 'x');
  assert.equal(own.length, 2);
  assert.ok(own.every((l) => l.dist >= 5.9 && l.dist <= 6.1), 'own steps are the first frames >= 6 m away: ' + own.map((l) => l.dist));
  const next = await openToken(own.find((l) => l.kind === 'next').token, menv);
  assert.equal(next.i, '100000000006');
  assert.equal(next.s, 'm');
  const prev = await openToken(own.find((l) => l.kind === 'prev').token, menv);
  assert.equal(prev.i, '100000000002');
  const x = nav.links.filter((l) => l.kind === 'x');
  assert.equal(x.length, 2, 'east and west of the other sequence, not the near-duplicate');
  assert.equal((await openToken(x[0].token, menv)).c, 'OtherSeq001');
  assert.ok(!/\d{9,}/.test(text) && !/49\.6|6\.1/.test(text) && !text.includes('OtherSeq') && !text.includes(SEQ), 'no id, sequence or coordinate in the answer');
  const noMove = await sealToken(mpayload({ m: 0 }), menv);
  const still = JSON.parse(await (await worker.fetch(req(`/n/${noMove}`), menv)).text());
  assert.deepEqual(still.links, []);
  assert.equal(still.view, 0, 'no walking, but the view still starts along the road');
});

test('a flat Mapillary picture: field of view from the focal length, no junction search, flat tokens', async () => {
  const paths = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    paths.push(u.pathname);
    if (u.pathname === `/${MLY}`) return Response.json({ id: MLY, computed_geometry: pt(6.1, 49.6), compass_angle: 90.04, is_pano: false, width: 4000, height: 3000, camera_parameters: [0.8, 0, 0] });
    if (u.pathname === '/image_ids') return Response.json({ data: [{ id: MLY }, { id: '100000000009' }] });
    if (u.pathname === '/') return Response.json({ 100000000009: { id: '100000000009', computed_geometry: pt(6.1001, 49.6) } });
    throw new Error('unexpected ' + u.pathname);
  };
  const nav = JSON.parse(await (await worker.fetch(req(`/n/${await sealToken(mpayload({ p: 0, c: 'FlatSeq0001' }), menv)}`), menv)).text());
  assert.equal(nav.pano, false);
  assert.equal(nav.fov, 64, '2 * atan(0.5 / 0.8) = 64 degrees');
  assert.equal(nav.heading, 90);
  assert.equal(nav.links.length, 1);
  assert.equal((await openToken(nav.links[0].token, menv)).p, 0);
  assert.ok(!paths.includes('/images'), 'no junction search for a flat picture');
});

test('Mapillary walking stays within 3 km of the round start', async () => {
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    if (u.pathname === `/${MLY}`) return Response.json({ id: MLY, computed_geometry: pt(6.1, 49.6), compass_angle: 10, is_pano: true });
    if (u.pathname === '/image_ids') return Response.json({ data: [{ id: MLY }, { id: '100000000009' }] });
    if (u.pathname === '/') return Response.json({ 100000000009: { id: '100000000009', computed_geometry: pt(6.1, 49.6001) } });
    return Response.json({ data: [] });
  };
  const t = await sealToken(mpayload({ a: 49.7, o: 6.1, c: 'FarSeq00001' }), menv);
  const nav = JSON.parse(await (await worker.fetch(req(`/n/${t}`), menv)).text());
  assert.equal(nav.links.length, 0);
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
