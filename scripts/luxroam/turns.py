"""Turn bans for the route guidance, from the OSM extract.

Run after streets.py with the cache Python. Writes `turns` into world.json, a flat list of
[junction, from - junction, to - junction, ...] graph nodes that must not follow each other.
shortcut: bans over a whole via road (2 %) are left out, add them when a wrong turn shows up."""
import gzip
import json
import os
from collections import defaultdict
from pathlib import Path

import numpy as np
import osmium
import pyproj

C = Path(os.environ["C"])
D = Path(__file__).resolve().parents[2] / "pb/lux-roam/data"
PBF = str(C.parent / "zuch-work/lux.osm.pbf")
manifest = json.loads((D / "world.json").read_text())
raw = gzip.decompress(b"".join((D / name).read_bytes() for name in manifest["graph"]))
count, size = np.frombuffer(raw, "<u4", 2)
nodes = np.frombuffer(raw, np.dtype([("x", "<i4"), ("z", "<i4"), ("y", "<u2"), ("l", "u1")]), count, 8)
edges = np.frombuffer(
    raw, np.dtype([("a", "<u4"), ("b", "<u4"), ("w", "u1"), ("v", "u1"), ("f", "u1"), ("rest", "V4")]), size, 8 + 11 * count
)
ways_out = defaultdict(set)
for a, b, f in zip(edges["a"].tolist(), edges["b"].tolist(), edges["f"].tolist()):
    ways_out[a].add(b)
    if not f & 16:
        ways_out[b].add(a)
project = pyproj.Transformer.from_crs(4326, 2169, always_xy=True).transform
index = {(x, z): i for i, (x, z) in enumerate(zip(nodes["x"].tolist(), nodes["z"].tolist()))}

rules = []


class Rules(osmium.SimpleHandler):
    def relation(self, r):
        t = r.tags
        kind = t.get("restriction", "")
        if t.get("type") != "restriction" or not kind.startswith(("no_", "only_")) or "motorcar" in t.get("except", ""):
            return
        via = [m.ref for m in r.members if m.role == "via" and m.type == "n"]
        ends = {role: [m.ref for m in r.members if m.role == role and m.type == "w"] for role in ("from", "to")}
        if len(via) == 1 and ends["from"] and ends["to"]:
            rules.append((kind, via[0], ends["from"], ends["to"]))


Rules().apply_file(PBF)
wanted = {w for _, _, a, b in rules for w in a + b}
shapes = {}


class Shapes(osmium.SimpleHandler):
    def way(self, w):
        if w.id in wanted:
            shapes[w.id] = [(n.ref, n.location.lon, n.location.lat) for n in w.nodes if n.location.valid()]


Shapes().apply_file(PBF, locations=True)


def graph_node(lon, lat):
    x, y = project(lon, lat)
    x, z = round((x - 40000) * 10), round((150000 - y) * 10)
    return next((index[x + i, z + j] for i in (0, -1, 1) for j in (0, -1, 1) if (x + i, z + j) in index), None)


def beside(way, via):
    """The graph nodes next to `via` on a road, and `via` itself."""
    pts = shapes.get(way, [])
    at = [i for i, p in enumerate(pts) if p[0] == via]
    near = {graph_node(*pts[k][1:]) for i in at for k in (i - 1, i + 1) if 0 <= k < len(pts)}
    return (graph_node(*pts[at[0]][1:]) if at else None), near - {None}


banned, lost = set(), 0
for kind, via, sources, targets in rules:
    found = [beside(w, via) for w in sources], [beside(w, via) for w in targets]
    n = next((i for side in found for i, _ in side if i is not None), None)
    start = {p for _, near in found[0] for p in near if n in ways_out[p]}
    goal = {q for _, near in found[1] for q in near if q in ways_out[n]}
    # A road running through the junction does not say which arm is meant.
    unclear = kind != "no_u_turn" and (len(start) > 1 or (len(goal) > 1 and kind.startswith("no_")))
    if n is None or not start or not goal or unclear:
        lost += 1
        continue
    exits = goal if kind.startswith("no_") else ways_out[n] - goal
    back = kind == "no_u_turn" and start & goal
    banned |= {(n, p, q) for p in start for q in exits if (p == q if back else p != q)}
manifest["turns"] = [v for n, p, q in sorted(banned) for v in (n, p - n, q - n)]
(D / "world.json").write_text(json.dumps(manifest, separators=(",", ":"), ensure_ascii=False))
print(len(rules), "rules,", lost, "not on the graph,", len(banned), "banned turns")
