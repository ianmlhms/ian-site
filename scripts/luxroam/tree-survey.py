"""Pack ACT 2024 LiDAR tree positions and forest statistics into game tiles."""
import argparse
from collections import Counter, defaultdict
import gzip
import json
import pickle
from pathlib import Path
import sqlite3
import struct

import numpy as np
import shapely as sh

from bundles import OUT, pack
from setbacks import surface_roads

TABLE = 'act2024_lidar_trees_points'
SURVEY = 0x8000
GRID_BYTES = 200
COMPACT = 0x4000
CELL_LIMIT = 40
OPEN_LIMIT = 24


def source(db, bounds):
    columns = 'luref_x, luref_y, tree_height, crown_max, crown_mean, tree_type'
    with sqlite3.connect(db.resolve().as_uri() + '?mode=ro', uri=True) as conn:
        if bounds:
            sql = (f'SELECT {columns} FROM rtree_{TABLE}_geom AS r JOIN {TABLE} AS t ON t.id=r.id '
                   'WHERE r.maxx>=? AND r.minx<=? AND r.maxy>=? AND r.miny<=?')
            yield from conn.execute(sql, bounds)
        else:
            yield from conn.execute(f'SELECT {columns} FROM {TABLE}')


def houses(raw, x, z, tree_bytes):
    _, count = struct.unpack_from('<HH', raw, 10000)
    pos = 10004 + tree_bytes
    for _ in range(count):
        size, faces = struct.unpack_from('<HH', raw, pos + 6)
        pos += 10
        points = np.frombuffer(raw, '<i2', count=size * 2, offset=pos).reshape(-1, 2)
        yield sh.Polygon(points / 10 + (x, z))
        pos += size * 4
        for _ in range(faces):
            vertices, = struct.unpack_from('<H', raw, pos)
            pos += 2 + vertices * 6


