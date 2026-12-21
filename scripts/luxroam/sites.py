"""Public OSM structures, stations and linear rail features in the game grid."""

from landuse import C, point
import osmium
import re
import json
from pathlib import Path
import gzip
import math
import shapely as sh
import pickle

matcher = re.compile(
    "klierf|buersch|beefort|buerg|héichuewen|luxembourg|aéroport|findel|château|schlass|castle|basil|vierge|adalbert|adalber|adolphe|philharmonie|charlotte|justi|palais|gëlle|oberanven|bock|passerelle|coque|th.ngen|mudam|épargne|spuerkeess|mayrisch|fourneau|belval|bourg|pont|schengen|therm|siess|schiess|schéiss|vianden|beaufort|clervaux|bourscheid|steinfort|wasserbillig|remich|basilika|hamm|haute|moselle",
    re.I,
)
sites = []
rails = []
stops = []
vineyards = []
crossings = []


class Places(osmium.SimpleHandler):
    def item(self, obj, shape):
        t = obj.tags
        name = t.get("name") or t.get("name:fr", "")
        kind = t.get("railway")
        x, z = shape.centroid.coords[0]
        if (
            kind in ("station", "halt", "tram_stop")
            or t.get("public_transport") == "stop_position"
            and t.get("tram") == "yes"
        ):
            stops.append([kind or "tram_stop", name, x, z])
        if (
            (
                matcher.search(name)
                and (
                    t.get("tourism")
                    or t.get("building")
                    or t.get("historic")
                    or t.get("man_made")
                    or t.get("bridge")
                    or t.get("amenity")
                    in (
                        "place_of_worship",
                        "school",
                        "arts_centre",
                        "theatre",
                        "public_building",
                    )
                    or t.get("leisure")
                )
            )
            or t.get("historic") == "castle"
            or t.get("waterway") == "waterfall"
            or t.get("man_made") == "blast_furnace"
        ):
            sites.append(
                (
                    ("n" if shape.geom_type == "Point" else "w") + str(obj.id),
                    name,
                    round(x, 1),
                    round(z, 1),
                    round(shape.area),
                    t.get("building")
                    or t.get("historic")
                    or t.get("man_made")
                    or t.get("tourism")
                    or t.get("bridge"),
                    shape.wkb,
                )
            )

    def node(self, n):
        if n.tags.get("railway") == "level_crossing":
            crossings.append(point(n.location))
        if (
            n.tags.get("name")
            or n.tags.get("railway")
            or n.tags.get("waterway") == "waterfall"
        ):
            self.item(n, sh.Point(point(n.location)))

    def area(self, a):
        if a.from_way() or not (
            a.tags.get("historic")
            or a.tags.get("building") in ("castle", "church")
            or a.tags.get("man_made") == "bridge"
        ):
            return
        for ring in a.outer_rings():
            poly = sh.Polygon([point(n.location) for n in ring])
            x, z = poly.centroid.coords[0]
            sites.append(
                (
                    "r" + str(a.orig_id()),
                    a.tags.get("name", ""),
                    round(x, 1),
                    round(z, 1),
                    round(poly.area),
                    a.tags.get("historic") or a.tags.get("building") or "bridge",
                    poly.wkb,
                )
            )

    def way(self, w):
        t = w.tags
        if not (
            t.get("railway") in ("rail", "tram", "narrow_gauge")
            or t.get("landuse") == "vineyard"
            or t.get("historic")
            or matcher.search(t.get("name", ""))
            or t.get("man_made") == "blast_furnace"
        ):
            return
        pts = [point(n.location) for n in w.nodes if n.location.valid()]
        if len(pts) < 2:
            return
        if t.get("railway") in ("rail", "tram", "narrow_gauge"):
            rails.append(
                (
                    t["railway"],
                    t.get("bridge", "no") != "no",
                    t.get("tunnel", "no") != "no",
                    t.get("service"),
                    t.get("electrified"),
                    pts,
                )
            )
        shape = (
            sh.Polygon(pts)
            if len(pts) >= 4 and pts[0] == pts[-1]
            else sh.LineString(pts)
        )
        if t.get("landuse") == "vineyard":
            vineyards.append(shape)
        self.item(w, shape)


OUT = Path(__file__).resolve().parents[2] / "pb/lux-roam/data"


def ring(g):
    return [
        [round(x, 1), round(z, 1)]
        for x, z in list(g.simplify(1.5).exterior.coords)[:-1]
    ]


