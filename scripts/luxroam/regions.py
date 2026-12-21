"""Write the tile part of the bake independently of the road height solver."""
import gzip
import json
import pickle
from collections import Counter
import shapely as sh
import rasterio
from rasterio.features import rasterize
from act import C
from bundles import pack, OUT
from setbacks import setbacks


def regions(manifest, areas, border):
    _,_,zones = pickle.loads((C/'landuse.pkl').read_bytes())
    # Pastures, meadows, water, street blocks and urban parks.
    classes = {'industrial':5, 'commercial':6, 'retail':6, 'vineyard':7, 'park':8, 'orchard':9}
    masks = [(p,k) for k,h,l,p in areas if type(k)==int]
    masks += [(p,classes[k]) for k,p in zones if k in classes]
    paint = rasterize(masks,out_shape=(10000,8000),transform=rasterio.Affine.scale(10),dtype='uint8')
    tiles = setbacks(pickle.loads((C/'buildings.pkl').read_bytes()),manifest)
    drive = json.loads(open('pb/lux-drive/data/places.json').read())
    manifest['quarters'] = [dict(name=p['name'],x=p['x']+32192,z=p['z']+66032) for p in drive['landmarks']]
    manifest['format'] = 2
    streams = {}
    for x in range(80):
        for z in range(100):
            key = x*100+z
            if not border.intersects(sh.box(x*1000,z*1000,x*1000+1000,z*1000+1000)):
                continue
            mask = paint[z*100:z*100+100,x*100:x*100+100].tobytes()
            streams[key] = gzip.compress(mask + tiles.get(key,b'\0'*4),6,mtime=0)
    print('largest kilometre',max((len(v),k) for k,v in streams.items()))
    pack(manifest,streams)


if __name__ == '__main__':
    _,_,_,areas,borders = pickle.loads((C/'raw').read_bytes())
    border = max(borders,key=lambda p:p.area).buffer(0)
    sh.prepare(border)
    regions(json.loads((OUT/'world.json').read_text()),areas,border)
