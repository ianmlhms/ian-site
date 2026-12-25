#!/usr/bin/env python3
"""LiDAR + OpenStreetMap -> pb/findel/data/world.bin, world.json, world-land.webp, world-far.webp (all painted, no photo pixels).

Usage: bake_world.py <work folder>     with lidar/ (bake_fetch.py) and osm/q.json, q2.json, q3.json, q4.json next to each other
  q3 = service roads, car parks, water, golf; q4 = every building of the wider area. Needs numpy scipy opencv shapely pillow pyproj.
Game frame and the flat airfield (y = 0): DESIGN.md section 3. Heights are relative to the runway surface at the same x.
"""
import collections, json, math, struct, sys, zlib
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, label, map_coordinates, maximum_filter
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

WORK = Path(sys.argv[1]); DATA = Path(__file__).resolve().parents[2] / "pb/findel/data"
SITE = json.loads((DATA / "site.json").read_text()); AERO = SITE["aero"]
ORIGIN = json.loads((WORK / "lidar/origin.json").read_text())
rng = np.random.default_rng(2412)

NEAR_N, NEAR_STEP = 513, 16          # height nodes around the airport: +-4096 m
FAR_N, FAR_STEP = 257, 120           # to the horizon: +-15360 m
LAND_N = 2048                        # painted land: 4 m a pixel near, 30 m far
FOREST_MIN_M2 = 4500
MAX_BUILDINGS, MAX_TREES = 3900, 3400

# ---- frame ----
KX, KY = 111320 * math.cos(math.radians(SITE["lat0"])), 111132
H = math.radians(SITE["heading"]); UX, UY = math.sin(H), math.cos(H)
TO_LU = Transformer.from_crs(4326, 2169, always_xy=True)
def xz(p):
    e, n = (p["lon"] - SITE["lon0"]) * KX, (p["lat"] - SITE["lat0"]) * KY
    return e * UX + n * UY, e * UY - n * UX
GRIDS = {}
def lidar(kind, x, z, order=1):
    name = kind.split("_")[0]; half, cell = {"mid": (8400, 4), "far": (15000, 24)}[name]
    if kind not in GRIDS:
        a = np.load(WORK / f"lidar/{kind}.npy"); bad = a < -1000
        if bad.any(): a = a[tuple(distance_transform_edt(bad, return_distances=False, return_indices=True))]
        GRIDS[kind] = a
    x, z = np.asarray(x, float), np.asarray(z, float)
    e, n = TO_LU.transform(SITE["lon0"] + (x * UX + z * UY) / KX, SITE["lat0"] + (x * UY - z * UX) / KY)
    return map_coordinates(GRIDS[kind], [(ORIGIN["n0"] + half - n) / cell - .5, (e - (ORIGIN["e0"] - half)) / cell - .5], order=order, mode="nearest")
xs = np.arange(-2000, 2001, 20.); profile = gaussian_filter1d(lidar("mid_dtm", xs, xs * 0), 5, mode="nearest")
ref = lambda x: np.interp(x, xs, profile)
smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))

def osm(name): return json.loads((WORK / "osm" / name).read_text())["elements"]
def lines(e): return [xz(p) for p in e["geometry"]]
def rings(shape):
    if shape.is_empty: return []
    return [shape] if shape.geom_type == "Polygon" else [g for g in getattr(shape, "geoms", []) if g.geom_type == "Polygon"]
def fix(points):
    p = Polygon(points) if len(points) > 3 else Polygon()
    return p if p.is_valid else p.buffer(0)
r1 = lambda v: round(float(v), 1)
def pack(shape, tol=.15):
    """polygon(s) -> [[outer, hole, ...], ...] as flat decimetre lists"""
    out = []
    for g in rings(shape.simplify(tol)):
        if g.area > 4: out.append([[int(round(v * 10)) for p in list(r.coords)[:-1] for v in p] for r in (g.exterior, *g.interiors)])
    return out

