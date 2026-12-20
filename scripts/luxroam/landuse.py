"""OSM context for the ACT facades. Retain no address or contact tags."""
from pathlib import Path
import pickle
import os
import osmium
import pyproj
from shapely import Polygon
C = Path(os.environ["C"])
project = pyproj.Transformer.from_crs(4326,2169,always_xy=True).transform


def point(n):
    x,y = project(n.lon,n.lat)
    return (round(x-40000,2), round(150000-y,2))


class Features(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.trees = []
        self.zones = []
        self.shops = []

    def node(self, n):
        if n.tags.get('natural') == 'tree':
            self.trees.append(point(n))
        if n.tags.get('shop') or n.tags.get('amenity') in ('cafe','restaurant','bank','bar','pharmacy','pub','fast_food'):
            self.shops.append(point(n))

    def area(self, a):
        land = a.tags.get('landuse')
        if land not in ('industrial','commercial','retail','vineyard','orchard','residential') and a.tags.get('leisure')!='park':
            return
        for ring in a.outer_rings():
            polygon = Polygon([point(n) for n in ring])
            if not polygon.is_valid:
                polygon = polygon.buffer(0)
            if not polygon.is_empty:
                self.zones.append((land or 'park',polygon))


if __name__ == '__main__':
    f = Features()
    f.apply_file(str(C.parent/'zuch-work/lux.osm.pbf'),locations=True)
    print(len(f.trees),len(f.shops),len(f.zones))
    (C/'landuse.pkl').write_bytes(pickle.dumps((f.trees,f.shops,f.zones)))
