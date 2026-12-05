#!/usr/bin/env python3
"""Wou ass dat? -- the Mapillary part of the location list (real streets, villages, towns, the city).

Panoramax has little street coverage in Luxembourg (its 360s are mostly cycle paths of one photographer); Mapillary has 360
pictures from many people on normal roads. Like curate.py, NOTHING here writes to the repo: the raw cache goes to WOU_WORK,
the picked list + SQL to the private folder WOU_PRIVATE (OneDrive/WouAssDat). The Mapillary client token is read from
WOU_PRIVATE/mapillary.env (MAPILLARY_TOKEN=...), never printed.

  python3 scripts/wou/curate_mly.py harvest   # 1. every 360 picture in Luxembourg (Graph API, adaptive bbox grid, cached)
  python3 scripts/wou/curate_mly.py osm       # 2. all OSM roads/paths of Luxembourg (Overpass mirrors, cached)
  python3 scripts/wou/curate_mly.py select    # 3. walkable street candidates, spread over the communes -> mly_candidates.json
  python3 scripts/wou/curate_mly.py sheets    # 4. contact sheets (+ node scripts/wou/sheets.mjs mly) -> LOOK, list rejects in mly_rejects.txt
  python3 scripts/wou/curate_mly.py export    # 5. SQL for public.wou_locations (source 'mapillary') -> mly_locations.sql
  python3 scripts/wou/curate_mly.py panoramax # 6. tag the Panoramax places with their road type + SQL that retires paths over the cap

Rules (see pb/wou/HANDOFF.md): 360 only, daylight, not older than ~6 years, quality, >= 20 frames and >= 120 m of the same
sequence on each side without a gap, not near a motorway/trunk/tunnel, on a real street (paths/tracks <= ~10 %), spread over
all communes weighted by population.
"""
import json
import math
import os
import random
import shlex
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import curate as base  # noqa: E402  (commune polygons, regions, spatial helpers)

WORK, PRIVATE = base.WORK, base.PRIVATE
GRAPH = "https://graph.mapillary.com"
FIELDS = "id,captured_at,compass_angle,computed_compass_angle,geometry,computed_geometry,sequence,creator,quality_score,camera_type,width,height"
CELL = 0.02                 # degrees; split in four while a cell answers the 2000 cap
MIN_CELL = 0.0025
PAGE = 2000
LUX = ZoneInfo("Europe/Luxembourg")

# --- selection knobs ---
MIN_EACH_WAY = 20           # frames of the same sequence on each side
MIN_WALK_EACH_WAY_M = 120   # ... and at least this far along it
MAX_GAP_M = 35
DAY_HOURS = range(8, 19)
MIN_YEAR = 2020             # "recent": the last ~6 years
MIN_QUALITY = 0.5
MIN_SPACING_M = 350         # between two picks
TARGET = 760                # candidates before the visual review
PATH_SHARE = 0.05           # cycleway / path / footway / track picks (of the target)
ROAD_NEAR_M = 12            # a frame "is on" the nearest OSM way within this distance
POPULATION_EXP = 0.65       # commune quota ~ population ** this (the city still gets ~8 %)
MIN_PER_COMMUNE = 3
STREET = {"primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "unclassified",
          "residential", "living_street", "pedestrian", "service", "road", "busway"}
PATHS = {"track", "path", "cycleway", "footway", "bridleway", "steps"}
MOTOR = {"motorway", "motorway_link", "trunk", "trunk_link"}

