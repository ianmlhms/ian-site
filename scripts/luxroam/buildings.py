"""Combine ACT roof planes with OSM zoning, POIs and uncovered footprints."""
from collections import Counter, defaultdict
from pathlib import Path
import math
import pickle
import re
import struct
import numpy as np
import shapely as sh
from scipy.spatial import cKDTree
from act import C, catalogue
from roofs import records

# Lux Drive grid translated to the national game frame.
DX, DZ = 72192-40000, 150000-83968
STYLE_HOUSE, STYLE_APARTMENT, STYLE_OFFICE, STYLE_INDUSTRIAL, STYLE_MODERN, STYLE_STONE = 0, 1, 2, 3, 4, 5
STYLE_SHOP = 8             # a bit of the style byte: the ground floor of the house is a shop
MODERN_HEIGHT = 25.0       # m, above this a building is a tower and not a house
HOUSE_LEVELS = 5           # storeys: a house has shutters, a block of flats has not

OFFICE_BUILDINGS = {"office", "commercial", "retail", "hotel", "supermarket", "department_store", "kiosk",
                     "civic", "public", "school", "hospital", "train_station", "government"}
INDUSTRIAL_BUILDINGS = {"industrial", "warehouse", "factory", "manufacture", "industrial_unit", "service",
                        "hangar", "silo", "storage_tank", "bunker", "garage", "garages", "shed", "greenhouse",
                        "carport", "stable", "barn", "farm_auxiliary"}
STONE_BUILDINGS = {"church", "cathedral", "chapel", "monument", "memorial", "mausoleum", "castle", "ruins",
                   "temple", "synagogue", "mosque", "shrine"}
APARTMENT_BUILDINGS = {"apartments", "apartment", "residential", "dormitory", "block"}
HOUSE_BUILDINGS = {"yes", "house", "detached", "semidetached_house", "terrace", "bungalow", "hut", "cabin",
                   "farm", "farmhouse", "static_caravan", "allotment_house", "chalet"}
PUBLIC_AMENITIES = {"school", "university", "college", "hospital", "bank", "townhall", "courthouse", "police",
                    "fire_station", "kindergarten", "community_centre", "place_of_worship", "townhall"}
BUSINESS_AMENITIES = {"restaurant", "cafe", "bar", "pub", "fast_food", "bank", "atm", "pharmacy", "ice_cream",
                      "food_court", "nightclub", "biergrotte", "alcohol", "beverages"}


def classify(tags, eave, ridge, levels, area):
    """The style of the façade of a building: what it is for (the OSM) and how big it is.

    A house (a small building of up to five storeys) has shutters and small windows, a block of flats has
    the same windows but no shutters, an office has bands of glass and a tower is glass from the ground up."""
    b = tags.get("building", "")
    amenity = tags.get("amenity", "")
    if b in STONE_BUILDINGS or amenity == "place_of_worship":
        return STYLE_STONE
    if b in INDUSTRIAL_BUILDINGS:
        return STYLE_INDUSTRIAL
    if ridge > MODERN_HEIGHT:
        return STYLE_MODERN
    office = (b in OFFICE_BUILDINGS or tags.get("office") or tags.get("public")
              or amenity in PUBLIC_AMENITIES or tags.get("tourism") == "hotel")
    if office:
        return STYLE_OFFICE
    if b in APARTMENT_BUILDINGS:
        return STYLE_APARTMENT
    if b in HOUSE_BUILDINGS and levels <= HOUSE_LEVELS and area <= 900.0:
        return STYLE_HOUSE
    return STYLE_APARTMENT if (levels > HOUSE_LEVELS or area > 900.0) else STYLE_HOUSE


def is_business(tags):
    """True when the ground floor of the building is a shop, a café or a bank."""
    if tags.get("shop"):
        return True
    if tags.get("amenity") in BUSINESS_AMENITIES:
        return True
    if tags.get("craft"):
        return True
    return False


def metric(value, default):
    m = re.match(r'[0-9]+(?:[.][0-9]+)?', value or '')
    return float(m[0]) if m else default


