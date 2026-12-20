"""Read back every ACT / OSM member after compression."""
import gzip
import json
import struct
from collections import Counter
from bundles import OUT, verify

verify()
m = json.loads((OUT/'world.json').read_text())
packs = [(OUT/f).read_bytes() for f in m['bundles']]
t = Counter()
for k,(i,p,n) in m['tiles'].items():
    raw = gzip.decompress(packs[i][p:p+n])
    trees,count = struct.unpack_from('<HH',raw,10000)
    t['trees'] += trees
    p = 10004 + trees*5
    for _ in range(count):
        flags,levels,eave,ridge,verts,faces = struct.unpack_from('<BBHHHH',raw,p)
        assert levels and verts>=3 and 0<eave<=ridge<=2500, (k,eave,ridge)
        t['OSM' if flags&64 else 'ACT'] += 1
        t['sloped or stepped'] += bool(faces)
        t['planes'] += faces
        t['churches'] += bool(flags&32)
        t['shops'] += bool(flags&8)
        t['style '+str(flags&7)] += 1
        p += 10 + verts*4
        for f in range(faces):
            size = struct.unpack_from('<H',raw,p)[0]
            assert size>=3
            p += 2+size*6
    assert p==len(raw), (k,p,len(raw))
print(dict(t))
