"""Pack individually compressed kilometre tiles. Index byte spans in world.json."""
import gzip
import hashlib
import json
from collections import defaultdict
from pathlib import Path

OUT = Path('pb/lux-roam/data')
MAX_BYTES = 1_500_000


def pack(manifest, tiles):
    groups = defaultdict(list)
    for k in sorted(tiles):
        x, z = divmod(k, 100)
        groups[(x // 8, z // 8)].append(k)
    index, files = {}, []
    for group, keys in sorted(groups.items()):
        blob = bytearray()
        for i, key in enumerate(keys):
            data = tiles[key]
            if len(data) > MAX_BYTES:
                raise ValueError(f'Tile {key} exceeds the transfer limit')
            index[key] = (len(files), len(blob), len(data))
            blob.extend(data)
            if i + 1 == len(keys) or len(blob) + len(tiles[keys[i+1]]) > MAX_BYTES:
                # A changed pack must never be combined with a cached byte index.
                name = 'region-' + hashlib.sha256(blob).hexdigest()[:14] + '.bin'
                (OUT / name).write_bytes(blob)
                files.append(name)
                blob.clear()
    manifest.update(tiles=index, bundles=files)
    (OUT / 'world.json').write_text(json.dumps(manifest, separators=(',', ':'), ensure_ascii=False))
    verify(tiles)
    for old in OUT.glob('region-*.bin'):
        if old.name not in files:
            old.unlink()


def verify(expected=None):
    world = json.loads((OUT / 'world.json').read_text())
    bundles = [(OUT / name).read_bytes() for name in world['bundles']]
    occupied = [0] * len(bundles)
    for key, (i, start, length) in world['tiles'].items():
        assert occupied[i] == start
        occupied[i] += length
        data = bundles[i][start:start+length]
        assert len(data) == length and len(gzip.decompress(data)) >= 10000, key
        if expected is not None:
            assert data == expected[int(key)]
    assert occupied == list(map(len, bundles))
    assert max(occupied) <= MAX_BYTES
    print(len(world['tiles']), 'tiles in', len(bundles), 'bundles, largest', max(occupied))


if __name__ == '__main__':
    world = json.loads((OUT / 'world.json').read_text())
    if 'bundles' not in world:
        originals = {k: OUT / f'{k}.bin' for k in world['tiles']}
        pack(world, {k: p.read_bytes() for k, p in originals.items()})
        for path in originals.values():
            path.unlink()
    verify()
