"""Small things of the villages out of OSM: bus shelters, bins, post boxes, wayside
crosses, fountains, town halls and the car parks among the paved areas.

streets.py asks for them. Run alone, this puts them into the shipped streets.bin.
"""

import gzip
import json
import pickle
import struct
from collections import Counter

import osmium
import shapely as sh
from scipy.spatial import cKDTree

from landuse import C, point

KINDS = {"waste_basket": "bin", "post_box": "post", "fountain": "fountain", "townhall": "hall"}
CROSSES = ("wayside_cross", "wayside_shrine")
SAME = 14  # m: a shelter mapped beside the stop that has it


class Things(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.found = []
        self.lots = []

    def keep(self, t, place):
        kind = KINDS.get(t.get("amenity"))
        if t.get("highway") == "bus_stop" and t.get("shelter") == "yes":
            kind = "shelter"
        if t.get("amenity") == "shelter" and t.get("shelter_type") == "public_transport":
            kind = "shelter"
        if t.get("historic") in CROSSES:
            kind = "cross"
        if kind:
            self.found.append([kind, *place()])

    def node(self, n):
        self.keep(n.tags, lambda: point(n.location))

    def area(self, a):
        rings = [[point(n.location) for n in r if n.location.valid()] for r in a.outer_rings()]
        rings = [r for r in rings if len(r) > 3]
        if not rings:
            return
        self.keep(a.tags, lambda: sh.Polygon(rings[0]).centroid.coords[0])
        if a.tags.get("amenity") == "parking":
            self.lots += [sh.Polygon(r).simplify(1.7) for r in rings]


def things(paved, border):
    """The points per kind, and the numbers of the paved areas that are car parks."""
    h = Things()
    h.apply_file(str(C.parent / "zuch-work/lux.osm.pbf"), locations=True)
    out = {k: [] for k in ("shelter", "cross", *KINDS.values())}
    for kind, x, z in h.found:
        if not sh.contains_xy(border, x, z):
            continue
        if kind == "shelter" and out[kind] and cKDTree(out[kind]).query([x, z])[0] < SAME:
            continue
        out[kind].append([round(x, 1), round(z, 1)])
    number = {json.dumps(p): i for i, p in enumerate(paved)}
    rings = [json.dumps([[round(x), round(z)] for x, z in list(p.exterior.coords)[:-1]]) for p in h.lots]
    return dict(things=out, parks=sorted({number[r] for r in rings if r in number}))


if __name__ == "__main__":
    file = C / "streets.bin"
    from streets import D

    borders = pickle.loads((C / "raw").read_bytes())[4]
    raw = gzip.decompress((D / "streets.bin").read_bytes())
    split = raw.index(b'{"cross"')
    info = json.loads(raw[split:])
    info |= things(info["paved"], max(borders, key=lambda p: p.area).buffer(0))
    data = gzip.compress(raw[:split] + json.dumps(info, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
    print({k: len(v) for k, v in info["things"].items()}, "car parks", len(info["parks"]), "of", len(info["paved"]), "size", len(data))
    assert len(data) <= 1500000
    file.write_bytes(data)
    (D / "streets.bin").write_bytes(data)
