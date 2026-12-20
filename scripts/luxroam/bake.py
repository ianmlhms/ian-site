"""Bake EPSG:2169, relative to (40000,150000), south positive."""
import os,pickle,struct,gzip,json,re,time
from pathlib import Path
from collections import defaultdict
import shapely as sh,numpy as np,rasterio
from rasterio.warp import reproject,Resampling
from scipy.ndimage import gaussian_filter,map_coordinates
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
start=time.time()
C=Path(os.environ['C'])
out=Path('pb/lux-roam/data')
roads,places,lights,areas,borders=pickle.load(open(C/'raw','rb'))
border=max(borders,key=lambda p:p.area).buffer(0)
sh.prepare(border)
def chunks(name,data):
    data=gzip.compress(data,6,mtime=0)
    files=[]
    for i in range(0,len(data),1200000):
        files.append(name+str(len(files))+'.bin')
        (out/files[-1]).write_bytes(data[i:i+1200000])
    return files
dem=np.zeros((2501,2001),'f')
for lat in [49,50]:
    for lon in [5,6,7]:
        with rasterio.open(C.parent/f'zuch-work/dem/N{lat}_E00{lon}.tif') as src:
            reproject(rasterio.band(src,1),dem,dst_transform=rasterio.Affine(40,0,39980,0,-40,150020),dst_crs='EPSG:2169',resampling=Resampling.bilinear,init_dest_nodata=False)
dem=gaussian_filter(dem,0.9)
manifest=dict(dem=chunks('dem',np.diff(np.rint(dem*4).astype('<i2'),axis=1,prepend=np.zeros((len(dem),1),'i2')).tobytes()))
def number(t,d):
    m=re.match(r'\d+\.?\d*',t or '')
    return float(m[0]) if m else d
urban=sh.STRtree([p for k,h,l,p in areas if k==4])
ids={}; coords=[]; edges=[]; names={}; profiles=[]
bounds=border.buffer(200)
sh.prepare(bounds)
for k,t,pts in roads:
    if len(pts)<2 or not sh.contains_xy(bounds,*pts[len(pts)//2][1:]): continue
    if t.get('oneway')=='-1': pts.reverse()
    one=t.get('oneway') in ('yes','true','1','-1') or (t.get('oneway')!='no' and (k==0 or t.get('junction')=='roundabout'))
    bridge=t.get('bridge','no')!='no'
    tube=t.get('tunnel','no')!='no'
    layer=int(number(t.get('layer','').strip('-'),int(bridge or tube)))*(-1 if tube or t.get('layer','').startswith('-') else 1)
    lanes=int(number(t.get('lanes'),2 if k==0 or not one and k<7 else 1))
    w=number(t.get('width'),max(4.5,lanes*(3.65 if k<5 else 3)))
    source=t.get('source:maxspeed','')+t.get('maxspeed','')
    town='urban' in source or ('rural' not in source and (k>=6 or len(urban.query(sh.Point(pts[0][1:]),predicate='within'))))
    speed=number(t.get('maxspeed'),130 if k==0 else 50 if town else 90)
    name=t.get('name') or t.get('ref','')
    attr=(min(255,round(w*10)),min(150,max(5,int(speed))),k+16*one+32*bridge+64*tube,max(-127,min(127,layer)),names.setdefault(name,len(names)),min(lanes,15))
    chain=[]
    for ref,x,z in pts:
        if ref not in ids:
            ids[ref]=len(coords); coords.append((x,z,ref in lights))
        i=ids[ref]
        if chain and chain[-1]!=i: edges.append((chain[-1],i,*attr))
        chain.append(i)
    if bridge or tube: profiles.append(chain)
xy=np.array(coords)
height=map_coordinates(dem,[xy[:,1]/40,xy[:,0]/40],order=1,mode='nearest')
a,b,w,s,f,layer,name,lanes=np.array(edges).T
length=np.hypot(*(xy[a,:2]-xy[b,:2]).T)
# Low-pass filter along each road, including across way splits.
for _ in range(3):
    count=np.bincount(np.r_[a,b],minlength=len(xy))
    avg=np.bincount(np.r_[a,b],np.r_[height[b],height[a]],minlength=len(xy))/np.maximum(count,1)
    height=np.where(count==2,.7*height+.3*avg,height)
for chain in profiles:
    dist=np.r_[0,np.cumsum(np.linalg.norm(np.diff(xy[chain,:2],axis=0),axis=1))]
    if dist[-1]: height[chain]=np.interp(dist,[0,dist[-1]],height[chain[::len(chain)-1]])
# The DEM cannot resolve overpasses. Separate crossing layers, extending the
# vertical correction along their approaches with the grade constraint below.
lines=sh.linestrings(np.stack([xy[a,:2],xy[b,:2]],axis=1))
tree=sh.STRtree(lines)
i,j=tree.query(lines,predicate='crosses')
mask=layer[i]>layer[j]
i,j=i[mask],j[mask]
cross=sh.intersection(lines[i],lines[j])
def weights(idx):
    t=sh.line_locate_point(lines[idx],cross,normalized=True)
    return 1-t,t
wa,wb=weights(i)
wc,wd=weights(j)
degree=np.bincount(np.r_[a,b],minlength=len(xy))
junction=(degree[a]>2)|(degree[b]>2)
grade=np.where(junction,.055,.12)*length
for step in range(165):
    if step<125:
        gap=height[a[i]]*wa+height[b[i]]*wb-height[a[j]]*wc-height[b[j]]*wd
        lift=np.maximum(0,6.8-gap)*.4
        shifts=np.zeros_like(height)
        np.maximum.at(shifts,np.r_[a[i],b[i]],np.tile(lift,2))
        np.minimum.at(shifts,np.r_[a[j],b[j]],np.tile(-lift,2))
        height+=shifts
    delta=height[b]-height[a]
    excess=(delta-np.clip(delta,-grade,grade))*.48
    height+=(np.bincount(a,excess,len(xy))-np.bincount(b,excess,len(xy)))/np.maximum(1,degree)
both=f&16==0
u,v=np.r_[a,b[both]],np.r_[b,a[both]]
_,labels=connected_components(csr_matrix((np.ones(len(u)),(u,v)),shape=(len(xy),)*2),connection='strong')
good=np.flatnonzero((labels==np.bincount(labels).argmax()) & np.isin(np.arange(len(xy)),np.r_[a[f%16>=2],b[f%16>=2]]))
tree=cKDTree(xy[good,:2])
targets={}
for n,p in places:
    if not sh.contains_xy(border,*p): continue
    d,i=tree.query(p)
    if n in targets and targets[n]!=good[i]: n+=f' ({round(p[0]/1000)}, {round(p[1]/1000)})'
    targets[n]=int(good[i])
buf=bytearray(struct.pack('<II',len(xy),len(edges)))
for (x,z,l),y in zip(xy,height): buf.extend(struct.pack('<iiHB',round(x*10),round(z*10),max(0,round(y*20)),int(l)))
for e in edges: buf.extend(struct.pack('<IIBBBbHB',*e))
manifest.update(graph=chunks('graph',buf),places=targets,names=list(names),border=list(border.simplify(50).exterior.coords))
print(len(xy),len(edges),len(targets),xy.min(0),xy.max(0),height.min(),height.max(),flush=True)
from regions import regions
regions(manifest, areas, border)
print(time.time()-start,sum(p.stat().st_size for p in out.iterdir()),max((p.stat().st_size,p.name) for p in out.iterdir()))
