"""Luxembourgish and long names for the place search, from the OSM extract.

Run after anchors.py with the cache Python. Writes `alias` {other name: listed name}
and replaces the coordinate suffix of repeated names by the nearest town."""
import json
import os
import re
from pathlib import Path

import osmium
import pyproj

C = Path(os.environ["C"])
D = Path(__file__).resolve().parents[2] / "pb/lux-roam/data/world.json"
TOWNS = """Luxembourg|Esch-sur-Alzette|Differdange|Dudelange|Ettelbruck|Diekirch|Wiltz|Echternach
Grevenmacher|Remich|Mersch|Clervaux|Vianden|Redange|Steinfort|Junglinster|Larochette|Bettembourg""".replace("\n", "|").split("|")
project = pyproj.Transformer.from_crs(4326, 2169, always_xy=True).transform
KINDS = {"city", "town", "village", "hamlet", "suburb", "quarter", "neighbourhood", "municipality"}
manifest = json.loads(D.read_text())
places = manifest["places"]
spots = []


class Names(osmium.SimpleHandler):
    def node(self, n):
        t = n.tags
        if t.get("place") in KINDS and t.get("name"):
            x, y = project(n.location.lon, n.location.lat)
            names = {t.get(k) for k in ("name:lb", "official_name", "alt_name", "name:de", "name:fr")}
            spots.append((t["name"], x - 40000, 150000 - y, names))


Names().apply_file(str(C.parent / "zuch-work/lux.osm.pbf"), locations=True)
where = {}
for name, x, z, _ in spots:
    where.setdefault(name, (x, z))
rename = {}
for key in places:
    m = re.fullmatch(r"(.+) \((\d+), (\d+)\)", key)
    if m:
        x, z = int(m[2]) * 1000, int(m[3]) * 1000
        town = min(TOWNS, key=lambda t: (where[t][0] - x) ** 2 + (where[t][1] - z) ** 2)
        new = f"{m[1]} (bei {town})"
        assert new not in places and new not in rename.values(), new
        rename[key] = new
for field in ("places", "starts"):
    manifest[field] = {rename.get(k, k): v for k, v in manifest[field].items()}
alias = {}
for name, x, z, names in spots:
    if name not in manifest["places"] or where[name] != (x, z):
        continue
    for a in names - {None, name}:
        for part in re.split(r"\s*;\s*", a):
            if part and part not in manifest["places"]:
                alias.setdefault(part, name)
alias.update({"Stad Lëtzebuerg": "Luxembourg", "Findel Fluchhafen": "Findel"})
# The better-known namesake gets its town too, or "Fischbach" alone leads to the wrong one.
twins = {}
for new in rename.values():
    name = new.split(" (bei ")[0]
    x, z = where[name]
    town = min(TOWNS, key=lambda t: (where[t][0] - x) ** 2 + (where[t][1] - z) ** 2)
    full = f"{name} (bei {'Niederanven' if name == 'Hostert' else town})"
    if full not in manifest["places"]:
        twins[name] = full
for field in ("places", "starts"):
    manifest[field] = {twins.get(k, k): v for k, v in manifest[field].items()}
manifest["alias"] = {k: twins.get(v, v) for k, v in sorted(alias.items())}
D.write_text(json.dumps(manifest, separators=(",", ":"), ensure_ascii=False))
print(len(rename), "renamed", len(alias), "aliases", list(alias.items())[:8], list(rename.values()))
