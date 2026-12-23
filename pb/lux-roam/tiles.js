import { release } from './discard.js';
// The first request doubles as a range probe. A simple local HTTP server often
// replies with the whole file. In that case share the response across the ring.
export function tileReader({ bundles, tiles }) {
  const full = new Map(),
    pending = new Map();
  let ranges, probe;

  async function fetchPart(name, offset, length) {
    const end = offset + length - 1;
    const url = new URL('./data/' + name, import.meta.url);
    const response = await fetch(
      url,
      ranges === false ? {} : { headers: { Range: 'bytes=' + offset + '-' + end } },
    );
    if (!response.ok) throw Error(name + ' ' + response.status);
    const bytes = await response.arrayBuffer();
    if (response.status === 206) {
      if (
        !response.headers.get('Content-Range')?.startsWith('bytes ' + offset + '-' + end + '/') ||
        bytes.byteLength !== length
      )
        throw Error('Invalid byte range for ' + name);
      ranges = true;
      return bytes;
    }
    if (response.status !== 200 || bytes.byteLength < offset + length) throw Error('Short bundle ' + name);
    ranges = false;
    full.set(name, bytes);
    if (full.size > 8) full.delete(full.keys().next().value);
    return bytes.slice(offset, offset + length);
  }

  async function part(name, offset, length) {
    if (ranges === undefined && probe) await probe;
    if (pending.has(name)) await pending.get(name);
    if (full.has(name)) return full.get(name).slice(offset, offset + length);
    const first = ranges === undefined;
    const request = fetchPart(name, offset, length);
    if (first) probe = request;
    if (ranges === false) pending.set(name, request);
    try {
      return await request;
    } finally {
      if (first) probe = undefined;
      pending.delete(name);
    }
  }

  return async (key) => {
    const [file, start, length] = tiles[key];
    const bytes = await part(bundles[file], start, length);
    const packed = new Blob([bytes]);
    release(bytes);
    return new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  };
}