# Inhabitants on 1 Jan 2024 (STATEC, rounded): only the quota weights depend on it. Missing communes count 2500.
POPULATION = {
    "Luxembourg": 134700, "Esch-sur-Alzette": 37000, "Differdange": 29600, "Dudelange": 22100, "Pétange": 21200,
    "Sanem": 18500, "Hesperange": 17000, "Bettembourg": 11300, "Schifflange": 11600, "Käerjeng": 11100, "Mamer": 10700,
    "Strassen": 10300, "Ettelbruck": 10100, "Mersch": 10000, "Bertrange": 9300, "Kayl": 9600, "Walferdange": 8600,
    "Junglinster": 8100, "Mondercange": 7400, "Diekirch": 7400, "Wiltz": 7600, "Sandweiler": 4100, "Niederanven": 6700,
    "Steinsel": 5600, "Lorentzweiler": 4300, "Kehlen": 6600, "Steinfort": 5700, "Echternach": 5900, "Grevenmacher": 5000,
    "Remich": 3800, "Mondorf-les-Bains": 5600, "Rumelange": 5700, "Leudelange": 2800, "Roeser": 6000, "Frisange": 4600,
    "Contern": 4300, "Schuttrange": 4500, "Weiler-la-Tour": 2600, "Dippach": 4900, "Garnich": 2400, "Habscht": 4900,
    "Koerich": 2700, "Kopstal": 4200, "Lintgen": 3100, "Colmar-Berg": 2400, "Bissen": 3600, "Helperknapp": 5000,
    "Mertzig": 2300, "Feulen": 2200, "Erpeldange-sur-Sûre": 2700, "Schieren": 2300, "Bettendorf": 2900, "Vianden": 2200,
    "Clervaux": 5500, "Wincrange": 4400, "Troisvierges": 3400, "Weiswampach": 2100, "Parc Hosingen": 3800,
    "Esch-sur-Sûre": 3000, "Lac de la Haute-Sûre": 2000, "Boulaide": 1700, "Rambrouch": 4500, "Groussbus-Wal": 2200, "Winseler": 1400,
    "Préizerdaul": 1800, "Redange/Attert": 3300, "Ell": 1500, "Saeul": 900, "Useldange": 1900, "Vichten": 1600,
    "Beckerich": 2900, "Kiischpelt": 1300, "Goesdorf": 1700, "Bourscheid": 1900, "Tandel": 2400, "Putscheid": 1100,
    "Reisdorf": 1500, "Vallée de l'Ernz": 2700, "Beaufort": 3100, "Berdorf": 2200, "Consdorf": 2200, "Bech": 1300,
    "Rosport-Mompach": 3900, "Waldbillig": 1900, "Larochette": 2400, "Heffingen": 1600, "Nommern": 1500,
    "Fischbach": 1300, "Biwer": 2000, "Betzdorf": 4300, "Flaxweiler": 2300, "Manternach": 2300, "Mertert": 5100,
    "Wormeldange": 3100, "Lenningen": 2100, "Stadtbredimus": 2500, "Bous-Waldbredimus": 3300, "Dalheim": 2400,
    "Schengen": 5300, "Reckange-sur-Mess": 2700,
}

UA = "ian.lu-wou-curate/1 (static site build script)"


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def mly_token():
    path = os.path.join(PRIVATE, "mapillary.env")
    for line in open(path):
        line = line.strip()
        if line.startswith("MAPILLARY_TOKEN="):
            return shlex.split(line.split("=", 1)[1])[0]
    raise SystemExit("MAPILLARY_TOKEN missing in " + path)


def graph(path, params, tries=5):
    q = urllib.parse.urlencode({**params, "access_token": mly_token()})
    url = f"{GRAPH}/{path}?{q}"
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except Exception as e:  # the token is in the URL: never log the URL
            log(f"  graph retry {attempt + 1} {path} {type(e).__name__}: {str(e)[:80]}")
            time.sleep(2 + attempt * 5)
    raise RuntimeError("graph failed: " + path)


def ms_to_iso(ms):
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).astimezone(LUX).isoformat()


# ---------------- 1. harvest ----------------
def slim(f):
    g = (f.get("computed_geometry") or f.get("geometry") or {}).get("coordinates")
    raw = (f.get("geometry") or {}).get("coordinates")
    if not g:
        return None
    ca = f.get("computed_compass_angle")
    if ca is None:
        ca = f.get("compass_angle")
    cr = f.get("creator") or {}
    return {"id": f["id"], "seq": f.get("sequence"), "lon": g[0], "lat": g[1], "rlon": raw[0] if raw else g[0],
            "rlat": raw[1] if raw else g[1], "ca": ca, "t": f.get("captured_at"), "q": f.get("quality_score"),
            "cam": f.get("camera_type"), "w": f.get("width"), "h": f.get("height"), "by": cr.get("username"), "byid": cr.get("id")}


def harvest():
    communes = base.load_communes()
    out_path = os.path.join(WORK, "mly_harvest360.json")
    done_path = os.path.join(WORK, "mly_harvest_done.json")
    items = json.load(open(out_path)) if os.path.exists(out_path) else {}
    done = set(json.load(open(done_path))) if os.path.exists(done_path) else set()
    cells = []
    x = base.LU_BBOX[0]
    while x < base.LU_BBOX[2]:
        y = base.LU_BBOX[1]
        while y < base.LU_BBOX[3]:
            if base.cell_touches_lu(communes, x, y, x + CELL, y + CELL):
                cells.append((round(x, 5), round(y, 5), round(x + CELL, 5), round(y + CELL, 5)))
            y += CELL
        x += CELL
    log("cells", len(cells), "done", len(done))

    def fetch(cell):
        x0, y0, x1, y1 = cell
        try:
            d = graph("images", {"bbox": f"{x0},{y0},{x1},{y1}", "is_pano": "true", "limit": PAGE, "fields": FIELDS}, tries=2)
        except RuntimeError:
            if (x1 - x0) > MIN_CELL / 2:   # the Graph API answers 500 for heavy boxes: ask for four smaller ones
                mx, my = round((x0 + x1) / 2, 6), round((y0 + y1) / 2, 6)
                return cell, None, [(x0, y0, mx, my), (mx, y0, x1, my), (x0, my, mx, y1), (mx, my, x1, y1)]
            log("  giving up on", cell)
            return cell, [], []
        fs = d.get("data", [])
        if len(fs) >= PAGE and (x1 - x0) > MIN_CELL:
            mx, my = round((x0 + x1) / 2, 6), round((y0 + y1) / 2, 6)
            return cell, None, [(x0, y0, mx, my), (mx, y0, x1, my), (x0, my, mx, y1), (mx, my, x1, y1)]
        if len(fs) >= PAGE:
            log("  cap hit at min cell", cell)
        return cell, fs, []

    todo = [c for c in cells if json.dumps(c) not in done]
    calls = 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        while todo:
            batch, todo = todo[:60], todo[60:]
            for cell, fs, split in pool.map(fetch, batch):
                calls += 1
                if split:
                    todo.extend(split)
                    continue
                for f in fs:
                    s = slim(f)
                    if s and base.commune_at(communes, s["lon"], s["lat"]):
                        items[s["id"]] = s
                done.add(json.dumps(list(cell)))
            log(f"calls {calls} todo {len(todo)} images {len(items)}")
            json.dump(items, open(out_path, "w"))
            json.dump(sorted(done), open(done_path, "w"))
    log("harvest done:", len(items), "360 pictures in", len({i["seq"] for i in items.values()}), "sequences by",
        len({i["by"] for i in items.values()}), "people")


