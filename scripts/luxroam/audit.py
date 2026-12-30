"""Read back every ACT / OSM member after compression."""

import gzip
import json
import struct
import sys
from collections import Counter

from bundles import OUT, verify

verify()
m = json.loads((OUT / "world.json").read_text())
clearance = "--clearance" in sys.argv
if clearance:
    import numpy as np
    import shapely as sh
    from setbacks import surface_roads

    roads, width = surface_roads(m)
packs = [(OUT / f).read_bytes() for f in m["bundles"]]
t = Counter()
for k, (i, p, n) in m["tiles"].items():
    raw = gzip.decompress(packs[i][p : p + n])
    trees, count = struct.unpack_from("<HH", raw, 10000)
    if clearance:
        origin = np.array(divmod(int(k), 100)) * 1000
        shapes = []
    surveyed = bool(trees & 32768)
    compact = bool(trees & 16384)
    trees &= 16383
    t["trees"] += trees
    p = 10004 + trees * (6 if surveyed and not compact else 5) + (200 if surveyed else 0)
    for _ in range(count):
        flags, levels, eave, ridge, verts, faces = struct.unpack_from("<BBHHHH", raw, p)
        assert levels and verts >= 3 and 0 < eave <= ridge <= 2500, (k, eave, ridge)
        t["OSM" if flags & 64 else "ACT"] += 1
        t["sloped or stepped"] += bool(faces)
        t["planes"] += faces
        t["churches"] += bool(flags & 32)
        t["shops"] += bool(flags & 8)
        t["style " + str(flags & 7)] += 1
        if clearance:
            pts = (
                np.frombuffer(raw, "<i2", verts * 2, p + 10).reshape(-1, 2) / 10
                + origin
            )
            shapes.append(sh.Polygon(pts))
        p += 10 + verts * 4
        for f in range(faces):
            size = struct.unpack_from("<H", raw, p)[0]
            assert size >= 3
            p += 2 + size * 6
    if count and len(raw) - p == 2 * count:
        t["measured roofs"] += sum(bool(value) for value, in struct.iter_unpack("<H", raw[p:]))
        p = len(raw)
    assert p == len(raw), (k, p, len(raw))
    if clearance and shapes:
        shapes = np.array(shapes)
        i, j = roads.query(shapes, predicate="dwithin", distance=13)
        hit = sh.distance(shapes[i], roads.geometries[j]) < width[j]
        assert not hit.any(), (k, i[hit], j[hit])
        t["footprints clear of surface through roads"] += count
print(dict(t))