def context():
    trees, shops, zones = pickle.loads((C/'landuse.pkl').read_bytes())
    # Lux Drive's measured avenue trees take precedence over OSM points.
    raw = Path('pb/lux-drive/data/trees.bin').read_bytes()
    avenue = [(x/10+DX,z/10+DZ,h) for x,z,h,k,g,s in struct.iter_unpack('<iiBBBB',raw[4:])]
    nearest = cKDTree([(x,z) for x,z,h in avenue])
    dist,_ = nearest.query(trees)
    avenue.extend((x,z,48+int(x*z)%60) for (x,z),d in zip(trees,dist) if d>4)
    packed = defaultdict(bytearray)
    for x,z,h in avenue:
        k = int(x//1000)*100+int(z//1000)
        packed[k].extend(struct.pack('<HHB', round(x%1000*10),round(z%1000*10),max(30,min(195,h))))
    return packed, sh.STRtree(sh.points(shops)), zones


def build(areas, border, roads):
    trees, shops, zones = context()
    zones = [(k,p) for k,p in zones if k in ('industrial','commercial','retail')]
    zoning = sh.STRtree([p for k,p in zones])
    osm = [(k,h,l,p if p.is_valid else p.buffer(0)) for k,h,l,p in areas if type(k)==str and p.area>=9]
    shapes = sh.STRtree([r[-1] for r in osm])
    road_tree = sh.STRtree(roads)
    tiles = defaultdict(bytearray)
    counts, stats = Counter(), Counter()
    seen, matched = set(), set()
    footprints = []

    def store(p, eave, ridge, roof, source=None):
        if p.geom_type!='Polygon' or p.is_empty or p.area<10:
            return
        centre = p.representative_point()
        x,z = centre.coords[0]
        if not sh.contains_xy(border,x,z):
            return
        # Discard survey ghosts intersecting the actual carriageway centre.
        if len(road_tree.query(p,predicate='crosses')):
            stats['road overlaps'] += 1
            return
        official = source is None
        if official:
            candidates = shapes.query(centre,predicate='within')
            if len(candidates):
                source = min(candidates,key=lambda i:osm[i][-1].area)
                matched.add(source)
        kind,h,levels = osm[source][:3] if source is not None else ('yes',None,None)
        zone = zoning.query(centre,predicate='within')
        land = zones[zone[0]][0] if len(zone) else ''
        if kind=='yes' and land and p.area>140:
            kind = 'industrial' if land=='industrial' else 'office'
        if not official:
            eave = metric(h,metric(levels,1 if kind in INDUSTRIAL_BUILDINGS and p.area<120 else 3 if p.area>300 else 2)*3.2)
            ridge = eave
            if not land and kind not in OFFICE_BUILDINGS|INDUSTRIAL_BUILDINGS and eave<15:
                ridge += min(4,math.sqrt(p.area)*.23)
        nlevels = int(metric(levels,round(eave/3.2)))
        style = classify({'building':kind},eave,ridge,nlevels,p.area)
        if len(shops.query(p,predicate='contains')) or kind in ('retail','supermarket'):
            style |= STYLE_SHOP
        if kind in ('stable','barn','farm_auxiliary'):
            style |= 16
        if kind in ('church','cathedral','chapel'):
            style |= 32
        if not official:
            style |= 64
        if land:
            style |= 128
        pts = list(p.exterior.coords)[:-1]
        if len(pts)<3:
            return
        ix,iz = int(x//1000),int(z//1000)
        key = ix*100+iz
        buf = tiles[key]
        buf.extend(struct.pack('<BBHHHH',style,max(1,min(90,nlevels)),max(12,min(2500,round(eave*10))),
                               max(12,min(2500,round(ridge*10))),len(pts),len(roof)))
        for px,pz in pts:
            buf.extend(struct.pack('<hh',round((px-ix*1000)*10), round((pz-iz*1000)*10)))
        for ring in roof:
            buf.extend(struct.pack('<H',len(ring)))
            for px,pz,y in ring:
                buf.extend(struct.pack('<hhH',round((px-ix*1000)*10),round((pz-iz*1000)*10),max(1,min(2500,round(y*10)))))
        stats['ACT' if official else 'OSM'] += 1
        stats['roof planes'] += len(roof)
        stats['churches'] += bool(style&32)
        stats['shops'] += bool(style&8)
        counts[key] += 1

    for name,_,_ in catalogue():
        for gid,p,eave,ridge,roof in pickle.loads((records/(name+'.pkl')).read_bytes()):
            if gid in seen:
                continue
            seen.add(gid)
            footprints.append(p)
            store(p,eave,ridge,roof)
    act = sh.STRtree(footprints)
    print('ACT',len(seen),dict(stats),flush=True)
    for i,(_,_,_,p) in enumerate(osm):
        if i in matched or p.is_empty:
            continue
        if len(act.query(p.representative_point(),predicate='within')):
            continue
        overlap = sum(p.intersection(footprints[j]).area for j in act.query(p))
        if overlap < p.area*.12:
            store(p.simplify(.35),0,0,[],i)
    print(dict(stats),'trees',sum(map(len,trees.values()))//5,flush=True)
    cache = {k:struct.pack('<HH',len(trees[k])//5,counts[k])+trees[k]+tiles[k] for k in set(tiles)|set(trees)}
    return cache


if __name__ == '__main__':
    roads,_,_,areas,borders = pickle.loads((C/'raw').read_bytes())
    border = max(borders,key=lambda p:p.area).buffer(0)
    sh.prepare(border)
    centre = [sh.LineString([p[1:] for p in pts]) for k,t,pts in roads if k<9 and len(pts)>1 and not (t.get('tunnel') or t.get('bridge'))]
    cache = build(areas,border,centre)
    (C/'buildings.pkl').write_bytes(pickle.dumps(cache))