FLAT_FIELDS = FIELDS + ",camera_parameters,is_pano"
FLAT_GRID_M = 1000           # one ~500 m box per grid point...
FLAT_SKIP_NEAR_360_M = 600   # ...unless a walkable 360 frame is this close (360s win)
FLAT_HALF_M = 260


def harvest_flat():
    """Flat (phone / dashcam) pictures where Mapillary has no 360: the city centre and many towns. One box per grid point
    (dense places answer the first 2000 only: a sample is enough, the walk window is checked in select)."""
    communes = base.load_communes()
    walk360 = []
    for frames in group_sequences(json.load(open(os.path.join(WORK, "mly_harvest360.json")))).values():
        for run in runs_of(frames):
            walk360 += run[MIN_EACH_WAY:-MIN_EACH_WAY:5]
    near360 = base.SpaceIndex(walk360)
    out_path = os.path.join(WORK, "mly_harvest_flat.json")
    done_path = os.path.join(WORK, "mly_harvest_flat_done.json")
    items = json.load(open(out_path)) if os.path.exists(out_path) else {}
    done = set(json.load(open(done_path))) if os.path.exists(done_path) else set()
    dlat = FLAT_GRID_M / 110540
    points = []
    lat = base.LU_BBOX[1]
    while lat < base.LU_BBOX[3]:
        dlon = FLAT_GRID_M / (111320 * math.cos(math.radians(lat)))
        lon = base.LU_BBOX[0]
        while lon < base.LU_BBOX[2]:
            if base.commune_at(communes, lon, lat) and not near360.any_within(lat, lon, FLAT_SKIP_NEAR_360_M):
                points.append((round(lon, 5), round(lat, 5)))
            lon += dlon
        lat += dlat
    todo = [p for p in points if f"{p[0]},{p[1]}" not in done]
    log("flat grid points", len(points), "to query", len(todo))

    def fetch(p):
        lon, lat = p
        hx, hy = FLAT_HALF_M / (111320 * math.cos(math.radians(lat))), FLAT_HALF_M / 110540
        try:
            d = graph("images", {"bbox": f"{lon - hx:.6f},{lat - hy:.6f},{lon + hx:.6f},{lat + hy:.6f}", "is_pano": "false",
                                 "limit": PAGE, "fields": FLAT_FIELDS}, tries=3)
            return p, d.get("data", [])
        except RuntimeError:
            return p, None

    with ThreadPoolExecutor(max_workers=6) as pool:
        for k in range(0, len(todo), 60):
            for p, fs in pool.map(fetch, todo[k:k + 60]):
                if fs is None:
                    continue
                for f in fs:
                    s = slim(f)
                    if s and not f.get("is_pano") and base.commune_at(communes, s["lon"], s["lat"]):
                        cp = f.get("camera_parameters") or []
                        s["focal"] = cp[0] if cp else None
                        s["flat"] = True
                        items[s["id"]] = s
                done.add(f"{p[0]},{p[1]}")
            log(f"flat {k + 60}/{len(todo)} images {len(items)}")
            json.dump(items, open(out_path, "w"))
            json.dump(sorted(done), open(done_path, "w"))
    log("flat harvest done:", len(items))


def group_sequences(items):
    by_seq = defaultdict(list)
    for it in items.values():
        if it["seq"] and it["t"]:
            by_seq[it["seq"]].append(it)
    for frames in by_seq.values():
        frames.sort(key=lambda f: f["t"])
    return by_seq


