"""Extract only public map features. Run from repository root with C pointing at scratch."""
import os, pickle, osmium, shapely, pyproj
from pathlib import Path
C=Path(os.environ['C'])
transform=pyproj.Transformer.from_crs(4326,2169,always_xy=True).transform
def point(p):
    x,y=transform(p.lon,p.lat)
    return round(x-40000,2),round(150000-y,2)
roads=[]; places=[]; lights=set(); areas=[]; borders=[]
classes='motorway trunk primary secondary tertiary unclassified residential living_street road service'.split()
class Map(osmium.SimpleHandler):
    def node(self,n):
        t=n.tags
        if t.get('highway')=='traffic_signals': lights.add(n.id)
        if t.get('place') in ('city','town','village','hamlet','suburb','quarter','neighbourhood','municipality') and t.get('name'):
            places.append((t['name'],point(n.location)))
        if 'Aline Mayrisch' in t.get('name',''): places.append((t['name'],point(n.location)))
    def way(self,w):
        t=w.tags
        kind=t.get('highway','').removesuffix('_link')
        if kind not in classes or t.get('service') in ('parking_aisle','driveway') or t.get('access') in ('no','private') or t.get('motor_vehicle')=='no' or t.get('area')=='yes': return
        roads.append((classes.index(kind),dict(t),[(n.ref,*point(n.location)) for n in w.nodes if n.location.valid()]))
    def area(self,a):
        t=a.tags
        border=t.get('admin_level')=='2' and t.get('boundary')=='administrative'
        school='Aline Mayrisch' in t.get('name','')
        kind=t.get('building')
        land=t.get('landuse') or t.get('natural')
        code=1 if land in ('forest','wood') else 2 if land in ('reservoir','water','basin') or t.get('waterway')=='riverbank' else 3 if land in ('farmland','meadow','vineyard','orchard') else 4 if land=='residential' else 0
        if not (border or kind or code or school): return
        for ring in a.outer_rings():
            pts=[point(n.location) for n in ring]
            if len(pts)<4: continue
            poly=shapely.Polygon(pts)
            if border: borders.append(poly)
            if school: places.append((t['name'],tuple(poly.centroid.coords[0])))
            if kind or code: areas.append((kind or code,t.get('height'),t.get('building:levels'),poly))
Map().apply_file(str(C.parent/'zuch-work/lux.osm.pbf'),locations=True)
print(len(roads),len(areas),len(places),[(p.bounds,p.area) for p in borders][:5], [p for p in places if 'Mayrisch' in p[0] or p[0] in ('Kirchberg','Niederanven','Gare')])
pickle.dump((roads,places,lights,areas,borders),open(C/'raw','wb'))
