#!/usr/bin/env python3
"""Remove orphan network ways from LIVE resorts (29 Nov 2026) without a re-bake.

    python3 scripts/ski/prune_orphans.py <rid> [<rid> ...] [--dry]

An orphan = a resort.network way that belongs to no piste of the game (scripts/ski/orphan-check.mjs is the one definition: < 50 % of its
points within ~30 m of a game piste). The 3D game builds its groomed snow (corduroy mask), side nets, poles, the minimap and the painted /
2D map from resort.network, and bake.py cleared the trees along every network line in classes.bin, so two things change, nothing else:

1. resort.json: the orphan rows leave `network` (every other key and row stays byte for byte; packed lines are not re-packed).
2. classes.bin / classes.z: only the cells where the orphans (alone) cleared trees / rock. bake.classes_raster is run twice on the SAME
   inputs, once with the network as it is and once without the orphans; the bits that differ between the two runs are copied into the
   committed raster (old & ~diff | new & diff). Older resorts drifted since their bake (buildings, derived stands...), so nothing but the
   orphan effect is taken from the re-run, and every cell outside the orphan corridors is byte-identical.
The terrain tiles (t/*.bin), far.bin, shadows, map, panorama, buildings and roads are NOT touched (like prune_pistes.py: the strip the
bake groomed under an orphan stays a smooth strip)."""
import json
import os
import subprocess
import sys
import zlib

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
_argv = sys.argv
sys.argv = ["bake.py", "killy"]                      # bake.py may read argv at import
import bake  # noqa: E402
from common import RESORTS, Frame  # noqa: E402
from linepack import unpack_line  # noqa: E402
sys.argv = _argv

REPO = os.path.dirname(os.path.dirname(HERE))


def dump(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


def unrle(blob):
    w, h = int.from_bytes(blob[0:2], "little"), int.from_bytes(blob[2:4], "little")
    out = np.empty(w * h, np.uint8)
    i, pos = 4, 0
    while pos < w * h:
        v = blob[i]
        i += 1
        run, shift = 0, 0
        while True:
            b = blob[i]
            i += 1
            run |= (b & 0x7F) << shift
            shift += 7
            if not b & 0x80:
                break
        out[pos:pos + run] = v
        pos += run
    return out.reshape(h, w)


def orphan_indexes(rid):
    res = subprocess.run(["node", os.path.join(HERE, "orphan-check.mjs"), rid, "--json"], capture_output=True, text=True)
    return json.loads(res.stdout)[rid]


def pts_of(n):
    return np.array(unpack_line(n["pz"]) if "pz" in n else n["p"], float).reshape(-1, 2)


def one(rid, dry):
    d = os.path.join(REPO, "pb", "ski", "data", rid)
    text = open(os.path.join(d, "resort.json"), encoding="utf-8").read()
    r = json.loads(text)
    assert dump(r) == text, "resort.json is not in the compact form"
    idx = set(orphan_indexes(rid))
    if not idx:
        print(rid, "no orphans")
        return
    rows = r["network"]
    for i in idx:
        assert "pz" in rows[i] and not rows[i].get("a"), "row %d is not a plain line" % i

    def lines_of(skip):
        return [{"p": pts_of(n), "hw": float(n["w"]), "diff": "blue", "route": bool(n.get("r"))}
                for i, n in enumerate(rows) if not n.get("a") and i not in skip]

    areas = [{"poly": pts_of(n)} for n in rows if n.get("a")]
    cfg = RESORTS[rid]
    frame = Frame(rid)
    frame.rid = rid
    raw = bake.load_mosaic(rid, frame)
    osm = bake.load_osm(rid, "areas")
    raw, _, banks = bake.apply_drawdown(frame, cfg, raw, osm)
    dem_raw = bake.Dem(raw)
    lifts = bake.build_lifts(frame, dem_raw)
    bake.arrange(lifts, bake.log, bool(cfg.get("mixed_twins")))
    bake.drop_drag_pylons_under(lifts, bake.log)
    buildings = bake.clear_for_landmarks(frame, cfg, bake.build_buildings(frame, dem_raw))
    strips = bake.build_aeroways(frame)
    a, _, _ = bake.classes_raster(frame, dem_raw, osm, lines_of(set()), areas + strips, buildings, lifts)
    b, _, _ = bake.classes_raster(frame, dem_raw, osm, lines_of(idx), areas + strips, buildings, lifts)
    diff = a ^ b
    cells = int((diff > 0).sum())
    old = unrle(open(os.path.join(d, "classes.bin"), "rb").read())
    assert old.shape == diff.shape, (old.shape, diff.shape)
    new = (old & ~diff) | (b & diff)
    bits = {k: int(((diff & v) > 0).sum()) for k, v in bake.CLASS_BITS.items()}
    km = sum(float(np.hypot(*np.diff(pts_of(rows[i]), axis=0).T).sum()) for i in idx) / 1000
    new_r = dict(r)
    new_r["network"] = [n for i, n in enumerate(rows) if i not in idx]
    out_text = dump(new_r)
    print("%s: %d orphan ways %.2f km removed, network %d -> %d rows; class cells changed %d (%s); resort.json %d -> %d bytes" % (
        rid, len(idx), km, len(rows), len(new_r["network"]), cells, ", ".join("%s %d" % kv for kv in bits.items() if kv[1]),
        len(text.encode("utf-8")), len(out_text.encode("utf-8"))))
    if dry:
        return
    cblob = bake.rle(new)
    ob = os.path.getsize(os.path.join(d, "classes.bin")), os.path.getsize(os.path.join(d, "classes.z"))
    with open(os.path.join(d, "classes.bin"), "wb") as fh:
        fh.write(cblob)
    with open(os.path.join(d, "classes.z"), "wb") as fh:
        fh.write(zlib.compress(cblob, 9))
    with open(os.path.join(d, "resort.json"), "w", encoding="utf-8") as fh:
        fh.write(out_text)
    print("  classes.bin %d -> %d, classes.z %d -> %d" % (ob[0], len(cblob), ob[1], os.path.getsize(os.path.join(d, "classes.z"))))


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    for rid in args:
        one(rid, "--dry" in sys.argv)