# ---------------- 2. OSM roads + paths + places ----------------
# Overpass mirrors time out on a country-wide road query (and were too slow tile by tile on 5 Dec 2026), so this reads
# Geofabrik's daily OpenStreetMap extract as a GeoPackage (plain SQLite: no GIS library needed). Road classes = OSM highway
# values (Geofabrik splits track into track_grade1..5).
GEOFABRIK = "https://download.geofabrik.de/europe/luxembourg/luxembourg-latest-free.gpkg.zip"


def gpkg_points(blob):
    """GeoPackage geometry blob -> list of (lon, lat) for a (Multi)LineString or a Point."""
    import struct
    if blob[:2] != b"GP":
        return []
    flags = blob[3]
    env = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get((flags >> 1) & 7, 0)
    wkb = blob[8 + env:]

    def read(off):
        bo = "<" if wkb[off] == 1 else ">"
        typ = struct.unpack_from(bo + "I", wkb, off + 1)[0] % 1000
        off += 5
        if typ == 1:
            x, y = struct.unpack_from(bo + "dd", wkb, off)
            return [(x, y)], off + 16
        if typ == 2:
            n = struct.unpack_from(bo + "I", wkb, off)[0]
            pts = [struct.unpack_from(bo + "dd", wkb, off + 4 + 16 * i) for i in range(n)]
            return pts, off + 4 + 16 * n
        if typ == 5:
            n = struct.unpack_from(bo + "I", wkb, off)[0]
            off += 4
            out = []
            for _ in range(n):
                pts, off = read(off)
                out += pts
            return out, off
        return [], len(wkb)
    return read(0)[0]


def osm():
    import sqlite3
    import zipfile
    gdir = os.path.join(WORK, "geofabrik")
    os.makedirs(gdir, exist_ok=True)
    gpkg = os.path.join(gdir, "luxembourg.gpkg")
    if not os.path.exists(gpkg) or time.time() - os.path.getmtime(gpkg) > 30 * 86400:
        zpath = os.path.join(gdir, "lu.gpkg.zip")
        urllib.request.urlretrieve(GEOFABRIK, zpath)
        with zipfile.ZipFile(zpath) as z:
            z.extract("luxembourg.gpkg", gdir)
    db = sqlite3.connect(gpkg)
    ways = []
    for geom, fclass, tunnel, name in db.execute("select geom, fclass, tunnel, name from gis_osm_roads_free"):
        hw = "track" if fclass.startswith("track") else fclass
        pts = gpkg_points(geom)
        if len(pts) >= 2:
            ways.append({"hw": hw, "tunnel": tunnel == "T", "name": name, "g": [(round(x, 6), round(y, 6)) for x, y in pts]})
    places = []
    for geom, fclass, name, pop in db.execute("select geom, fclass, name, population from gis_osm_places_free"):
        pts = gpkg_points(geom)
        if pts:
            places.append({"kind": fclass, "name": name, "pop": pop or 0, "lon": pts[0][0], "lat": pts[0][1]})
    json.dump(ways, open(os.path.join(WORK, "osm_highways.json"), "w"))
    json.dump(places, open(os.path.join(WORK, "osm_places.json"), "w"))
    log("osm:", len(ways), "ways", Counter(w["hw"] for w in ways).most_common(14), "places", Counter(p["kind"] for p in places))


