Run from the worktree root on Ian's Mac. Inputs are the Geofabrik OSM Luxembourg extract and SRTM GeoTIFFs in the sibling zuch-work cache. Output is derived OSM data under ODbL 1.0.

```sh
export C="$HOME/Library/Caches/luxroam-work"
mkdir -p "$C"
export UV_CACHE_DIR="$C/uv"
uv venv --python 3.13 "$C/env"
uv pip install --python "$C/env/bin/python" osmium numpy scipy rasterio shapely pyproj
"$C/env/bin/python" scripts/luxroam/extract.py
"$C/env/bin/python" scripts/luxroam/bake.py
```

The first pass caches features for repeat bakes. The manifest orders gzip stream fragments. The DEM stores signed quarter-metre row deltas. Graph indices refer to shared junctions. Place anchors use the largest strongly connected component so each selectable start can route to every destination. Kilometre files contain a 100 × 100 paint mask followed by building rings in local decimetres.
