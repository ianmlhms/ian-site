"""OSM furniture overlay. Preserve the graph's edge order and verify every end.

Run after bake.py, or on its cached 'raw' source and the shipped graph. Only
public wayfinding labels are retained. The transport extract has no addresses.
"""

import gzip
import json
import math
import pickle
import struct
from collections import defaultdict, Counter
from pathlib import Path
import numpy as np
import osmium
import shapely as sh
from shapely.ops import polygonize
from scipy.spatial import cKDTree
from furniture import things
from landuse import C, point

D = Path(__file__).resolve().parents[2] / "pb/lux-roam/data"


class Markers(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.cross = set()
        self.towns = []
        self.benches = []
        self.exits = {}
        self.places = []
        self.yields = set()
        self.paved = []

    def node(self, n):
        t = n.tags
        kind = t.get("highway")
        if (
            kind == "crossing"
            and t.get("crossing") != "unmarked"
            and t.get("crossing:markings") != "no"
            and t.get("foot") != "no"
        ):
            self.cross.add(n.id)
        if kind in ("give_way", "stop"):
            self.yields.add(n.id)
        if t.get("amenity") == "bench":
            self.benches.append(point(n.location))
        name = t.get("name:lb") or t.get("name")
        if t.get("place") in ("city", "town", "village", "hamlet", "suburb") and name:
            self.places.append([name, *point(n.location), t.get("name")])
        if "city_limit" in t.get("traffic_sign", "") or kind == "city_limit":
            self.towns.append([*point(n.location), name])
        if kind == "motorway_junction":
            self.exits[n.id] = [t.get("ref", ""), name or t.get("destination", "")]

    def area(self, a):
        t = a.tags
        if not (
            t.get("amenity") == "parking"
            or t.get("highway") in ("pedestrian", "footway")
            or t.get("landuse") in ("railway", "plaza")
            or t.get("place") == "square"
        ):
            return
        if t.get("parking") in ("underground", "multi-storey") or t.get("surface") in (
            "grass",
            "earth",
        ):
            return
        for ring in a.outer_rings():
            pts = [point(n.location) for n in ring if n.location.valid()]
            if len(pts) < 4:
                continue
            p = sh.Polygon(pts)
            if p.area > 120:
                self.paved.append(p.simplify(1.7))


def read_markers():
    cache = C / "markers.pkl"
    if not cache.exists():
        r = Markers()
        r.apply_file(str(C.parent / "zuch-work/lux.osm.pbf"), locations=True)
        cache.write_bytes(pickle.dumps(vars(r)))
    return pickle.loads(cache.read_bytes())


def bake():
    mk = read_markers()
    roads, _, _, areas, borders = pickle.loads((C / "raw").read_bytes())
    border = max(borders, key=lambda p: p.area).buffer(0)
    bounds = border.buffer(200)
    sh.prepare(bounds)
    urban = sh.STRtree([p for k, h, l, p in areas if k == 4])
    m = json.loads((D / "world.json").read_text())
    data = gzip.decompress(b"".join((D / name).read_bytes() for name in m["graph"]))
    N, M = struct.unpack_from("<II", data)
    coords = np.ndarray((N, 2), "<i4", data, 8, strides=(11, 4))
    graph = list(struct.iter_unpack("<IIBBBbHB", data[8 + N * 11 :]))
    start = []
    end = []
    ref = []
    edges = defaultdict(list)
    cross = {}
    give = set()
    rounds = []
    roadFlags = bytearray()
    directions = {}
    ways = defaultdict(list)
    for k, t, p in roads:
        if len(p) < 2 or not sh.contains_xy(bounds, *p[len(p) // 2][1:]):
            continue
        rev = t.get("oneway") == "-1"
        if rev:
            p.reverse()
        roundabout = t.get("junction") in ("roundabout", "circular", "rounadbout")
        if roundabout:
            rounds.append(sh.LineString([a[1:] for a in p]))
        lit = t.get("lit", "")
        side = t.get("sidewalk", "")
        ramp = t.get("highway", "").endswith("_link")
        urban_area = bool(
            k > 1
            and (
                lit in ("yes", "24/7")
                or k in (6, 7)
                or len(urban.query(sh.Point(*p[len(p) // 2][1:]), predicate="within"))
            )
        )
        pave = (
            0
            if k <= 1 or roundabout or k == 9 or side == "no"
            else 3
            if side in ("yes", "both", "separate")
            else 1 + int(rev)
            if side == "left"
            else 2 - int(rev)
            if side == "right"
            else 3
            if urban_area
            else 0
        )
        flags = (
            pave
            | int(roundabout) * 4
            | int(urban_area and lit != "no") * 8
            | int(ramp) * 16
            | int(urban_area) * 32
            | int(t.get("tunnel") == "building_passage") * 64
            | int(t.get("surface") in ("paving_stones", "sett", "cobblestone")) * 128
        )
        cumulative = 0
        for (na, x, z), (nb, X, Z) in zip(p, p[1:]):
            if na == nb:
                continue
            i = len(start)
            e = graph[i]
            assert tuple(coords[e[0]]) == (round(x * 10), round(z * 10)) and tuple(
                coords[e[1]]
            ) == (round(X * 10), round(Z * 10))
            length = math.hypot(X - x, Z - z)
            start.append((x, z))
            end.append((X, Z))
            ref.append((na, nb))
            roadFlags.extend(struct.pack("<BH", flags, round(cumulative * 10) % 3600))
            cumulative += length
            for n in [na, nb]:
                edges[n].append(i)
                if n in mk["yields"]:
                    give.add(e[0] if n == na else e[1])
                if (
                    n in mk["cross"]
                    and k > 0
                    and (n not in cross or graph[cross[n][0]][2] < e[2])
                ):
                    cross[n] = [i, int(n == nb)]
            if ramp and k <= 1:
                dest = t.get("destination") or t.get("destination:forward") or ""
                if dest and not ways[na]:
                    ways[na].append(
                        (i, t.get("destination:ref") or t.get("ref") or "", dest)
                    )
    assert len(start) == M
    A = np.array(start)
    B = np.array(end)
    vec = B - A
    lens = np.maximum(0.01, np.linalg.norm(vec, axis=1))
    unit = vec / lens[:, None]

    def reverse(i, n):
        return 1 if ref[i][0] == n else -1

    # Follow the highest-continuity incoming road to find the previous limit.
    def behind(i, n, filtered=False):
        a = []
        for j in edges[n]:
            if j == i:
                continue
            if filtered and (graph[j][4] & 15) != 0:
                continue
            side = -reverse(j, n)
            if graph[j][4] & 16 and side < 0:
                continue
            dot = float(unit[i] @ unit[j]) * reverse(i, n) * side
            if dot > 0.48:
                a.append((dot, j))
        return max(a, default=(None, None))[1]

    def advance(i, n, dist, kind):
        for _ in range(48):
            direction = reverse(i, n)
            if lens[i] >= dist or len(edges[ref[i][int(direction > 0)]]) != 2:
                break
            n = ref[i][int(direction > 0)]
            other = next((j for j in edges[n] if j != i), None)
            if other is None or graph[other][3] != graph[i][3]:
                break
            dist -= lens[i]
            i = other
        return [
            i,
            round(
                max(0.05, min(0.95, dist / lens[i]))
                if direction > 0
                else 1 - max(0.05, min(0.95, dist / lens[i])),
                4,
            ),
            direction,
            kind,
        ]

    signs = []
    entrances = []
    for n, es in edges.items():
        for i in es:
            a, b, w, lim, f, layer, name, lanes = graph[i]
            if reverse(i, n) < 0 and f & 16 or f & 15 >= 8 or roadFlags[i * 3] & 4:
                continue
            if len(es) < 2 or len(es) == 2 and graph[es[0]][3] == graph[es[1]][3]:
                continue
            j = behind(i, n)
            if j is None or graph[j][3] == lim or roadFlags[j * 3] & 4:
                continue
            if min(lim, graph[j][3]) >= 20:
                signs.append(advance(i, n, 9 if f & 15 > 1 else 28, 0))
            if 30 <= lim <= 50 and graph[j][3] >= 70 and f & 15 in (2, 3, 4, 5):
                entrances.append([i, n])
    # At the fork, look back for the advance direction board. The actual
    # destination labels come from the ramp, or the named OSM exit node.
    for n, es in edges.items():
        main = [
            i
            for i in es
            if graph[i][4] & 15 == 0 and not roadFlags[3 * i] & 16 and ref[i][1] == n
        ]
        if not main:
            continue
        choices = ways.get(n) or []
        if n not in mk["exits"] and not choices:
            continue
        number, title = mk["exits"].get(n, ["", ""])
        code = number
        if choices:
            _, route, dest = choices[0]
            title = dest or title
            code = " · ".join(v for v in [number, route.split(";")[0]] if v)
        if not title:
            continue
        i = main[0]
        dist = 115
        for _ in range(20):
            if lens[i] >= dist:
                break
            prev = behind(i, ref[i][0], True)
            if prev is None:
                break
            dist -= lens[i]
            i = prev
        sign = [
            i,
            round(max(0.1, 1 - dist / lens[i]), 4),
            1,
            3,
            code[:14],
            title.split(";")[:2],
        ]
        directions[i] = sign
    signs.extend(directions.values())
    lines = sh.linestrings(np.stack([A, B], axis=1))
    tree = sh.STRtree(lines)
    names = mk["places"]
    local = cKDTree([(x, z) for _, x, z, _ in names])
    lb = {o: n for n, x, z, o in names if o}

    def locality(x, z):
        return names[local.query([x, z])[1]]

    seen = set()

    def town(i, t, d, name):
        x, z = A[i] + vec[i] * t
        if any(
            (u, v) in seen
            for u in range(round(x / 40) - 1, round(x / 40) + 2)
            for v in range(round(z / 40) - 1, round(z / 40) + 2)
        ):
            return
        seen.add((round(x / 40), round(z / 40)))
        signs.append([int(i), round(float(t), 4), int(d), 1, name])
        if not graph[i][4] & 16:
            signs.append([int(i), round(float(t), 4), int(-d), 2, name])

    for x, z, label in mk["towns"]:
        if not sh.contains_xy(bounds, x, z):
            continue
        i = tree.nearest(sh.Point(x, z))
        if graph[i][4] & 15 <= 1 or lens[i] < 0.1:
            continue
        t = np.clip((np.array([x, z]) - A[i]) @ unit[i] / lens[i], 0, 1)
        n, u, v, _ = locality(x, z)
        d = 1 if (u - x) * unit[i, 0] + (v - z) * unit[i, 1] > 0 else -1
        town(i, t, d, lb.get(label, label or n))
    mapped = len(seen)
    for i, n in entrances:
        d = reverse(i, n)
        x, z = A[i] if d > 0 else B[i]
        name, u, v, _ = locality(x + 120 * d * unit[i, 0], z + 120 * d * unit[i, 1])
        if math.hypot(u - x, v - z) > 1800:
            continue
        town(i, 0 if d > 0 else 1, d, name)
    islands = []
    for poly in polygonize(rounds):
        if not 35 < poly.area < 42000:
            continue
        p = poly.centroid
        if not p.within(poly):
            continue
        x, z = p.coords[0]
        i = tree.nearest(p)
        distance = poly.boundary.distance(p)
        radius = distance - graph[i][2] / 20 - 0.42
        if radius < 0.7:
            continue
        islands.append([int(i), round(x, 1), round(z, 1), round(radius, 2)])
    benches = [
        [round(x, 1), round(z, 1)]
        for x, z in mk["benches"]
        if sh.contains_xy(border, x, z)
    ]
    paved = []
    for shape in mk["paved"]:
        if not sh.contains_xy(bounds, *shape.centroid.coords[0]):
            continue
        paved.append(
            [[round(x), round(z)] for x, z in list(shape.exterior.coords)[:-1]]
        )
    info = dict(
        cross=list(cross.values()),
        give=sorted(give),
        signs=signs,
        benches=benches,
        islands=islands,
        paved=paved,
    )
    info |= things(paved, border)
    raw = (
        roadFlags + json.dumps(info, ensure_ascii=False, separators=(",", ":")).encode()
    )
    file = gzip.compress(raw, mtime=0)
    print(
        "surfaces",
        Counter(roadFlags[::3]).most_common(5),
        "street details",
        [(k, len(v)) for k, v in info.items()],
    )
    print(
        "mapped town pairs",
        mapped,
        "signs",
        Counter(s[3] for s in signs),
        "size",
        len(file),
    )
    assert len(file) <= 1500000
    (C / "streets.bin").write_bytes(file)
    (D / "streets.bin").write_bytes(file)


if __name__ == "__main__":
    bake()