q3 = osm("q3.json")
fence = fix(AERO["aerodrome"][0]["p"])
buildings_near = [fix(b["p"]) for b in SITE["buildings"]]

# ---- ground ----
def raster(polys, x0, z0, step, w, h, value=1, img=None, width=None):
    img = np.zeros((h, w), np.uint8) if img is None else img
    for p in polys:
        pts = np.int32(np.round((np.asarray(p, float) - (x0, z0)) / step * 16))
        if width: cv2.polylines(img, [pts], False, value, width, cv2.LINE_AA, 4)
        else: cv2.fillPoly(img, [pts], value, cv2.LINE_AA, 4)
    return img
PX = 4; L0 = -4096
gx, gz = np.meshgrid(L0 + (np.arange(LAND_N) + .5) * PX, L0 + (np.arange(LAND_N) + .5) * PX)
ground = lidar("mid_dtm", gx, gz) - ref(gx)
inside = raster([list(g.exterior.coords) for g in rings(fence.buffer(4))], L0, L0, PX, LAND_N, LAND_N) > 0
core = raster([list(g.exterior.coords) for g in rings(fence.buffer(-45))], L0, L0, PX, LAND_N, LAND_N) > 0
offset = np.where(core, ground, 0); idx = distance_transform_edt(~core, return_distances=False, return_indices=True)
offset = gaussian_filter(offset[tuple(idx)], 8)      # what the flattening took away, carried on outside and faded
dist = distance_transform_edt(~inside) * PX
sky = box(300, -664, 640, -584)      # a hole in the ground when the LiDAR flew, a long building today
pit = raster([list(sky.exterior.coords)], L0, L0, PX, LAND_N, LAND_N) > 0
terminal_side = (gx > 285) & (gx < 900) & (gz < -520)
blend = np.where(terminal_side, smooth((dist - 2) / 16), smooth((dist - 4) / 52))
flat = (ground - offset * np.exp(-dist / 320)) * blend
flat[pit] = 0
flat = np.where(pit & (gz < -625), np.minimum(9.5, (-(gz + 625)) * .4), flat)
flat = np.where(inside, 0, flat)

# ---- forest from the tree heights of the LiDAR ----
canopy = np.clip(lidar("mid_dsm", gx, gz, 0) - lidar("mid_dtm", gx, gz), 0, 45)
built = raster([list(g.exterior.coords) for b in buildings_near for g in rings(b.buffer(4))], L0, L0, PX, LAND_N, LAND_N) > 0
roads_mask = np.zeros((LAND_N, LAND_N), np.uint8)
raster([lines(e) for e in osm("q2.json") if "highway" in e["tags"]], L0, L0, PX, LAND_N, LAND_N, 1, roads_mask, 6)
trees_raw = np.where(built, 0, canopy)
cover = gaussian_filter((trees_raw > 5).astype(np.float32), 3.2)
def big(mask, m2):
    lab, n = label(mask); sizes = np.bincount(lab.ravel()); sizes[0] = 0
    return (sizes * PX * PX > m2)[lab]
clear = distance_transform_edt(~(inside | (roads_mask > 0))) * PX > 14
forest = big((cover > .5) & clear, FOREST_MIN_M2)
top = gaussian_filter(np.where(forest, np.clip(trees_raw, 8, 30), 0), 5) / np.maximum(gaussian_filter(forest.astype(np.float32), 5), .05)
soft = smooth((gaussian_filter(forest.astype(np.float32), 1.6) - .25) / .5)

def nodes(img, n, step, x0):
    ij = ((np.arange(n) * step + x0) - L0) / PX - .5
    return map_coordinates(img, np.meshgrid(ij, ij, indexing="ij"), order=1, mode="nearest")