def bake(sites, rails, stops, vineyards, crossings):
    by_id = {s[0]: s for s in sites}
    local = []

    def add(id, sid, r, mask=True):
        _, name, x, z, a, _, w = by_id[sid]
        p = sh.from_wkb(w)
        m = dict(id=id, x=x, z=z, radius=r, osm=sid, hide=[])
        if mask and a:
            m["ring"] = ring(p)
            m["hide"].append(ring(p.buffer(1.8)))
        local.append(m)
        return m

    furnace = add("belval", "w294357963", 150)
    furnace["hide"].append(ring(sh.from_wkb(by_id["w294357960"][-1]).buffer(3)))
    furnace["other"] = by_id["w294357960"][2:4]
    for id, sid, r in [
        ("vianden", "w191609796", 78),
        ("clervaux", "r2742371", 50),
        ("bourscheid", "w448046857", 94),
        ("beaufort", "w121100746", 38),
        ("echternach", "w87262794", 42),
        ("schengen", "n2420585855", 20),
    ]:
        add(id, sid, r)
    waterfall = add("schiessentuempel", "n736210094", 20)
    waterfall["footbridge"] = by_id["w59359021"][2:4]
    # The forest mask has 10 m pixels. Clear the bridge and plunge pool
    # of scattered trees, leaving the MTB model's two wooded banks.
    bx, bz = waterfall["footbridge"]
    x, z = waterfall["x"], waterfall["z"]
    stream = sh.LineString([(bx, bz), (x + 2 * (x - bx), z + 2 * (z - bz))])
    waterfall["hide"].append(ring(stream.buffer(6)))
    resort = add("mondorf", "w128046356", 48, False)
    # Entrance forecourt of the bath complex, the ACT record supplies the rear wings.
    resort["hide"].append(ring(sh.Point(resort["x"], resort["z"]).buffer(18)))
    roads, places, *_ = pickle.loads((C / "raw").read_bytes())
    for _, tags, pts in roads:
        if pts[0][0] == 20834634 and pts[-1][0] == 4872708253:
            _, x, z = pts[0]
            _, u, v = pts[-1]
            local.append(
                dict(
                    id="wasserbillig",
                    x=(x + u) / 2,
                    z=(z + v) / 2,
                    radius=42,
                    span=[x, z, u, v],
                    hide=[],
                )
            )
            break
    worm = sh.Point(dict(places)["Wormeldange"])
    g = min(
        (p for p in vineyards if p.area > 70000),
        key=lambda p: p.centroid.distance(worm),
    )
    local.append(
        dict(
            id="moselle",
            x=round(g.centroid.x, 1),
            z=round(g.centroid.y, 1),
            radius=225,
            hide=[],
        )
    )
    assert len(local) == 11
    (OUT / "sites.json").write_text(json.dumps(local, separators=(",", ":")))
    tracks = []
    for kind, bridge, tunnel, service, electrified, pts in rails:
        flags = (
            (1 if kind == "tram" else 0)
            | (2 if bridge else 0)
            | (4 if tunnel else 0)
            | (8 if service else 0)
            | (16 if electrified and electrified != "no" else 0)
            | (32 if kind == "narrow_gauge" else 0)
        )
        tracks.append([flags, [round(v * 10) for xy in pts for v in xy]])
    # Train Sim patches are aligned to travel (-z) and survey metres. Carry
    # their painted platform polygons back into national coordinates.
    platforms = []
    for f in sorted((OUT.parents[1] / "train-sim/data/stations").glob("*.json")):
        if f.name.endswith(".h.json"):
            continue
        station = json.loads(f.read_text())
        origin = station.get("origin") or {}
        if not origin.get("epsg2169"):
            continue
        x, y = origin["epsg2169"]
        x -= 40000
        z = 150000 - y
        angle = math.radians(origin["headingDeg"])
        c, s = math.cos(angle), math.sin(angle)
        for platform in station.get("platforms", []):
            pts = [
                [round(x + c * u - s * v, 1), round(z + s * u + c * v, 1)]
                for u, v in platform["ring"]
            ]
            if len(pts) >= 3:
                platforms.append([station["name"], pts])
    print(len(platforms), "Train Sim platform layouts")
    data = json.dumps(
        [tracks, stops, crossings, platforms], separators=(",", ":"), ensure_ascii=False
    ).encode()
    (OUT / "transit.bin").write_bytes(gzip.compress(data, mtime=0))
    print(
        len(local),
        "regional sites",
        len(tracks),
        "tracks",
        len(stops),
        "stations and stops",
        len(crossings),
        "crossings",
    )


if __name__ == "__main__":
    Places().apply_file(str(C.parent / "zuch-work/lux.osm.pbf"), locations=True)
    (C / "features.pkl").write_bytes(pickle.dumps((sites, rails, stops, vineyards)))
    (C / "sites.txt").write_text("\n".join(" ".join(map(str, r[:6])) for r in sites))
    (C / "stops.txt").write_text("\n".join(" ".join(map(str, r)) for r in stops))
    bake(sites, rails, stops, vineyards, crossings)
