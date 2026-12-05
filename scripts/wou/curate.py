#!/usr/bin/env python3
"""Wou ass dat? -- builds the curated location list from Panoramax (open street-level imagery, CC BY-SA 4.0, no key).

The list NEVER goes into the repo (the repo is public, and a public list of image ids + coordinates would let anyone look the
answer up): every output lands in a private folder and is loaded straight into Supabase (table public.wou_locations, closed
to the API). Only this script lives in the repo.

  python3 scripts/wou/curate.py harvest   # 1. every 360 picture inside Luxembourg (adaptive grid, cached)
  python3 scripts/wou/curate.py flat      # 1b. flat (non-360) sequences where no 360 exists (grid of small boxes)
  python3 scripts/wou/curate.py osm       # 2. motorway / trunk / tunnel geometry from Overpass (several mirrors)
  python3 scripts/wou/curate.py select    # 3. pick candidates: 360, long sequence, daylight, not on a motorway, spread out
  python3 scripts/wou/curate.py sheets    # 4. contact sheets of the candidate thumbnails (+ node scripts/wou/sheets.mjs) -> LOOK, list rejects
  python3 scripts/wou/curate.py export    # 5. SQL for public.wou_locations (minus rejects) -> run with supabase db query

Folders: WOU_WORK (raw cache, default ~/Library/Caches/wou-work) and WOU_PRIVATE (outputs + rejects.txt, default
~/Library/CloudStorage/OneDrive-Mulheims/WouAssDat). Commune polygons: data.public.lu "Limites administratives" (communes4326).
"""
import json
import math
import os
import random
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter, defaultdict

WORK = os.environ.get("WOU_WORK", os.path.expanduser("~/Library/Caches/wou-work"))
PRIVATE = os.environ.get("WOU_PRIVATE", os.path.expanduser("~/Library/CloudStorage/OneDrive-Mulheims/WouAssDat"))
API = "https://api.panoramax.xyz/api"
COMMUNES_URL = ("https://download.data.public.lu/resources/limites-administratives-du-grand-duche-de-luxembourg/"
                "20231123-101528/communes4326.geojson")
LU_BBOX = (5.72, 49.44, 6.54, 50.19)
PAGE_LIMIT = 1000
MIN_CELL = 0.01
UA = "ian.lu-wou-curate/1 (static site build script)"

# --- selection knobs ---
MIN_EACH_WAY = 20            # frames of the same sequence before AND after the start frame (walkable)
MAX_STEP_M = 35              # no gap between neighbouring frames above this inside the walkable window
DAY_HOURS = range(8, 19)     # local capture hour
MOTORWAY_BUFFER_M = 60
TUNNEL_BUFFER_M = 25
MIN_SPACING_360_M = 450      # between two picked 360 start frames (360s are rare: Pivertd & co. cover ~26 communes)
MIN_SPACING_FLAT_M = 1000    # a flat frame keeps this far from every other pick
FLAT_GRID_M = 1400           # flat harvest: one small box per grid point...
FLAT_SKIP_NEAR_360_M = 900   # ...unless a walkable 360 is this close
FLAT_EACH_WAY = 15
TARGET = 440                 # candidates before the visual review (rejects come off)
PER_COMMUNE_CAP_360 = 12
PER_COMMUNE_CAP = 16

# Luxembourgish regions by commune (the rest is Guttland). Names as in communes4326.geojson.
REGION_OF = {}
for c in ["Luxembourg"]:
    REGION_OF[c] = "stad"
for c in ["Esch-sur-Alzette", "Differdange", "Dudelange", "Pétange", "Sanem", "Schifflange", "Kayl", "Rumelange",
          "Bettembourg", "Mondercange", "Käerjeng"]:
    REGION_OF[c] = "minett"
for c in ["Beaufort", "Bech", "Berdorf", "Consdorf", "Echternach", "Rosport-Mompach", "Waldbillig", "Larochette",
          "Heffingen", "Nommern", "Fischbach", "Vallée de l'Ernz", "Reisdorf"]:
    REGION_OF[c] = "mellerdall"
