"""Fit roadside ACT walls and their entire roof to the baked carriageway.

An OSM lane count implies a nominal road width. On older streets the implied
width can put part of a building in a through lane. A small affine adjustment
of the frontage keeps the surveyed planes joined and the far wall in place.
"""

import gzip
import struct
from collections import Counter

import numpy as np
import shapely as sh
from bundles import OUT


def surface_roads(manifest):
    raw = gzip.decompress(
        b"".join((OUT / name).read_bytes() for name in manifest["graph"])
    )
    n, m = struct.unpack_from("<II", raw)
    xy = np.ndarray((n, 2), "<i4", raw, 8, strides=(11, 4)) / 10
    offset = 8 + n * 11
    ab = np.ndarray((m, 2), "<u4", raw, offset, strides=(15, 4))
    width = np.ndarray((m,), "u1", raw, offset + 8, strides=(15,)) / 20
    flags = np.ndarray((m,), "u1", raw, offset + 10, strides=(15,))
    ground = (flags & 96 == 0) & (flags % 16 < 9) & (width > 0.9)
    lines = sh.linestrings(xy[ab[ground]])
    return sh.STRtree(lines), width[ground]


def corner(raw, pos, original, lines, widths, origin):
    # A building inside a tight bend can have constraints on three sides.
    # Keep the largest piece outside the kerbs and use the hip/flat roof
    # fallback on its new footprint. A clipped plane would leave an open gable.
    cut = sh.union_all(sh.buffer(lines, widths + 0.32, quad_segs=12))
    poly = sh.Polygon(original).buffer(0).difference(cut)
    if poly.is_empty:
        return b""
    part = max(sh.get_parts(poly), key=lambda p: p.area)
    if part.area < 5:
        return b""
    ring = sh.get_coordinates(part.simplify(0.08).exterior)[:-1]
    points = np.rint((ring - origin) * 10).astype("<i2")
    return (
        raw[pos - 10 : pos - 4] + struct.pack("<HH", len(points), 0) + points.tobytes()
    )


def adjust(buf, origin, transforms, p, n, stride):
    xy = np.ndarray((n, 2), "<i2", buf, p, strides=(stride, 2))
    points = xy / 10 + origin
    for unit, front, rate, offset in transforms:
        points += (offset - rate * (points @ unit - front))[:, None] * unit
    xy[:] = np.rint((points - origin) * 10)


def setbacks(tiles, manifest):
    roads, width = surface_roads(manifest)
    stats = Counter()
    # The complete graph and a packed set of footprints fit in memory.
    # Batch the distance queries so we only open roofs that need adjusting.
    result = {}
    for key, raw in tiles.items():
        trees, count = struct.unpack_from("<HH", raw)
        if not count:
            result[key] = raw
            continue
        origin = np.array(divmod(key, 100)) * 1000
        p = 4 + 5 * trees
        rows, shapes = [], []
        for _ in range(count):
            verts, faces = struct.unpack_from("<HH", raw, p + 6)
            p += 10
            ring = np.frombuffer(raw, "<i2", 2 * verts, p).reshape(-1, 2) / 10 + origin
            rows.append((p, verts, faces, ring))
            shapes.append(sh.Polygon(ring))
            p += 4 * verts
            for _ in range(faces):
                p += 2 + struct.unpack_from("<H", raw, p)[0] * 6
        assert p == len(raw)
        shapes = np.array(shapes)
        i, j = roads.query(shapes, predicate="dwithin", distance=13)
        dist = sh.distance(shapes[i], roads.geometries[j])
        conflicts = {}
        affected = set(i[dist < width[j] + 0.12])
        for a, b, d in zip(i, j, dist):
            if a in affected and d < width[b] + 5:
                conflicts.setdefault(a, []).append(b)
        if not conflicts:
            result[key] = raw
            continue
        buf = bytearray(raw)
        replacements = []
        for a, near in conflicts.items():
            pos, verts, faces, original = rows[a]
            pts = original
            # Find a separating direction at the nearest wall. Each step
            # preserves lines, shared roof edges and heights. Corners can
            # require a second pass for the other street.
            transforms = []
            for _ in range(8):
                shape = sh.Polygon(pts)
                gap, b = max(
                    (width[b] - shape.distance(roads.geometries[b]), b) for b in near
                )
                if gap < -0.12:
                    break
                segment = sh.shortest_line(roads.geometries[b], shape)
                direction = np.diff(sh.get_coordinates(segment), axis=0)[0]
                length = np.linalg.norm(direction)
                if length < 0.01:
                    # The street and wall sometimes touch after rounding
                    # both surveys to decimetres. Use the outward normal.
                    start, end = sh.get_coordinates(roads.geometries[b])
                    dx, dz = end - start
                    direction = np.array([-dz, dx])
                    length = np.linalg.norm(direction)
                    if length < 0.01:
                        break
                    if np.dot(direction, pts.mean(axis=0) - start) < 0:
                        direction *= -1
                    gap = width[b] - ((pts - start) @ direction).min() / length
                unit = direction / length
                depth = pts @ unit
                size = np.ptp(depth)
                offset = gap + 0.25
                if size < 0.5 or offset > 5:
                    stats["large discrepancy"] += 1
                    break
                rate = min(0.38, offset / size)
                transform = unit, depth.min(), rate, offset
                transforms.append(transform)
                pts = pts + (offset - rate * (depth - depth.min()))[:, None] * unit
            largest = np.max(np.linalg.norm(pts - original, axis=1))
            check = sh.Polygon(np.round(pts, 1))
            if (
                largest > 5.2
                or check.area < 0.35 * shapes[a].area
                or not check.is_valid
                or (sh.distance(check, roads.geometries[near]) < width[near]).any()
            ):
                data = corner(
                    raw, pos, original, roads.geometries[near], width[near], origin
                )
                end = rows[a + 1][0] - 10 if a + 1 < len(rows) else len(raw)
                replacements.append((pos - 10, end, data))
                if data:
                    stats["corners"] += 1
                else:
                    count -= 1
                    stats["entirely in road"] += 1
                continue
            stats["adjusted"] += 1
            stats["over two metres"] += int(largest > 2)

            adjust(buf, origin, transforms, pos, verts, 4)
            pos += verts * 4
            for _ in range(faces):
                n = struct.unpack_from("<H", raw, pos)[0]
                adjust(buf, origin, transforms, pos + 2, n, 6)
                pos += 2 + 6 * n
        for start, end, data in sorted(replacements, reverse=True):
            buf[start:end] = data
        struct.pack_into("<H", buf, 2, count)
        result[key] = bytes(buf)
    print("Roadside clearance", dict(stats))
    return result
