#!/usr/bin/env python3
"""OSM extracts (q.json aeroway, q2.json surroundings; ODbL) -> pb/findel/data/site.json in the game frame.

Frame: origin = middle of the runway, x along the runway towards the north-east (24 end), z to the right of that (south-east), metres.
Usage: bake_site.py <folder with q.json and q2.json>
"""
import json, math, sys
from pathlib import Path

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "pb/findel/data/site.json"
AERO_KEEP = {"runway", "taxiway", "apron", "terminal", "hangar", "tower", "jet_bridge", "helipad", "stopway", "parking_position",
             "holding_position", "gate", "windsock", "aerodrome"}
NEAR = 3600  # surroundings further out than this are left to the painted horizon

def load(name):
    return json.loads((SRC / name).read_text())["elements"]

aero = load("q.json")
runway = next(e for e in aero if e["tags"].get("aeroway") == "runway")["geometry"]
lat0, lon0 = (runway[0]["lat"] + runway[-1]["lat"]) / 2, (runway[0]["lon"] + runway[-1]["lon"]) / 2
KX, KY = 111320 * math.cos(math.radians(lat0)), 111132
east = lambda p: ((p["lon"] - lon0) * KX, (p["lat"] - lat0) * KY)
a, b = sorted((east(runway[0]), east(runway[-1])))
length = math.dist(a, b)
ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length

def xz(p):
    e, n = east(p)
    return [round(e * ux + n * uy, 1), round(e * uy - n * ux, 1)]

def item(e, keys):
    tags = {k: e["tags"][k] for k in keys if k in e["tags"]}
    return {**tags, "p": [xz(p) for p in e["geometry"]] if "geometry" in e else [xz(e)]}

out = {"source": "© OpenStreetMap contributors, ODbL", "lat0": lat0, "lon0": lon0, "heading": round(math.degrees(math.atan2(ux, uy)) % 360, 2),
       "runwayLength": round(length, 1), "runwayWidth": 60, "aero": {}, "buildings": [], "roads": [], "land": [], "rail": []}
for e in aero:
    kind = e["tags"].get("aeroway")
    if kind in AERO_KEEP:
        out["aero"].setdefault(kind, []).append(item(e, ("ref", "name", "width", "surface")))
for e in load("q2.json"):
    t, geometry = e["tags"], [xz(p) for p in e.get("geometry", [])]
    if not geometry or min(math.hypot(*p) for p in geometry) > NEAR:
        continue
    if "building" in t:
        out["buildings"].append(item(e, ("building", "building:levels", "height", "name")))
    elif "highway" in t:
        out["roads"].append(item(e, ("highway", "name", "ref", "bridge", "tunnel", "lanes")))
    elif "railway" in t:
        out["rail"].append(item(e, ("railway", "bridge", "tunnel")))
    else:
        out["land"].append({"k": t.get("natural") or t.get("landuse"), "p": geometry})
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
print(OUT, OUT.stat().st_size, {k: len(v) for k, v in out.items() if isinstance(v, list)}, {k: len(v) for k, v in out["aero"].items()})
