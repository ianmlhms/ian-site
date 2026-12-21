"""Level the lakes and wide rivers in the shipped terrain.

The 40 m survey mixes a reservoir with its steep banks, so the water was drawn
as a hill. Run after regions.py and before rails.mjs, then refresh the hashes."""
import gzip
import json

import numpy as np
from bundles import OUT
from scipy import ndimage as nd

BIG = 40  # DEM points, 6 hectares
REACH = 8  # DEM points of smoothing along the water, 320 m
BANK = 0.6
CHUNK = 1200000


def water_points(m):
    wet = np.zeros((2501, 2001), bool)
    packs = {}
    for k, (i, p, n) in m["tiles"].items():
        x, z = divmod(int(k), 100)
        if i not in packs:
            packs[i] = (OUT / m["bundles"][i]).read_bytes()
        mask = np.frombuffer(gzip.decompress(packs[i][p : p + n]), "u1", 10000).reshape(100, 100)
        wet[z * 25 : z * 25 + 25, x * 25 : x * 25 + 25] = mask[::4, ::4] == 2
    labels, count = nd.label(wet, np.ones((3, 3)))
    size = np.bincount(labels.ravel())
    size[0] = 0
    return labels, np.flatnonzero(size >= BIG)


def road_floor(m):
    """Lowest surface road near each DEM point: water stays under it."""
    raw = gzip.decompress(b"".join((OUT / n).read_bytes() for n in m["graph"]))
    count = int.from_bytes(raw[:4], "little")
    nodes = np.frombuffer(raw, np.dtype([("x", "<i4"), ("z", "<i4"), ("y", "<u2"), ("l", "u1")]), count, 8)
    low = np.full((2501, 2001), np.inf)
    j = np.clip(np.rint(nodes["z"] / 400).astype(int), 0, 2500)
    i = np.clip(np.rint(nodes["x"] / 400).astype(int), 0, 2000)
    np.minimum.at(low, (j, i), nodes["y"] / 20)
    return nd.minimum_filter(low, 3)


def blur(values, where):
    weight = nd.gaussian_filter(where.astype(float), REACH)
    return nd.gaussian_filter(np.where(where, values, 0.0), REACH) / np.maximum(weight, 1e-9)


def main():
    m = json.loads((OUT / "world.json").read_text())
    raw = gzip.decompress(b"".join((OUT / n).read_bytes() for n in m["dem"]))
    dem = np.frombuffer(raw, "<i2").reshape(2501, 2001).cumsum(1, dtype="i4") / 4
    labels, bodies = water_points(m)
    low = np.minimum(dem, road_floor(m) - 1)
    level = np.full(dem.shape, np.nan)
    # One body at a time: the river below a dam lies far under the lake.
    boxes = nd.find_objects(labels)
    for body in bodies:
        box = tuple(slice(max(0, s.start - 2), s.stop + 2) for s in boxes[body - 1])
        here = labels[box] == body
        smooth = blur(np.minimum(low[box], blur(low[box], here)), here)
        level[box] = np.where(here, np.minimum(smooth, low[box] + 6), level[box])
    wet = np.isfinite(level)
    out = np.where(wet, level, dem)
    # The first bank point stays above the water it touches.
    near = nd.maximum_filter(np.where(wet, level, -np.inf), 3)
    bank = ~wet & np.isfinite(near)
    out = np.where(bank, np.maximum(out, near + BANK), out)
    grid = np.rint(out * 4).astype("<i2")
    data = gzip.compress(np.diff(grid, axis=1, prepend=np.zeros((2501, 1), "i2")).astype("<i2").tobytes(), 6, mtime=0)
    names = [f"dem{i}.bin" for i in range((len(data) - 1) // CHUNK + 1)]
    assert len(names) <= len(m["dem"]), "more parts than before"
    for name in m["dem"]:
        (OUT / name).unlink()
    for i, name in enumerate(names):
        (OUT / name).write_bytes(data[i * CHUNK : (i + 1) * CHUNK])
    m["dem"] = names
    (OUT / "world.json").write_text(json.dumps(m, separators=(",", ":"), ensure_ascii=False))
    change = (out - dem)[wet]
    print("water points", wet.sum(), "moved", np.percentile(change, [0, 5, 50, 95, 100]).round(1), "bank points", bank.sum())
    gx, gz = np.gradient(out)
    flat = nd.binary_erosion(wet)
    print("steepest open water", np.abs(gx[flat]).max() / 40, np.abs(gz[flat]).max() / 40)


main()