for c in ["Bous-Waldbredimus", "Dalheim", "Lenningen", "Mondorf-les-Bains", "Remich", "Schengen", "Stadtbredimus",
          "Grevenmacher", "Mertert", "Wormeldange", "Flaxweiler"]:
    REGION_OF[c] = "musel"
OESLING_CANTONS = {"Clervaux", "Wiltz", "Vianden"}
OESLING_EXTRA = {"Bourscheid", "Putscheid", "Tandel", "Kiischpelt", "Goesdorf"}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def get_json(url, tries=4, timeout=120, data=None):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.load(r)
        except Exception as e:  # network hiccups: retry with a pause, then give up loudly
            log("  retry", attempt + 1, url[:120], e)
            time.sleep(3 + attempt * 4)
    raise RuntimeError("failed: " + url)


def haversine(lat1, lon1, lat2, lon2):
    r = 6371008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


# ---------------- communes ----------------
def load_communes():
    path = os.path.join(WORK, "communes4326.geojson")
    if not os.path.exists(path):
        urllib.request.urlretrieve(COMMUNES_URL, path)
    gj = json.load(open(path))
    out = []
    for f in gj["features"]:
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        xs = [c[0] for p in polys for c in p[0]]
        ys = [c[1] for p in polys for c in p[0]]
        name, canton = f["properties"]["COMMUNE"], f["properties"]["CANTON"]
        out.append({"name": name, "canton": canton, "polys": polys, "bbox": (min(xs), min(ys), max(xs), max(ys)),
                    "region": region_for(name, canton)})
    return out


def region_for(name, canton):
    if name in REGION_OF:
        return REGION_OF[name]
    if canton in OESLING_CANTONS or name in OESLING_EXTRA:
        return "eislek"
    return "guttland"