class RoadIndex:
    """Grid index of OSM way segments in local metres: which road (class) is next to a point."""
    CELL = 0.002

    def __init__(self, ways):
        self.ways = ways
        self.grid = defaultdict(list)
        for wi, w in enumerate(ways):
            g = w["g"]
            for a, b in zip(g, g[1:]):
                for gx in range(int(min(a[0], b[0]) / self.CELL), int(max(a[0], b[0]) / self.CELL) + 1):
                    for gy in range(int(min(a[1], b[1]) / self.CELL), int(max(a[1], b[1]) / self.CELL) + 1):
                        self.grid[(gx, gy)].append((a, b, wi))

    def near(self, lon, lat, metres):
        """[(distance, way)] of the ways within `metres`, nearest first (one entry per way)."""
        kx, ky = 111320 * math.cos(math.radians(lat)), 110540
        best = {}
        cx, cy = int(lon / self.CELL), int(lat / self.CELL)
        for gx in range(cx - 1, cx + 2):
            for gy in range(cy - 1, cy + 2):
                for a, b, wi in self.grid.get((gx, gy), ()):
                    ax, ay = (a[0] - lon) * kx, (a[1] - lat) * ky
                    bx, by = (b[0] - lon) * kx, (b[1] - lat) * ky
                    dx, dy = bx - ax, by - ay
                    t = 0 if dx == dy == 0 else max(0, min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
                    d = math.hypot(ax + t * dx, ay + t * dy)
                    if d <= metres and d < best.get(wi, 1e9):
                        best[wi] = d
        return sorted(((d, self.ways[wi]) for wi, d in best.items()), key=lambda x: x[0])


def road_of(roads, lon, lat):
    """The road a frame stands on: the nearest street within ROAD_NEAR_M wins over a footway/cycleway next to it (pavements
    and cycle lanes are mapped as their own ways in Luxembourg); else the nearest path; else 'none'."""
    near = roads.near(lon, lat, ROAD_NEAR_M)
    street = next(((d, w) for d, w in near if w["hw"] in STREET or w["hw"] in MOTOR), None)
    path = next(((d, w) for d, w in near if w["hw"] not in STREET and w["hw"] not in MOTOR), None)
    # on a separate cycle path / footway next to the road (the path is clearly nearer and the road > 6 m away): a path
    if street and path and street[0] > 6 and path[0] + 3 < street[0]:
        return path[1]["hw"], path[1].get("name"), path[0]
    if street:
        return street[1]["hw"], street[1].get("name"), street[0]
    for d, w in near:
        if d <= 8:
            return w["hw"], w.get("name"), d
    return "none", None, None


class PlaceIndex:
    """Village / town / suburb / city points: how far a frame is from a built-up centre."""

    def __init__(self, places):
        self.pts = [p for p in places if p["kind"] in ("national_capital", "city", "town", "suburb", "village", "hamlet")]

    def nearest(self, lon, lat):
        best = (1e9, None)
        for p in self.pts:
            if abs(p["lon"] - lon) > 0.05 or abs(p["lat"] - lat) > 0.035:
                continue
            d = base.haversine(lat, lon, p["lat"], p["lon"])
            if d < best[0]:
                best = (d, p)
        return best


def runs_of(frames, each_way=MIN_EACH_WAY):
    """Split a time-ordered sequence where it jumps (> MAX_GAP_M or > 60 s): only unbroken runs are walkable."""
    out, cur = [], [frames[0]]
    for a, b in zip(frames, frames[1:]):
        gap = base.haversine(a["lat"], a["lon"], b["lat"], b["lon"])
        if gap > MAX_GAP_M or (b["t"] or 0) - (a["t"] or 0) > 60000:
            out.append(cur)
            cur = []
        cur.append(b)
    out.append(cur)
    return [r for r in out if len(r) > 2 * each_way]


def year_weight(year):
    return 1.0 if year >= 2022 else 0.85 if year >= MIN_YEAR else 0.55 if year >= 2017 else 0.3


ROAD_WEIGHT = {"primary": 1.0, "secondary": 1.0, "tertiary": 1.0, "residential": 1.0, "living_street": 1.0,
               "pedestrian": 0.95, "unclassified": 0.85, "primary_link": 0.7, "secondary_link": 0.7, "tertiary_link": 0.7,
               "busway": 0.7, "road": 0.7, "service": 0.55, "none": 0.25}


def load_panoramax_kept():
    """The Panoramax places that are in the game (candidates.json minus rejects.txt, as exported on 5 Dec 2026)."""
    path = os.path.join(PRIVATE, "candidates.json")
    if not os.path.exists(path):
        return []
    picked = json.load(open(path))
    rejects = set()
    rej = os.path.join(PRIVATE, "rejects.txt")
    if os.path.exists(rej):
        for line in open(rej):
            line = line.split("#")[0].strip()
            if line:
                rejects.add(int(line))
    return [c for i, c in enumerate(picked) if i not in rejects]


def load_ways():
    path = os.path.join(WORK, "osm_highways.json")
    if not os.path.exists(path):
        raise SystemExit("run `curate_mly.py osm` first")
    return json.load(open(path))


# ---------------- 3. select ----------------
FLAT_EACH_WAY = 10           # inside the harvested box sample; the Worker walks the whole sequence
FLAT_WALK_EACH_WAY_M = 50
FLAT_WEIGHT = 0.45           # a flat picture only where no 360 is (the score multiplier keeps 360s first anyway)
MIN_SPACING_FLAT_M = 500


def flat_ok(f):
    """A usable flat picture: a landscape perspective camera with a normal lens, sharp enough (phones, dashcams)."""
    w, h, focal = f.get("w") or 0, f.get("h") or 0, f.get("focal")
    if f.get("cam") not in ("perspective", None) or w < 1600 or w < 1.2 * h:
        return False
    if focal is None:
        return True
    fov = 2 * math.degrees(math.atan(0.5 / focal)) if focal > 0 else 0
    return 50 <= fov <= 110


def make_candidates(by_seq, is360, ctx, rnd):
    each_way = MIN_EACH_WAY if is360 else FLAT_EACH_WAY
    walk_m = MIN_WALK_EACH_WAY_M if is360 else FLAT_WALK_EACH_WAY_M
    min_q = MIN_QUALITY if is360 else 0.6
    out = []
    for seq, frames in by_seq.items():
        for run in runs_of(frames, each_way):
            cum = [0.0]
            for a, b in zip(run, run[1:]):
                cum.append(cum[-1] + base.haversine(a["lat"], a["lon"], b["lat"], b["lon"]))
            for i in range(each_way, len(run) - each_way, 3):
                back, fwd = cum[i], cum[-1] - cum[i]
                if back < walk_m or fwd < walk_m:
                    continue
                f = run[i]
                local = datetime.fromtimestamp(f["t"] / 1000, tz=timezone.utc).astimezone(LUX)
                if local.hour not in DAY_HOURS or f["ca"] is None:
                    continue
                if (f["q"] is not None and f["q"] < min_q) or (not is360 and (f["q"] is None or not flat_ok(f))):
                    continue
                if not is360 and local.year < MIN_YEAR - 2:
                    continue
                if ctx["motor"].near(f["lon"], f["lat"], base.MOTORWAY_BUFFER_M) or ctx["tunnels"].near(f["lon"], f["lat"], base.TUNNEL_BUFFER_M):
                    continue
                c = base.commune_at(ctx["communes"], f["lon"], f["lat"])
                if not c:
                    continue
                road, road_name, _ = road_of(ctx["roads"], f["lon"], f["lat"])
                if road in MOTOR:
                    continue
                pd, place = ctx["places"].nearest(f["lon"], f["lat"])
                built = 1.0 if pd < 600 else 0.7 if pd < 1200 else 0.45   # villages and towns first
                path_like = road in PATHS or road == "none"
                score = ((0.3 if path_like else ROAD_WEIGHT.get(road, 0.6)) * year_weight(local.year)
                         * (f["q"] if f["q"] is not None else 0.6) * built * (1 if is360 else FLAT_WEIGHT))
                out.append({**f, "is360": is360, "dt": local.isoformat(), "year": local.year, "commune": c["name"],
                            "canton": c["canton"], "region": c["region"], "road": road, "road_name": road_name, "path": path_like,
                            "place": place["name"] if place else None, "place_kind": place["kind"] if place else None,
                            "place_m": round(pd), "walk_back": round(back), "walk_fwd": round(fwd),
                            "score": round(score * (0.9 + 0.2 * rnd.random()), 4)})
    return out


def select():
    rnd = random.Random(20261205)
    communes = base.load_communes()
    by_name = {c["name"]: c for c in communes}
    ways = load_ways()
    ctx = {"communes": communes, "roads": RoadIndex([w for w in ways if not w["tunnel"]]),
           "motor": base.SegIndex([w for w in ways if w["hw"] in MOTOR]), "tunnels": base.SegIndex([w for w in ways if w["tunnel"]]),
           "places": PlaceIndex(json.load(open(os.path.join(WORK, "osm_places.json"))))}
    items = json.load(open(os.path.join(WORK, "mly_harvest360.json")))
    full = {k: it for k, it in items.items()
            if not (it["w"] and it["h"] and it["w"] != 2 * it["h"])}   # a cropped panorama: the viewer wants a full 2:1 sphere
    seq360 = group_sequences(full)
    log("360 sequences", len(seq360), "frames", sum(len(v) for v in seq360.values()))
    c360 = make_candidates(seq360, True, ctx, rnd)
    flat_path = os.path.join(WORK, "mly_harvest_flat.json")
    cflat = make_candidates(group_sequences(json.load(open(flat_path))), False, ctx, rnd) if os.path.exists(flat_path) else []
    for name, cands in (("360", c360), ("flat", cflat)):
        log(name, "candidates", len(cands), "in", len({c["commune"] for c in cands}), "communes",
            Counter(c["road"] for c in cands).most_common(8))

    # commune quotas ~ population ** POPULATION_EXP, at least MIN_PER_COMMUNE
    weight = {c["name"]: POPULATION.get(c["name"], 2500) ** POPULATION_EXP for c in communes}
    total_w = sum(weight.values())
    quota = {n: max(MIN_PER_COMMUNE, round(TARGET * w / total_w)) for n, w in weight.items()}
    kept_pmx = load_panoramax_kept()
    index = base.SpaceIndex([])
    pmx_index = base.SpaceIndex([p for p in kept_pmx])
    by_com = defaultdict(list)
    picked, per_com, per_creator, n_path = [], Counter(), Counter(), 0
    path_cap = round(PATH_SHARE * TARGET)
    spacing = MIN_SPACING_M

    def dense(com):
        """The city and the big towns: places closer together (short streets, big quota)."""
        pop = POPULATION.get(com, 0)
        return 0.45 if pop >= 100000 else 0.7 if pop >= 15000 else 1.0

    def try_take(com, cap):
        nonlocal n_path
        lst = by_com[com]
        for k, c in enumerate(lst):
            if c["path"] and n_path >= path_cap:
                continue
            if index.any_within(c["lat"], c["lon"], spacing * dense(com)) or pmx_index.any_within(c["lat"], c["lon"], 150):
                continue
            # the same photographer again in this commune: only if clearly better than the rest
            fair = max(3, quota.get(com, MIN_PER_COMMUNE) // 4)
            if per_creator[(com, c["by"])] >= fair and any(o["by"] != c["by"] and per_creator[(com, o["by"])] < fair for o in lst[k + 1:k + 60]):
                continue
            del lst[k]
            picked.append(c)
            index.add(c)
            per_com[com] += 1
            per_creator[(com, c["by"])] += 1
            n_path += c["path"]
            return True
        return False

    def fill(cands, cap_factors):
        by_com.clear()
        for c in cands:
            by_com[c["commune"]].append(c)
        for lst in by_com.values():
            lst.sort(key=lambda c: -c["score"])
        for cap_factor in cap_factors:
            progress = True
            while progress and len(picked) < TARGET:
                progress = False
                for com in sorted(by_com, key=lambda n: (per_com[n] / quota.get(n, MIN_PER_COMMUNE), n)):
                    if per_com[com] >= quota.get(com, MIN_PER_COMMUNE) * cap_factor:
                        continue
                    if try_take(com, cap_factor):
                        progress = True
                    if len(picked) >= TARGET:
                        break

    fill(c360, (1.0, 1.6, 2.4))            # 360s first: up to the quota, then a bit over it where there are many
    n360 = len(picked)
    spacing = MIN_SPACING_FLAT_M
    fill(cflat, (1.0, 1.6))             # flat pictures only fill the communes that are still short
    log("picked", n360, "x 360 +", len(picked) - n360, "flat")
    picked.sort(key=lambda c: (c["region"], c["commune"], -c["score"]))
    missing = sorted(set(by_name) - set(per_com))
    log("picked", len(picked), "regions", Counter(p["region"] for p in picked), "communes", len(per_com), "missing", missing)
    log("roads", Counter(p["road"] for p in picked).most_common(), "paths", n_path, "creators", len({p["by"] for p in picked}))
    log("stad share", round(per_com["Luxembourg"] / max(1, len(picked)), 3), "years", sorted(Counter(p["year"] for p in picked).items()))
    json.dump(picked, open(os.path.join(PRIVATE, "mly_candidates.json"), "w"), indent=0)


# ---------------- 4. contact sheets ----------------
SHEET_DIR = "mly_sheets"


def sheets():
    picked = json.load(open(os.path.join(PRIVATE, "mly_candidates.json")))
    tdir = os.path.join(WORK, "mly_thumbs")
    os.makedirs(tdir, exist_ok=True)

    def thumb(c):
        path = os.path.join(tdir, c["id"] + ".jpg")
        if os.path.exists(path):
            return
        try:
            url = graph(c["id"], {"fields": "thumb_1024_url"}).get("thumb_1024_url")
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r, open(path, "wb") as out:
                out.write(r.read())
        except Exception as e:
            log("thumb failed", c["id"], type(e).__name__)

    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(thumb, picked))
    sdir = os.path.join(PRIVATE, SHEET_DIR)
    os.makedirs(sdir, exist_ok=True)
    for f in os.listdir(sdir):
        if f.startswith("sheet-"):
            os.remove(os.path.join(sdir, f))
    per = 24
    for s in range(0, len(picked), per):
        cells = []
        for k, c in enumerate(picked[s:s + per]):
            path = os.path.join(tdir, c["id"] + ".jpg")
            cells.append(f'<figure><img src="file://{path}"><figcaption><b>{s + k}</b> {"360" if c.get("is360", True) else "FLAT"} {c["commune"]} · {c["road"]} · '
                         f'{c["year"]} · {c["by"]}</figcaption></figure>')
        html = ("<!doctype html><meta charset=utf-8><style>body{margin:0;background:#222;color:#fff;font:14px sans-serif;"
                "display:grid;grid-template-columns:repeat(4,480px);gap:6px;padding:6px;width:1950px}figure{margin:0}"
                "img{width:480px;height:240px;object-fit:cover;display:block}b{color:#ff0;font-size:18px}</style>" + "".join(cells))
        open(os.path.join(sdir, f"sheet-{s // per:02d}.html"), "w").write(html)
    log("sheets in", sdir, "-> WOU_SHEETS=mly_sheets node scripts/wou/sheets.mjs")


# ---------------- 5. export ----------------
def read_numbers(name):
    out = set()
    path = os.path.join(PRIVATE, name)
    if os.path.exists(path):
        for line in open(path):
            line = line.split("#")[0].strip()
            if line:
                out.update(int(x) for x in line.replace(",", " ").split())
    return out


def daily_ok(c):
    """A recognisable-but-fair daily place: a real street in a village/town (not a field road), recent, good picture."""
    return (c.get("is360", True) and c["road"] in {"primary", "secondary", "tertiary", "residential", "living_street", "pedestrian", "unclassified"}
            and c["place_m"] < 900 and c["year"] >= MIN_YEAR and (c["q"] or 0) >= 0.7)


def export():
    picked = json.load(open(os.path.join(PRIVATE, "mly_candidates.json")))
    rejects = read_numbers("mly_rejects.txt")
    not_daily = read_numbers("mly_not_daily.txt")
    keep = [(i, c) for i, c in enumerate(picked) if i not in rejects]
    rows = []
    for i, c in keep:
        rows.append("(" + ",".join([
            f"md5('mapillary:' || {base.sql_str(c['id'])})::uuid", f"md5('mapillary-seq:' || {base.sql_str(c['seq'])})::uuid",
            "'https://www.mapillary.com'", f"{c['lat']:.7f}", f"{c['lon']:.7f}", str(int(round(c["ca"] or 0)) % 360), "true" if c.get("is360", True) else "false", "true",
            base.sql_str(c["commune"]), base.sql_str(c["region"]), base.sql_str(c["by"]), "'CC-BY-SA-4.0'",
            base.sql_str(c["dt"]) + "::timestamptz", "'mapillary'", base.sql_str(c["id"]), base.sql_str(c["seq"]),
            base.sql_str(c["road"]), "true" if daily_ok(c) and i not in not_daily else "false",
            "null" if c["q"] is None else f"{c['q']:.3f}",
        ]) + ")")
    sql = ("-- generated by scripts/wou/curate_mly.py export (PRIVATE: never commit this file)\n"
           "insert into public.wou_locations (image_id, collection_id, instance, lat, lon, heading, is360, can_move, commune, region,"
           " author, license, captured_at, source, ext_id, ext_seq, road, daily_ok, quality)\nvalues\n"
           + ",\n".join(rows) + "\non conflict do nothing;\n")
    out = os.path.join(PRIVATE, "mly_locations.sql")
    open(out, "w").write(sql)
    kept = [c for _, c in keep]
    log("export:", len(kept), "Mapillary places (", len(rejects), "rejected ) ->", out)
    log("regions", Counter(c["region"] for c in kept), "communes", len({c["commune"] for c in kept}))
    log("daily_ok", sum(1 for i, c in keep if daily_ok(c) and i not in not_daily), "paths", sum(c["path"] for c in kept))


# ---------------- 6. Panoramax: road type + retire paths over the cap ----------------
def panoramax():
    """Tags the Panoramax places with the road next to them and writes SQL that sets active = false for the
    path/track/forest ones beyond the cap (never deletes: rounds reference them). Cap = MAX_PATH_SHARE of all active places."""
    max_share = float(os.environ.get("WOU_MAX_PATH_SHARE", "0.10"))
    ways = load_ways()
    roads = RoadIndex([w for w in ways if not w["tunnel"]])
    kept = load_panoramax_kept()
    n_mly = len(json.load(open(os.path.join(PRIVATE, "mly_candidates.json")))) - len(read_numbers("mly_rejects.txt"))
    n_mly_path = sum(c["path"] for i, c in enumerate(json.load(open(os.path.join(PRIVATE, "mly_candidates.json"))))
                     if i not in read_numbers("mly_rejects.txt"))
    tagged = []
    for c in kept:
        road, name, _ = road_of(roads, c["lon"], c["lat"])
        tagged.append({**c, "road": road, "path": road in PATHS or road == "none"})
    pmx_paths = [c for c in tagged if c["path"]]
    streets = len(tagged) - len(pmx_paths)
    # keep k paths so that (n_mly_path + k) <= share * (n_mly + streets + k)
    k = 0
    while k < len(pmx_paths) and (n_mly_path + k + 1) <= max_share * (n_mly + streets + k + 1):
        k += 1
    rnd = random.Random(7)
    order = sorted(pmx_paths, key=lambda c: (not c.get("is360"), rnd.random()))   # keep 360s first
    keep_ids = {c["id"] for c in order[:k]}
    retire = [c for c in pmx_paths if c["id"] not in keep_ids]
    lines = ["-- generated by scripts/wou/curate_mly.py panoramax (PRIVATE: never commit this file)"]
    for c in tagged:
        lines.append(f"update public.wou_locations set road = {base.sql_str(c['road'])} where image_id = {base.sql_str(c['id'])}::uuid;")
    if retire:
        ids = ",".join(base.sql_str(c["id"]) + "::uuid" for c in retire)
        lines.append(f"update public.wou_locations set active = false where source = 'panoramax' and image_id in ({ids});")
    out = os.path.join(PRIVATE, "pmx_roads.sql")
    open(out, "w").write("\n".join(lines) + "\n")
    log("panoramax:", len(tagged), "places", Counter(c["road"] for c in tagged).most_common(), "->", out)
    log(f"paths {len(pmx_paths)}: keep {k}, retire {len(retire)} (Mapillary paths {n_mly_path} of {n_mly})")
    log("active after:", n_mly + streets + k, "path share", round((n_mly_path + k) / max(1, n_mly + streets + k), 3))


if __name__ == "__main__":
    os.makedirs(WORK, exist_ok=True)
    cmds = {"harvest": harvest, "flat": harvest_flat, "osm": osm, "select": select, "sheets": sheets, "export": export, "panoramax": panoramax}
    if len(sys.argv) != 2 or sys.argv[1] not in cmds:
        raise SystemExit(__doc__)
    cmds[sys.argv[1]]()