near_h = nodes(gaussian_filter(flat, 1.0), NEAR_N, NEAR_STEP, L0)
near_in = nodes(gaussian_filter(inside.astype(np.float32), .5), NEAR_N, NEAR_STEP, L0) > .5
near_h[near_in] = 0
near_c = nodes(np.where(forest, top * .92, 0), NEAR_N, NEAR_STEP, L0) * (nodes(soft, NEAR_N, NEAR_STEP, L0) > .5)
near_c[near_in] = 0

fx = (np.arange(FAR_N) - (FAR_N - 1) / 2) * FAR_STEP; FX, FZ = np.meshgrid(fx, fx)
far_fine = np.meshgrid(np.arange(1024) * 30. - 15345, np.arange(1024) * 30. - 15345)
fd = lidar("far_dtm", *far_fine); fc = np.clip(lidar("far_dsm", *far_fine, 0) - fd, 0, 40)
far_forest = gaussian_filter((fc > 6).astype(np.float32), 1.6) > .5
far_rel = gaussian_filter(fd, 1.5) - ref(far_fine[0])
ij = (fx + 15345) / 30.
far_h = map_coordinates(far_rel, np.meshgrid(ij, ij, indexing="ij"), order=1, mode="nearest")
far_c = map_coordinates(gaussian_filter(far_forest * 17., 1.), np.meshgrid(ij, ij, indexing="ij"), order=1, mode="nearest")

# ---- buildings ----
STYLE = dict(house=0, flats=1, office=2, hall=3, small=4)
HERO = {"Terminal A", "Terminal B", "Passerelle", "Cargolux Maintenance", "Luxair Hangar"}      # built by hand in world/heroes
hero_shapes = [fix(b["p"]) for b in SITE["buildings"] if b.get("name") in HERO] + [box(300, -664, 640, -584), box(1455, -702, 1800, -296)] + [fix(t["p"]) for t in AERO["tower"]]
candidates = []
for e in osm("q4.json"):
    if len(e.get("geometry", [])) < 4: continue
    p = fix(lines(e)); t = e["tags"]
    if p.area < 26 or p.geom_type != "Polygon" or t["building"] in ("roof", "ruins"): continue
    c = p.representative_point(); d = math.hypot(max(0, abs(c.x) - 2000), c.y)
    if any(p.intersection(h).area > .3 * p.area for h in hero_shapes): continue
    candidates.append((p, t, c, d))
PXS = np.array([(-3, -3), (3, -3), (0, 0), (-3, 3), (3, 3)])
near_built, seen = [], []
for p, t, c, d in candidates:
    pts = np.array([c.coords[0]]) if p.area < 70 else np.array([q.coords[0] for q in (c, p.centroid, *[Point(p.exterior.interpolate(f, True)).buffer(.1).centroid for f in ()]) if p.contains(q)])
    b = p.bounds; gridx, gridz = np.meshgrid(np.linspace(b[0], b[2], 7), np.linspace(b[1], b[3], 7))
    keep = [(x, z) for x, z in zip(gridx.ravel(), gridz.ravel()) if p.contains(Point(x, z))] or list(map(tuple, pts))
    kx, kz = np.array(keep).T
    top_h = float(np.percentile(lidar("mid_dsm", kx, kz, 0), 62) - np.percentile(lidar("mid_dtm", kx, kz), 40))
    levels = float(t["building:levels"]) if t.get("building:levels", "").replace(".", "").isdigit() else 0
    h = top_h if 2.6 < top_h < 130 else (levels * 3.2 or 6.5)
    weight = p.area ** .5 * h / (d + 420) ** (1.65)
    seen.append((weight, p, t, c, d, h))