def point_in_ring(x, y, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def commune_at(communes, lon, lat):
    for c in communes:
        b = c["bbox"]
        if not (b[0] <= lon <= b[2] and b[1] <= lat <= b[3]):
            continue
        for p in c["polys"]:
            if point_in_ring(lon, lat, p[0]) and not any(point_in_ring(lon, lat, h) for h in p[1:]):
                return c
    return None


def cell_touches_lu(communes, x0, y0, x1, y1):
    return any(not (c["bbox"][2] < x0 or c["bbox"][0] > x1 or c["bbox"][3] < y0 or c["bbox"][1] > y1) for c in communes)


# ---------------- 1. harvest ----------------
def slim(f):
    p = f["properties"]
    links = {l["rel"]: l for l in f.get("links", [])}
    def nb(rel):
        l = links.get(rel)
        if not l or "id" not in l:
            return None
        g = l.get("geometry") or {}
        return {"id": l["id"], "c": g.get("coordinates")}
    via = links.get("via", {}).get("href") or ""
    io = p.get("pers:interior_orientation", {})
    return {
        "id": f["id"], "col": f["collection"], "lon": f["geometry"]["coordinates"][0], "lat": f["geometry"]["coordinates"][1],
        "dt": p.get("datetimetz") or p.get("datetime"), "az": p.get("view:azimuth"), "fov": io.get("field_of_view"),
        "dims": io.get("sensor_array_dimensions"), "rank": p.get("geovisio:rank_in_collection"),
        "prev": nb("prev"), "next": nb("next"), "producers": [x.get("name") for x in f.get("providers", []) if x.get("name")],
        "instance": via.rstrip("/"), "sd": f["assets"].get("sd", {}).get("href"), "thumb": f["assets"].get("thumb", {}).get("href"),
        "license": p.get("license"), "size": p.get("original_file:size"),
    }


def harvest():
    communes = load_communes()
    out_path = os.path.join(WORK, "harvest360.json")
    items = {}
    stack = []
    step = 0.1
    x = LU_BBOX[0]
    while x < LU_BBOX[2]:
        y = LU_BBOX[1]
        while y < LU_BBOX[3]:
            stack.append((x, y, x + step, y + step))
            y += step
        x += step
    calls = 0
    while stack:
        x0, y0, x1, y1 = stack.pop()
        if not cell_touches_lu(communes, x0, y0, x1, y1):
            continue
        q = urllib.parse.urlencode({"bbox": f"{x0:.5f},{y0:.5f},{x1:.5f},{y1:.5f}", "limit": PAGE_LIMIT, "filter": "field_of_view=360"})
        d = get_json(f"{API}/search?{q}")
        calls += 1
        fs = d.get("features", [])
        if len(fs) >= PAGE_LIMIT and (x1 - x0) > MIN_CELL:
            mx, my = (x0 + x1) / 2, (y0 + y1) / 2
            stack += [(x0, y0, mx, my), (mx, y0, x1, my), (x0, my, mx, y1), (mx, my, x1, y1)]
            continue
        n_in = 0
        for f in fs:
            lon, lat = f["geometry"]["coordinates"]
            if commune_at(communes, lon, lat) is None:
                continue
            items[f["id"]] = slim(f)
            n_in += 1
        log(f"cell {x0:.3f},{y0:.3f} {x1 - x0:.3f}: {len(fs)} ({n_in} in LU) total {len(items)} calls {calls}")
        time.sleep(0.2)
    json.dump(list(items.values()), open(out_path, "w"))
    log("harvest done:", len(items), "->", out_path)


def harvest_flat():
    """Flat sequences (phones, dashcams) on a grid of small boxes, only where no walkable 360 is near (those win)."""
    communes = load_communes()
    walk360 = walkable(json.load(open(os.path.join(WORK, "harvest360.json"))), MIN_EACH_WAY)
    out_path = os.path.join(WORK, "harvest_flat.json")
    items = json.load(open(out_path)) if os.path.exists(out_path) else {}
    done_path = os.path.join(WORK, "harvest_flat_done.json")
    done = set(json.load(open(done_path))) if os.path.exists(done_path) else set()
    dlat = FLAT_GRID_M / 110540
    offset = float(os.environ.get("WOU_FLAT_OFFSET", "0"))   # 0.5 = a second pass on the gaps of the first grid
    lat = LU_BBOX[1] + dlat * offset
    points = []
    while lat < LU_BBOX[3]:
        dlon = FLAT_GRID_M / (111320 * math.cos(math.radians(lat)))
        lon = LU_BBOX[0] + dlon * offset
        while lon < LU_BBOX[2]:
            if commune_at(communes, lon, lat):
                points.append((lon, lat))
            lon += dlon
        lat += dlat
    near = SpaceIndex(walk360)
    todo = [p for p in points if f"{p[0]:.4f},{p[1]:.4f}" not in done and not near.any_within(p[1], p[0], FLAT_SKIP_NEAR_360_M)]
    log("flat grid points", len(points), "to query", len(todo))
    hx, hy = 0.0065, 0.0042
    for k, (lon, lat) in enumerate(todo):
        q = urllib.parse.urlencode({"bbox": f"{lon - hx:.5f},{lat - hy:.5f},{lon + hx:.5f},{lat + hy:.5f}", "limit": PAGE_LIMIT, "filter": "field_of_view<360"})
        try:
            d = get_json(f"{API}/search?{q}")
        except RuntimeError as e:
            log("skip", e)
            continue
        n = 0
        for f in d.get("features", []):
            s_ = slim(f)
            if commune_at(communes, s_["lon"], s_["lat"]):
                items[s_["id"]] = s_
                n += 1
        done.add(f"{lon:.4f},{lat:.4f}")
        if k % 20 == 0:
            log(f"flat {k}/{len(todo)}: +{n} total {len(items)}")
            json.dump(items, open(out_path, "w"))
            json.dump(sorted(done), open(done_path, "w"))
        time.sleep(0.15)
    json.dump(items, open(out_path, "w"))
    json.dump(sorted(done), open(done_path, "w"))
    log("flat harvest done:", len(items))


class SpaceIndex:
    CELL = 0.01

    def __init__(self, pts):
        self.grid = defaultdict(list)
        for p in pts:
            self.add(p)

    def add(self, p):
        self.grid[(int(p["lon"] / self.CELL), int(p["lat"] / self.CELL))].append(p)

    def any_within(self, lat, lon, metres):
        cx, cy = int(lon / self.CELL), int(lat / self.CELL)
        r = int(metres / 700) + 1
        for gx in range(cx - r, cx + r + 1):
            for gy in range(cy - r, cy + r + 1):
                for p in self.grid.get((gx, gy), ()):
                    if haversine(lat, lon, p["lat"], p["lon"]) < metres:
                        return True
        return False


def walkable(items, each_way):
    """Frames with `each_way` frames of the same sequence on both sides, no hole, no jump, and some distance walked."""
    by_col = defaultdict(list)
    for it in items:
        if it["rank"] is not None:
            by_col[it["col"]].append(it)
    out = []
    for fs in by_col.values():
        fs.sort(key=lambda f: f["rank"])
        ranks = [f["rank"] for f in fs]
        for i, f in enumerate(fs):
            if i < each_way or i + each_way >= len(fs):
                continue
            if ranks[i + each_way] - ranks[i - each_way] != 2 * each_way:
                continue
            window = fs[i - each_way:i + each_way + 1]
            steps = [haversine(a["lat"], a["lon"], b["lat"], b["lon"]) for a, b in zip(window, window[1:])]
            if max(steps) > MAX_STEP_M or sum(steps) < 60:
                continue
            out.append({**f, "walk_m": round(sum(steps)), "_window": window})
    return out


# ---------------- 2. OSM motorways / trunks / tunnels ----------------
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter",
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
OSM_QUERY = """[out:json][timeout:180];
area["ISO3166-1"="LU"][admin_level=2]->.lu;
(
  way["highway"~"^(motorway|motorway_link|trunk|trunk_link)$"](area.lu);
  way["highway"]["tunnel"](area.lu);
);
out tags geom;"""


def osm():
    out_path = os.path.join(WORK, "osm_roads.json")
    data = urllib.parse.urlencode({"data": OSM_QUERY}).encode()
    for url in OVERPASS:
        try:
            d = get_json(url, tries=2, timeout=240, data=data)
            ways = [{"hw": w["tags"].get("highway"), "tunnel": w["tags"].get("tunnel") not in (None, "no"),
                     "g": [(p["lon"], p["lat"]) for p in w.get("geometry", [])]} for w in d.get("elements", []) if w.get("type") == "way"]
            if not ways:
                raise RuntimeError("empty answer")
            json.dump(ways, open(out_path, "w"))
            log("osm:", len(ways), "ways from", url)
            return
        except Exception as e:
            log("overpass mirror failed:", url, e)
    raise SystemExit("every Overpass mirror failed -- try again later")


class SegIndex:
    """Grid index of line segments in local metres for 'distance to the nearest motorway' queries."""
    CELL = 0.005

    def __init__(self, ways):
        self.grid = defaultdict(list)
        for w in ways:
            g = w["g"]
            for a, b in zip(g, g[1:]):
                for gx in range(int(min(a[0], b[0]) / self.CELL) - 1, int(max(a[0], b[0]) / self.CELL) + 2):
                    for gy in range(int(min(a[1], b[1]) / self.CELL) - 1, int(max(a[1], b[1]) / self.CELL) + 2):
                        self.grid[(gx, gy)].append((a, b))

    def near(self, lon, lat, metres):
        kx = 111320 * math.cos(math.radians(lat))
        ky = 110540
        best = 1e9
        cx, cy = int(lon / self.CELL), int(lat / self.CELL)
        for gx in range(cx - 2, cx + 3):
            for gy in range(cy - 2, cy + 3):
                for a, b in self.grid.get((gx, gy), ()):
                    ax, ay = (a[0] - lon) * kx, (a[1] - lat) * ky
                    bx, by = (b[0] - lon) * kx, (b[1] - lat) * ky
                    dx, dy = bx - ax, by - ay
                    t = 0 if dx == dy == 0 else max(0, min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
                    best = min(best, math.hypot(ax + t * dx, ay + t * dy))
        return best <= metres


# ---------------- 3. select ----------------
def local_hour(dt):
    try:
        return int(dt[11:13])
    except (TypeError, ValueError):
        return -1


def flat_ok(f):
    dims = f.get("dims") or []
    fov = f.get("fov")
    return len(dims) == 2 and dims[0] >= 1920 and dims[0] > dims[1] * 1.2 and fov is not None and 60 <= fov <= 125


def select():
    rnd = random.Random(20261205)
    communes = load_communes()
    ways = json.load(open(os.path.join(WORK, "osm_roads.json")))
    motor = SegIndex([w for w in ways if w["hw"] in ("motorway", "motorway_link", "trunk", "trunk_link")])
    tunnels = SegIndex([w for w in ways if w["tunnel"]])

    def candidates(items, each_way, is360):
        out = []
        for f in walkable(items, each_way):
            window = f.pop("_window")
            if local_hour(f["dt"]) not in DAY_HOURS or f["az"] is None or not f["sd"] or not f["instance"]:
                continue
            if not is360 and not flat_ok(f):
                continue
            if motor.near(f["lon"], f["lat"], MOTORWAY_BUFFER_M) or tunnels.near(f["lon"], f["lat"], TUNNEL_BUFFER_M):
                continue
            if sum(motor.near(w["lon"], w["lat"], MOTORWAY_BUFFER_M) for w in window[::5]) > 1:
                continue
            c = commune_at(communes, f["lon"], f["lat"])
            if c:
                out.append({**f, "is360": is360, "commune": c["name"], "canton": c["canton"], "region": c["region"]})
        return out

    c360 = candidates(json.load(open(os.path.join(WORK, "harvest360.json"))), MIN_EACH_WAY, True)
    flat_path = os.path.join(WORK, "harvest_flat.json")
    cflat = candidates(list(json.load(open(flat_path)).values()), FLAT_EACH_WAY, False) if os.path.exists(flat_path) else []
    log("candidates: 360", len(c360), "in", len({c["commune"] for c in c360}), "communes; flat", len(cflat), "in", len({c["commune"] for c in cflat}), "communes")
    picked, per_com = [], Counter()
    index = SpaceIndex([])

    def take(cands, spacing, cap):
        by_com = defaultdict(list)
        for c in cands:
            by_com[c["commune"]].append(c)
        for lst in by_com.values():
            rnd.shuffle(lst)
            lst.sort(key=lambda c: -int((c["dt"] or "0000")[:4]))  # newer first, random inside a year
        progress = True
        while progress and len(picked) < TARGET:
            progress = False
            for com in sorted(by_com, key=lambda k: (per_com[k], k)):
                if per_com[com] >= cap:
                    continue
                lst = by_com[com]
                while lst:
                    c = lst.pop(0)
                    if not index.any_within(c["lat"], c["lon"], spacing):
                        picked.append(c)
                        index.add(c)
                        per_com[com] += 1
                        progress = True
                        break
                if len(picked) >= TARGET:
                    break

    take(c360, MIN_SPACING_360_M, PER_COMMUNE_CAP_360)
    n360 = len(picked)
    take(cflat, MIN_SPACING_FLAT_M, PER_COMMUNE_CAP)
    log("picked", len(picked), f"({n360} x 360)", "regions", Counter(p["region"] for p in picked), "communes", len(per_com))
    json.dump(picked, open(os.path.join(PRIVATE, "candidates.json"), "w"), indent=0)


# ---------------- 4. contact sheets ----------------
def sheets():
    picked = json.load(open(os.path.join(PRIVATE, "candidates.json")))
    tdir = os.path.join(WORK, "thumbs")
    os.makedirs(tdir, exist_ok=True)
    for i, c in enumerate(picked):
        path = os.path.join(tdir, c["id"] + ".jpg")
        if os.path.exists(path):
            continue
        try:
            req = urllib.request.Request(c["thumb"], headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r, open(path, "wb") as out:
                out.write(r.read())
        except Exception as e:
            log("thumb failed", c["id"], e)
        if i % 25 == 0:
            log("thumbs", i, "/", len(picked))
    # sheets of 24 (4 x 6), numbered: the number is the index in candidates.json. HTML pages, rendered to JPEG by
    # scripts/wou/sheets.mjs (headless browser; no ImageMagick needed)
    sdir = os.path.join(PRIVATE, "sheets")
    os.makedirs(sdir, exist_ok=True)
    per = 24
    for s in range(0, len(picked), per):
        cells = []
        for k, c in enumerate(picked[s:s + per]):
            path = os.path.join(tdir, c["id"] + ".jpg")
            kind = "360" if c.get("is360") else "flat"
            cells.append(f'<figure><img src="file://{path}"><figcaption><b>{s + k}</b> {kind} {c["commune"]} {c["dt"][:7]}</figcaption></figure>')
        html = ("<!doctype html><meta charset=utf-8><style>body{margin:0;background:#222;color:#fff;font:14px sans-serif;"
                "display:grid;grid-template-columns:repeat(4,480px);gap:6px;padding:6px;width:1950px}figure{margin:0}"
                "img{width:480px;height:240px;object-fit:cover;display:block}b{color:#ff0;font-size:18px}</style>" + "".join(cells))
        open(os.path.join(sdir, f"sheet-{s // per:02d}.html"), "w").write(html)
    log("sheets in", sdir)


# ---------------- 5. export ----------------
def sql_str(v):
    return "null" if v is None else "'" + str(v).replace("'", "''") + "'"


def export():
    picked = json.load(open(os.path.join(PRIVATE, "candidates.json")))
    rej_path = os.path.join(PRIVATE, "rejects.txt")
    rejects = set()
    if os.path.exists(rej_path):
        for line in open(rej_path):
            line = line.split("#")[0].strip()
            if line:
                rejects.add(int(line))
    keep = [c for i, c in enumerate(picked) if i not in rejects]
    rows = []
    for c in keep:
        author = ", ".join(dict.fromkeys(p for p in c["producers"] if p))
        rows.append("(" + ",".join([
            sql_str(c["id"]) + "::uuid", sql_str(c["col"]) + "::uuid", sql_str(c["instance"]),
            f"{c['lat']:.7f}", f"{c['lon']:.7f}", str(int(c["az"] or 0)), "true" if c.get("is360") else "false", "true",
            sql_str(c["commune"]), sql_str(c["region"]), sql_str(author), sql_str(c["license"] or "CC-BY-SA-4.0"),
            sql_str(c["dt"]) + "::timestamptz",
        ]) + ")")
    sql = ("-- generated by scripts/wou/curate.py export (PRIVATE: never commit this file)\n"
           "insert into public.wou_locations (image_id, collection_id, instance, lat, lon, heading, is360, can_move, commune, region, author, license, captured_at)\nvalues\n"
           + ",\n".join(rows) + "\non conflict (image_id) do nothing;\n")
    out = os.path.join(PRIVATE, "wou_locations.sql")
    open(out, "w").write(sql)
    log("export:", len(keep), "locations (", len(rejects), "rejected ) ->", out)
    log("regions", Counter(c["region"] for c in keep))


if __name__ == "__main__":
    os.makedirs(WORK, exist_ok=True)
    os.makedirs(PRIVATE, exist_ok=True)
    cmds = {"harvest": harvest, "flat": harvest_flat, "osm": osm, "select": select, "sheets": sheets, "export": export}
    if len(sys.argv) != 2 or sys.argv[1] not in cmds:
        raise SystemExit(__doc__)
    cmds[sys.argv[1]]()
