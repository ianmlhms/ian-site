"""Move starts on slip lanes to nearby, two-way through streets in the same component."""

import json
import gzip
import struct
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components

D = Path(__file__).resolve().parents[2] / "pb/lux-roam/data"
manifest = json.loads((D / "world.json").read_text())
raw = gzip.decompress(b"".join((D / name).read_bytes() for name in manifest["graph"]))
n, m = struct.unpack_from("<II", raw)
xy = np.ndarray((n, 2), "<i4", raw, 8, strides=(11, 4)) / 10
ab = np.ndarray((m, 2), "<u4", raw, 8 + n * 11, strides=(15, 4))
a, b = ab.T
bits = np.ndarray((m,), "u1", raw, 8 + n * 11 + 10, strides=(15,))
ramp = (
    np.frombuffer(gzip.decompress((D / "streets.bin").read_bytes()), "u1", m * 3)[::3]
    & 16
    != 0
)
two = bits & 16 == 0
u, v = np.r_[a, b[two]], np.r_[b, a[two]]
_, labels = connected_components(
    csr_matrix((np.ones(len(u)), (u, v)), shape=(n, n)), connection="strong"
)
main = labels == np.bincount(labels).argmax()
degree = np.bincount(ab.flat, minlength=n)
out = np.zeros(n, dtype=bool)
out[a[~ramp]] = True
out[b[~ramp & two]] = True
eligible = ~ramp & two & (bits % 16 >= 2) & (bits % 16 <= 6) & (bits & 96 == 0)
through = np.unique(ab[eligible])
through = through[main[through] & (degree[through] == 2)]
for key, j in manifest["places"].items():
    if out[j]:
        continue
    cost = np.linalg.norm(xy[through] - xy[j], axis=1)
    i = np.argmin(cost)
    if cost[i] < 65:
        manifest["places"][key] = int(through[i])
        print(key, j, "to", through[i], round(cost[i], 1), "m")
assert all(main[j] for j in manifest["places"].values())
print(len(manifest["places"]), "in main directed component")
(D / "world.json").write_text(
    json.dumps(manifest, separators=(",", ":"), ensure_ascii=False)
)