seen.sort(key=lambda s: -s[0])
houses, blocks = [], []
for weight, p, t, c, d, h in seen[:MAX_BUILDINGS]:
    kind = t["building"]; rect = p.minimum_rotated_rectangle; rc = list(rect.exterior.coords)
    a, b = np.subtract(rc[1], rc[0]), np.subtract(rc[2], rc[1]); w, dd = np.hypot(*a), np.hypot(*b); ang = math.atan2(a[1], a[0])
    if dd > w: w, dd, ang = dd, w, math.atan2(b[1], b[0])
    fill = p.area / max(1, rect.area); m = rect.centroid
    works = kind in ("warehouse", "industrial", "hangar", "farm_auxiliary", "service", "garages", "shed", "garage") or (p.area > 2600 and h < 13 and kind not in ("office", "apartments", "retail"))
    office = kind in ("office", "commercial", "hotel", "hospital", "public", "school", "retail", "university") or (p.area > 420 and not works) or h > 17
    style = STYLE["hall"] if works and p.area > 90 else STYLE["small"] if p.area < 60 or works else STYLE["office"] if office else STYLE["flats"] if h > 11.5 or p.area > 330 else STYLE["house"]
    if style in (0, 1, 4) or fill > .93 or d > 2600:
        k = math.sqrt(max(.6, fill)) if fill < .85 else 1
        houses.append([int(round(v)) for v in (m.x * 4, m.y * 4, w * k * 10, dd * k * 10, ang * 5000, h * 10, style)])
    else:
        blocks.append([style, r1(h), pack(p, .7)[0][0]])
house_shapes = [s[1] for s in seen[:MAX_BUILDINGS]]
print("buildings", len(houses), len(blocks), collections.Counter(h[6] for h in houses))

# ---- single trees: tops in the LiDAR outside the forest, plus the seam of the forest around the airfield ----
roof = np.zeros((LAND_N, LAND_N), np.uint8)
raster([list(s.exterior.coords) for s in house_shapes], L0, L0, PX, LAND_N, LAND_N, 1, roof); raster([list(s.exterior.coords) for h in hero_shapes for s in rings(h)], L0, L0, PX, LAND_N, LAND_N, 1, roof)
roof = cv2.dilate(roof, np.ones((3, 3), np.uint8)) > 0
free = ~(forest | roof | inside | built | (roads_mask > 0))
peak = (canopy == maximum_filter(canopy + rng.random(canopy.shape) * .01 * 0, 3)) & (canopy > 4.5) & (canopy < 32) & free
jj, ii = np.nonzero(peak); tx, tz, th = gx[jj, ii], gz[jj, ii], canopy[jj, ii]
edge = forest & (distance_transform_edt(forest) * PX < 7); ej, ei = np.nonzero(edge)
cand = [(x, z, h, 0) for x, z, h in zip(tx, tz, th)] + [(gx[j, i], gz[j, i], max(9, canopy[j, i]), 1) for j, i in zip(ej, ei)]
def tree_weight(x, z, seam):
    d = math.hypot(max(0, abs(x - 100) - 1900), max(0, abs(z + 150) - 450))
    return (.55 if seam else 1) / (d + 180) * (0 if seam and d > 1500 else 1)
