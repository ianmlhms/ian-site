"""ACT CityGML to cached footprint / eaves / roof plane records.
Adapt Zuch's streaming parser and Lux Drive's surface / ridge measurements.
"""
from pathlib import Path
import math
import pickle
import time
from lxml import etree
import shapely as sh
from act import C, catalogue, local

B = '{http://www.opengis.net/citygml/building/2.0}'
G = '{http://www.opengis.net/gml}'
records = C/'roofs'
records.mkdir(exist_ok=True)


def rings(building, kind):
    for surface in building.iter(B+kind):
        for exterior in surface.iter(G+'exterior'):
            coords = exterior.findtext('.//'+G+'posList')
            if not coords:
                continue
            data = list(map(float, coords.split()))
            pts = [(e-40000,150000-n,h) for n,e,h in zip(data[::3],data[1::3],data[2::3])]
            if pts and pts[0] == pts[-1]:
                pts.pop()
            if len(pts) >= 3:
                yield pts


def read(b):
    base = list(rings(b, 'GroundSurface'))
    faces = list(rings(b, 'RoofSurface'))
    if not base or not faces:
        return
    z0 = min(p[2] for r in base for p in r)
    polygons = [sh.Polygon([(x,z) for x,z,h in r]) for r in base]
    p = max(polygons,key=lambda p:p.area) if len(base)==1 else sh.union_all([p.buffer(0) for p in polygons])
    if not p.is_valid:
        p = p.buffer(0)
    if p.is_empty or p.area < 10:
        return
    for part in sh.get_parts(p):
        if part.area < 10 or part.geom_type!='Polygon':
            continue
        planes = faces if p.geom_type=='Polygon' else [f for f in faces if part.distance(sh.Point(f[0][:2]))<.5]
        if not planes:
            continue
        heights = sorted(v[2]-z0 for f in planes for v in f)
        eave = max(1.6,heights[len(heights)//10])
        ridge = heights[-1]
        if not (1.65 <= ridge <= 245):
            continue
        # Flat surfaces already follow the footprint. Sloping and stepped ones
        # retain ACT's actual polygons, including hips and dormers.
        roof = []
        if ridge-eave > .4:
            for f in planes:
                if len(f)<3:
                    continue
                roof.append([(x,z,h-z0) for x,z,h in f])
        yield (part.simplify(.22), eave, ridge, roof)


def extract(file):
    rows = []
    for _, b in etree.iterparse(str(file),events=('end',),tag=B+'Building',huge_tree=True):
        gid = b.get(G+'id')
        for part, rec in enumerate(read(b)):
            rows.append(((gid,part),*rec))
        b.clear()
        while b.getprevious() is not None:
            del b.getparent()[0]
    return rows


if __name__ == '__main__':
    start = time.time()
    missing = []
    for name,_,_ in sorted(catalogue(),key=lambda row:row[0] not in ('niederanven','luxembourg')):
        dst = records/(name+'.pkl')
        if dst.exists():
            continue
        path = local(name)
        if not path:
            missing.append(name)
            continue
        rows = extract(path)
        tmp = dst.with_suffix('.part')
        tmp.write_bytes(pickle.dumps(rows,protocol=5))
        tmp.replace(dst)
        print(name,len(rows),sum(bool(r[-1]) for r in rows),round(time.time()-start,1),flush=True)
    if missing:
        raise SystemExit(f'Missing {missing}')