def bake(db, commune, stage):
    world = json.loads((OUT / 'world.json').read_text())
    bundles = [(OUT / name).read_bytes() for name in world['bundles']]
    streams = {int(k): bundles[i][p:p + n] for k, (i, p, n) in world['tiles'].items()}
    masks = np.zeros((8000, 10000), dtype=np.uint8)
    covered = set()
    for key, packed in streams.items():
        ix, iz = divmod(key, 100)
        if commune and not (42 <= ix <= 48 and 67 <= iz <= 72):
            continue
        masks[ix * 100:(ix + 1) * 100, iz * 100:(iz + 1) * 100] = np.frombuffer(
            gzip.decompress(packed), 'u1', 10000).reshape(100, 100).T
        covered.add(key)

    road_tree, widths = surface_roads(world)
    # Reserve road verges and forest rims for individual measured trees.
    from rasterio.features import rasterize
    from rasterio import Affine
    lines = road_tree.geometries[widths >= 1.7]
    near_road = rasterize(((p, 1) for p in lines), out_shape=(10000, 8000),
                          transform=Affine.scale(10), all_touched=True, dtype='uint8')
    from scipy.ndimage import maximum_filter
    verge = maximum_filter(near_road, size=7).T
    near_driver = maximum_filter(near_road, size=15).T
    forest = masks == 1
    from scipy.ndimage import minimum_filter
    interior = minimum_filter(forest, size=5) & (verge == 0)
    del verge, near_road, forest

    stats = defaultdict(lambda: np.zeros((100, 3), dtype=np.float64))
    candidates = defaultdict(dict)
    types = Counter()
    bounds = (82000, 89000, 77000, 83000) if commune else None
    for east, north, height, radius, mean, kind in source(db, bounds):
        types[kind] += 1
        if kind not in ('conifer', 'deciduous_green', 'deciduous_red', 'other'):
            continue
        try:
            x, z = float(east) - 40000, 150000 - float(north)
            h, w, average = float(height), float(radius), float(mean)
        except (ValueError, TypeError):
            continue
        if not (0 <= x < 80000 and 0 <= z < 100000 and 2.8 <= h <= 55 and
                0.8 <= average <= w <= 35 and w >= h * 0.15):
            continue
        if kind == 'other' and (h < 3.5 or w < 1.8 or average < 1.1 or w < h * 0.23):
            continue
        ix, iz = int(x // 1000), int(z // 1000)
        key = ix * 100 + iz
        if key not in covered:
            continue
        mx, mz = int(x // 10), int(z // 10)
        conifer = kind == 'conifer'
        if masks[mx, mz] == 1:
            sample = stats[key][int(x % 1000 // 100) * 10 + int(z % 1000 // 100)]
            sample[0] += 1
            sample[1] += h
            sample[2] += conifer
            if interior[mx, mz]:
                continue
        elif masks[mx, mz] == 2:
            continue
        local_x, local_z = x % 1000, z % 1000
        clump = int(local_x // 3) * 334 + int(local_z // 3)
        visible = bool(near_driver[mx, mz] or masks[mx, mz] in (5, 6, 8, 9))
        # Keep road-facing and open specimen trees ahead of crowded interiors.
        row = (visible, h, local_x, local_z, min(w, average * 1.65), conifer)
        local = candidates[key].setdefault(clump, [])
        for i, old in enumerate(local):
            if (local_x - old[2])**2 + (local_z - old[3])**2 < (0.39 * min(row[4], old[4]))**2:
                if row > old:
                    local[i] = row
                break
        else:
            local.append(row)

    count = 0
    for key in sorted(covered):
        raw = gzip.decompress(streams[key])
        x, z = (p * 1000 for p in divmod(key, 100))
        old, = struct.unpack_from('<H', raw, 10000)
        tree_bytes = (old & 0x3fff) * (6 if old & SURVEY and not old & COMPACT else 5) + (GRID_BYTES if old & SURVEY else 0)
        rows = [row for local in candidates[key].values() for row in local]
        kept = bytearray()
        if rows:
            points = sh.points([(x + r[2], z + r[3]) for r in rows])
            blocked = set()
            i, j = road_tree.query(points, predicate='dwithin', distance=30)
            hit = sh.distance(points[i], road_tree.geometries[j]) <= widths[j] + 0.75
            blocked.update(i[hit])
            shapes = list(houses(raw, x, z, tree_bytes))
            if shapes:
                i, _ = sh.STRtree(shapes).query(points, predicate='dwithin', distance=0.65)
                blocked.update(i)
            caps = Counter()
            crowns = defaultdict(list)
            for i in sorted(range(len(rows)), key=rows.__getitem__, reverse=True):
                if i in blocked:
                    continue
                visible, h, xx, zz, w, conifer = rows[i]
                cell = int(xx // 125), int(zz // 125)
                if caps[cell] >= (CELL_LIMIT if visible else OPEN_LIMIT):
                    continue
                gx, gz = int(xx // 10), int(zz // 10)
                if any((xx - ax)**2 + (zz - az)**2 < (0.39 * min(w, aw))**2
                       for dx in (-1, 0, 1) for dz in (-1, 0, 1)
                       for ax, az, aw in crowns.get((gx + dx, gz + dz), ())):
                    continue
                crowns[gx, gz].append((xx, zz, w))
                caps[cell] += 1
                word = (min(7999, round(xx * 8)) | min(7999, round(zz * 8)) << 13 |
                        round(h * 2) << 26 | min(63, round(w * 2)) << 33 | int(conifer) << 39)
                kept.extend(word.to_bytes(5, 'little'))
        n = len(kept) // 5
        count += n
        grid = stats[key]
        samples = np.maximum(1, grid[:, 0])
        forest_data = np.column_stack((grid[:, 1] / samples * 4, grid[:, 2] / samples * 255))
        streams[key] = gzip.compress(raw[:10000] + struct.pack('<H', SURVEY | COMPACT | n) +
                                    raw[10002:10004] + kept + np.rint(forest_data).astype('u1').tobytes() +
                                    raw[10004 + tree_bytes:], compresslevel=6, mtime=0)
    print(dict(types), count, 'individual trees in', len(covered), 'tiles', flush=True)
    if stage:
        temporary = stage.with_suffix('.tmp')
        temporary.write_bytes(pickle.dumps((world, streams), protocol=5))
        temporary.replace(stage)
    else:
        pack(world, streams)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('gpkg', type=Path, nargs='?')
    parser.add_argument('--stage', type=Path)
    parser.add_argument('--apply', type=Path)
    parser.add_argument('--niederanven', action='store_true')
    args = parser.parse_args()
    if args.apply:
        world, streams = pickle.loads(args.apply.read_bytes())
        if world != json.loads((OUT / 'world.json').read_text()):
            raise ValueError('The packed world changed after staging the tree survey')
        pack(world, streams)
    elif args.gpkg:
        bake(args.gpkg, args.niederanven, args.stage)
    else:
        parser.error('Supply a GeoPackage or a staged bake with --apply')