order = sorted(range(len(cand)), key=lambda k: -tree_weight(cand[k][0], cand[k][1], cand[k][3]) * (.55 + .9 * rng.random()))
trees, taken = [], set()
for k in order:
    x, z, h, seam = cand[k]; x += rng.uniform(-1.8, 1.8); z += rng.uniform(-1.8, 1.8); s = 11 if seam else 8
    key = (int(x // s), int(z // s))
    if key in taken: continue
    taken.add(key); r = np.clip(h * rng.uniform(.3, .42), 2, 7.5)
    trees.append([int(x * 4), int(z * 4), int(h * 10), int(r * 10), int(rng.integers(0, 256)) | (256 if rng.random() < .2 else 0)])
    if len(trees) >= MAX_TREES: break
print("trees", len(trees), "of", len(cand))

# ---- painted land ----
C = lambda *v: np.array(v, np.float32)
MEADOW = [C(122, 158, 70), C(134, 166, 76), C(112, 148, 66), C(146, 170, 84), C(128, 152, 74)]
CROPS = [C(150, 168, 78), C(104, 146, 66), C(168, 172, 96), C(190, 182, 110), C(212, 198, 74), C(152, 128, 96), C(118, 160, 84), C(138, 166, 80)]
FOREST, TOWN, TRADE, WATER, SCRUB = C(62, 98, 46), C(140, 162, 98), C(164, 160, 146), C(82, 122, 142), C(118, 140, 72)
def noise(n, cells, octaves=4):
    out = np.zeros((n, n), np.float32); amp = 1
    for o in range(octaves):
        k = cells * 2 ** o + 3; out += amp * cv2.resize(rng.random((k, k)).astype(np.float32) - .5, (n, n), interpolation=cv2.INTER_CUBIC); amp *= .5
    return out
def plots(n, px, x0):
    """long narrow plots in blocks that each have their own direction, like the real parcels here"""
    X, Z = np.meshgrid(x0 + (np.arange(n) + .5) * px, x0 + (np.arange(n) + .5) * px)
    X = X + noise(n, 10) * 60; Z = Z + noise(n, 10) * 60
    size = 720; side = int(n * px / size) + 3; sites = [((i + rng.uniform(.1, .9)) * size + x0 - size, (j + rng.uniform(.1, .9)) * size + x0 - size) for i in range(side) for j in range(side)]
    from scipy.spatial import cKDTree
    block = cKDTree(sites).query(np.stack([X.ravel(), Z.ravel()], 1).astype(np.float32), workers=4)[1].reshape(n, n)
    ang = rng.uniform(0, math.pi, len(sites))[block]; wide = rng.uniform(70, 150, len(sites))[block]; long = rng.uniform(220, 460, len(sites))[block]
    u, v = X * np.cos(ang) + Z * np.sin(ang), -X * np.sin(ang) + Z * np.cos(ang)
    a = np.floor(u / wide); b = np.floor(v / long + (a % 3) * .31); key = (block * 7349 + a.astype(int) * 911 + b.astype(int) * 3571) % 65521
    return key, u, np.minimum(np.abs(u / wide - np.round(u / wide)) * wide, 99)
def field_colours(key, u, edge, px, crops=.5):
    table = np.array([(CROPS[int(rng.integers(len(CROPS)))] if rng.random() < crops else MEADOW[int(rng.integers(len(MEADOW)))]) * rng.uniform(.94, 1.06) for _ in range(65521)], np.float32)
    img = table[key]
    if px < 8: img = img * (1 + .035 * np.sign(np.sin(u / 9.))[..., None] * (img[..., :1] > 140)); img = np.where((edge < 3)[..., None], img * .9, img)
    return img
key, u, edge_d = plots(LAND_N, PX, L0); land = field_colours(key, u, edge_d, PX, .42)
def paint(polys, colour, img=land, jitter=.05, feather=.7, x0=L0, px=PX, n=LAND_N):
    m = np.zeros((n, n), np.uint8); raster(polys, x0, x0, px, n, n, 255, m); a = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), feather)[..., None]
    img[:] = img * (1 - a) + (colour if callable(colour) is False else colour()) * a
for l in SITE["land"]:
    k = l["k"]; a = abs(Polygon(l["p"]).area) if len(l["p"]) > 3 else 0
    if k == "meadow": paint([l["p"]], MEADOW[int(rng.integers(5))] * rng.uniform(.95, 1.05))
    elif k == "farmland": paint([l["p"]], CROPS[int(rng.integers(len(CROPS)))] * rng.uniform(.95, 1.05))
    elif k in ("scrub", "grassland"): paint([l["p"]], SCRUB)
