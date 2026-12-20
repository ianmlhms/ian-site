"""Public footways and verges for Lux Roam's projected street paint."""

from collections import Counter
import gzip
import math
import pickle
import struct
from pathlib import Path
import osmium
import shapely as sh
from landuse import C, point

D = Path(__file__).resolve().parents[2] / "pb/lux-roam/data"


class Verges(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.lines = []

    def way(self, w):
        t = w.tags
        if (
            t.get("area") == "yes"
            or t.get("tunnel", "no") != "no"
            or t.get("bridge", "no") != "no"
            or t.get("indoor") == "yes"
        ):
            return
        kind = {
            "footway": 1,
            "pedestrian": 2,
            "cycleway": 3,
            "service": 4,
            "steps": 1,
            "path": 5,
        }.get(t.get("highway"))
        if (
            kind == 4
            and t.get("service") not in ("parking_aisle", "driveway")
            and t.get("access") not in ("no", "private")
        ):
            return
        if t.get("barrier") == "hedge":
            kind = 6
        if t.get("barrier") in ("retaining_wall", "city_wall", "wall"):
            kind = 7
        if not kind:
            return
        coords = [point(n.location) for n in w.nodes if n.location.valid()]
        if len(coords) < 2:
            return
        line = sh.LineString(coords).simplify(0.85)
        if line.length > 2:
            self.lines.append((kind, line))


def bake():
    path = C / "verges.pkl"
    if not path.exists():
        a = Verges()
        a.apply_file(str(C.parent / "zuch-work/lux.osm.pbf"), locations=True)
        path.write_bytes(pickle.dumps(a.lines))
    lines = pickle.loads(path.read_bytes())
    border = max(
        pickle.loads((C / "raw").read_bytes())[-1], key=lambda p: p.area
    ).buffer(0)
    sh.prepare(border)
    buf = bytearray()
    count = Counter()
    for kind, line in lines:
        if not sh.contains_xy(border, *line.coords[0]):
            continue
        count[kind] += 1
        seq = []
        for x, z in line.coords:
            p = (round(x * 2), round(z * 2))
            if seq and p != seq[-1]:
                a, b = seq[-1]
                n = math.ceil(math.hypot(a - p[0], b - p[1]) / 124)
                for i in range(1, n):
                    seq.append(
                        (a + round((p[0] - a) * i / n), b + round((p[1] - b) * i / n))
                    )
            if not seq or seq[-1] != p:
                seq.append(p)
        for i in range(0, len(seq) - 1, 30):
            pts = seq[i : i + 31]
            x, z = pts[0]
            buf.extend(
                struct.pack(
                    "<BHHB",
                    (kind << 5) | (len(pts) - 1),
                    x & 65535,
                    z & 65535,
                    (x >> 16) + 4 * (z >> 16),
                )
            )
            for X, Z in pts[1:]:
                buf.extend(struct.pack("bb", X - x, Z - z))
                x, z = X, Z
    data = gzip.compress(buf, mtime=0)
    print(count, len(buf), len(data), flush=True)
    (C / "verges.bin").write_bytes(data)
    if len(data) <= 1_500_000:
        (D / "verges.bin").write_bytes(data)


if __name__ == "__main__":
    bake()
