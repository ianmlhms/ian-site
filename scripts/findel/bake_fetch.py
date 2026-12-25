#!/usr/bin/env python3
"""Fetch the open Luxembourg LiDAR 2024 models (key-free COGs, CC0) as .npy grids in EPSG:2169 for bake_world.py.

Usage: bake_fetch.py <lidar folder>      needs numpy, rasterio, pyproj
  mid_*: 4 m cells, 16.8 km box; far_*: 24 m cells to the horizon. dtm = ground, dsm = with trees and roofs.
"""
import json, sys
from pathlib import Path
import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.windows import from_bounds
from pyproj import Transformer

WORK = Path(sys.argv[1]); WORK.mkdir(parents=True, exist_ok=True)
SITE = json.loads((Path(__file__).resolve().parents[2] / "pb/findel/data/site.json").read_text())
COG = "https://download.data.public.lu/resources/bd-l-lidar2024-releve-3d-du-territoire-luxembourgeois/20241223-093912/"
e0, n0 = Transformer.from_crs(4326, 2169, always_xy=True).transform(SITE["lon0"], SITE["lat0"])
for name, half, cell in (("mid", 8400, 4), ("far", 15000, 24)):
    size = 2 * half // cell
    for kind, tif in (("dtm", "MNT_Lidar2024.tif"), ("dsm", "MNS_Lidar2024.tif")):
        with rasterio.open(COG + tif) as ds:
            win = from_bounds(e0 - half, n0 - half, e0 + half, n0 + half, ds.transform)
            a = ds.read(1, window=win, out_shape=(size, size), boundless=True, fill_value=-9999, resampling=Resampling.average if kind == "dtm" else Resampling.nearest)
        np.save(WORK / f"{name}_{kind}.npy", a.astype(np.float32))
        good = a[a > -1000]
        print(name, kind, a.shape, float(good.min()), float(good.max()), "nodata", float((a < -1000).mean()), flush=True)
(WORK / "origin.json").write_text(json.dumps({"e0": e0, "n0": n0}))