# clearings and road corridors inside the forest are rough grass, not fields
edge_w = smooth((gaussian_filter(cv2.resize(forest.astype(np.float32), (512, 512), interpolation=cv2.INTER_AREA), 5) - .5) / .2); land += (SCRUB - land) * cv2.resize(edge_w, (LAND_N, LAND_N))[..., None]
town = gaussian_filter((raster([list(s.exterior.coords) for s in house_shapes], L0, L0, PX, LAND_N, LAND_N) > 0).astype(np.float32), 9)
a = smooth((town - .05) / .1)[..., None]; garden = TOWN * (1 + .16 * noise(LAND_N, 500, 2)[..., None]); land = land * (1 - a) + garden * a
for l in SITE["land"]:
    if l["k"] in ("commercial", "industrial"): paint([l["p"]], TRADE)
for e in q3:
    t = e["tags"]
    if "geometry" not in e: continue
    if t.get("natural") == "water": paint([lines(e)], WATER)
    elif t.get("leisure") == "golf_course": paint([lines(e)], C(120, 170, 78))
    elif t.get("leisure") == "pitch": paint([lines(e)], C(104, 160, 72))
wood = gaussian_filter(forest.astype(np.float32), .8)[..., None]; shade = 1 + .22 * noise(LAND_N, 90)[..., None]
land = land * (1 - .28 * gaussian_filter(forest.astype(np.float32), 3)[..., None] * (1 - wood))
land = land * (1 - wood) + FOREST * shade * wood
grass = gaussian_filter(inside.astype(np.float32), 1)[..., None]; land = land * (1 - grass) + C(126, 160, 74) * grass
land *= 1 + .07 * noise(LAND_N, 24)[..., None]
Image.fromarray(np.clip(land, 0, 255).astype(np.uint8)).save(DATA / "world-land.webp", quality=74, method=6)

FARN = 1024; fkey, fu, fe = plots(FARN, 30, -15360); far = field_colours(fkey, fu, fe, 30, .4)
m = gaussian_filter(far_forest.astype(np.float32), .6)[..., None]; far = far * (1 - m) + FOREST * (1 + .2 * noise(FARN, 60)[..., None]) * m
roofs = gaussian_filter(((fc > 4) & ~far_forest & (np.abs(fc - cv2.medianBlur(fc.astype(np.float32), 3)) < 2.5)).astype(np.float32), 2.2); m = smooth((roofs - .1) / .2)[..., None]
far = far * (1 - m) + C(170, 160, 146) * m
near_small = cv2.resize(land.astype(np.float32), None, fx=PX / 30, fy=PX / 30, interpolation=cv2.INTER_AREA); s = near_small.shape[0]; o = round((L0 + 15360) / 30); far[o:o + s, o:o + s] = near_small
Image.fromarray(np.clip(far, 0, 255).astype(np.uint8)).save(DATA / "world-far.webp", quality=76, method=6)

# ---- airfield: paved shapes with filleted corners ----
wide = lambda t: float(str(t.get("width") or 20).split(";")[0])
taxi = unary_union([LineString(t["p"]).buffer(wide(t) / 2, cap_style=2) for t in AERO["taxiway"]])
aprons = unary_union([fix(a["p"]) for a in AERO["apron"]])
paved = unary_union([taxi, aprons]).buffer(9).buffer(-18).buffer(9)
paved = unary_union([paved, taxi, aprons]).buffer(1.2).buffer(-1.2)
runway = box(-1998, -30, 1998, 30)
# parts of the apron that appear as the airport grows (world/stage.js); everything else is there from the first day
b2 = LineString([(-126.2, -290.2), (205.9, -265.3), (290.9, -258.6)]).buffer(13, cap_style=3)
ZONES = {"cargo": box(1402, -620, 1720, -205), "cargo2": box(1190, -620, 1402, -205), "gees": box(-110, -470, 312, -240).difference(b2).difference(LineString([(290.9, -258.6), (314.1, -268), (326.4, -289.6), (326.1, -325.8), (327.4, -359.5), (357.4, -398.1), (370, -422.2)]).buffer(12)),
         "pier": box(350, -600, 543, -397.5), "gates": unary_union([box(655, -600, 900, -441), box(566, -600, 655, -464)])}
zoned = {"": paved.difference(runway.buffer(-1)).difference(unary_union(list(ZONES.values())))}
zoned.update({k: paved.intersection(z) for k, z in ZONES.items()})
out = {"source": "© OpenStreetMap contributors (ODbL), LiDAR 2024 Administration du cadastre (CC0)",
       "grid": {"nearN": NEAR_N, "nearStep": NEAR_STEP, "farN": FAR_N, "farStep": FAR_STEP}, "counts": {"houses": len(houses), "trees": len(trees)},
       "fence": pack(fence, 1.5), "paved": {k: pack(v, .25) for k, v in zoned.items()}, "blocks": blocks}
stands = {}
for a in AERO["apron"]:
    if a.get("ref") and a["ref"][0] in "ABVGZ": stands[a["ref"]] = pack(fix(a["p"]), .1)[0][0]
out["standShapes"] = stands
out["parkingLines"] = [[a.get("ref", ""), [int(round(v * 10)) for p in a["p"] for v in p]] for a in AERO["parking_position"]]
parks = [fix(lines(e)) for e in q3 if e["tags"].get("amenity") == "parking" and "geometry" in e]
parks = [p for p in parks if p.area > 250 and abs(p.centroid.x) < 2400 and -1500 < p.centroid.y < 1200 and p.centroid.distance(sky) > 1]
out["parks"] = [pack(p, .4)[0] for p in parks if pack(p, .4)]
ROADW = {"motorway": 11, "trunk": 9, "motorway_link": 6.5, "trunk_link": 6.5, "primary": 8.5, "primary_link": 6, "secondary": 7.5, "secondary_link": 6, "tertiary": 6.5, "residential": 5.5, "unclassified": 5.5, "service": 4.5}
roads = []
for e in osm("q2.json") + q3:
    t = e["tags"]
    if t.get("highway") not in ROADW or "geometry" not in e or t.get("tunnel") == "yes": continue
    g = LineString(lines(e)).simplify(.5); c = g.centroid; kind = t["highway"]
    near = math.hypot(max(0, abs(c.x) - 2000), c.y)
    if near > 4300 or (kind in ("service", "residential", "unclassified") and near > (1100 if kind == "service" else 2200)) or (kind == "service" and g.length < 25): continue
    if kind == "service" and any(p.contains(c) for p in parks): continue
    air = fence.contains(c)
    roads.append([list(ROADW).index(kind), 1 if t.get("bridge") else 0, 1 if air else 0, t.get("name", "") if kind != "service" else "", [int(round(v * 5)) for p in g.coords for v in p]])
out["roads"] = roads
out["tram"] = [[int(round(v * 5)) for p in LineString(r["p"]).simplify(.15).coords for v in p] for r in SITE["rail"] if r.get("tunnel") != "yes"]
out["roadWidths"] = list(ROADW.values()); out["roadKinds"] = list(ROADW)
(DATA / "world.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))

# ---- binary: delta coded, deflated ----
def delta(a, q):
    v = np.round(a / q).astype(np.int32); d = v.copy(); d[:, 1:] -= v[:, :-1]; d[1:, 0] -= v[:-1, 0]
    return d.astype(np.int16).tobytes()
parts = [delta(near_h, .1), delta(near_c, .5), delta(far_h, .5), delta(far_c, 1.), np.array(houses, np.int16).T.tobytes(), np.array(trees, np.int16).T.tobytes()]
blob = zlib.compress(b"".join(parts), 9)
(DATA / "world.bin").write_bytes(struct.pack("<6I", *[len(p) for p in parts]) + blob)
for f in sorted(DATA.glob("world*")): print(f.name, f.stat().st_size)
print("near", near_h.min(), near_h.max(), "forest", forest.mean(), "roads", len(roads), "parks", len(parks), "paved", len(out["paved"]))
Image.fromarray(np.clip(land, 0, 255).astype(np.uint8)).save(WORK / "shots/world/land.png")
