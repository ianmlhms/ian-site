"""Measure compact roof colours from one local ACT summer RGB orthophoto."""
import argparse
from collections import defaultdict
import gzip
import json
import os
import shutil
import subprocess
from tempfile import TemporaryDirectory
import struct
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np
import rasterio
from rasterio.windows import Window
import shapely as sh

from bundles import OUT, pack

# The national JP2s are single-tile images. Avoid a threaded decode spike
# and decode each overview only once.
os.environ.setdefault('OPJ_NUM_THREADS', '2')
os.environ.setdefault('GDAL_NUM_THREADS', '1')

CATALOGUE = ('https://data.public.lu/api/1/datasets/'
             'orthophoto-officielle-du-grand-duche-de-luxembourg-edition-ete-2025/')


def buildings(raw):
    trees, count = struct.unpack_from('<HH', raw, 10000)
    surveyed = bool(trees & 32768)
    compact = bool(trees & 16384)
    trees &= 16383
    pos = 10004 + trees * (6 if surveyed and not compact else 5) + (200 if surveyed else 0)
    for _ in range(count):
        flags, _, _, _, size, faces = struct.unpack_from('<BBHHHH', raw, pos)
        pos += 10
        points = np.frombuffer(raw, '<i2', count=2 * size, offset=pos).reshape(-1, 2)
        pos += 4 * size
        for _ in range(faces):
            vertices, = struct.unpack_from('<H', raw, pos)
            pos += 2 + 6 * vertices
        yield flags, points, pos


def footprints(raw, origin):
    for flags, points, _ in buildings(raw):
        xy = points / 10 + origin
        xy[:, 1] = 150000 - xy[:, 1]
        xy[:, 0] += 40000
        yield None if flags & 48 else sh.Polygon(xy).buffer(0).buffer(-0.9)


def colour(pixels):
    rgb = pixels.astype(np.float32)
    light = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    r, g, b = rgb.T
    keep = (light >= 19) & (light <= 247)
    keep &= ~((g > r * 1.09) & (g > b * 1.13))
    keep &= ~((b > r * 1.32) & (light < 100))
    if keep.sum() < 12 or keep.mean() < 0.35:
        return None
    rgb, light = rgb[keep], light[keep]
    # The dominant material votes in chromaticity space, where the sunlit
    # and shaded planes of one gable can support the same roof material.
    chroma = rgb / np.maximum(1, rgb.sum(axis=1, keepdims=True))
    bins = np.unique(np.rint(chroma * 32).astype(int), axis=0)
    probe = chroma[::max(1, len(chroma) // 4096)]
    support = (np.max(np.abs(bins[:, None] / 32 - probe[None, :]), axis=2) <= 0.045).sum(axis=1)
    cluster = np.max(np.abs(chroma - bins[support.argmax()] / 32), axis=1) <= 0.045
    group = rgb[cluster]
    if len(group) < max(12, len(rgb) * 0.45):
        return None
    median = np.rint(np.median(group, axis=0)).astype(int)
    spread = np.rint(np.percentile(group, 90, axis=0) - np.percentile(group, 10, axis=0)).astype(int)
    return [int(median @ [65536, 256, 1]), len(group), *spread.tolist()]


def paint_colour(measurement):
    # Palette calibration happens here, after the raw measurements are saved.
    value, _, *_ = measurement
    rgb = np.array([value >> 16, (value >> 8) & 255, value & 255]) / 255
    grey = rgb @ [0.2126, 0.7152, 0.0722]
    neutral = np.interp(grey, [0, 0.10, 0.24, 0.42, 0.66, 1], [0.075, 0.13, 0.23, 0.35, 0.52, 0.72])
    paint = np.clip(neutral + 1.05 * (rgb - grey), 0.055, 0.78)
    r, g, b = np.rint(paint * [31, 63, 31]).astype(int)
    return int(r << 11 | g << 5 | b)


def streams(world):
    bundles = [(OUT / name).read_bytes() for name in world['bundles']]
    return {
        int(key): bundles[file][start:start + size]
        for key, (file, start, size) in world['tiles'].items()
    }


def packed_world():
    return streams(json.loads((OUT / 'world.json').read_text()))


def tile_windows(photo, packed_tiles):
    bounds = sh.box(*photo.bounds)
    for key, packed in packed_tiles.items():
        x, z = np.array(divmod(key, 100)) * 1000
        tile = sh.box(40000 + x - 80, 149000 - z - 80, 41000 + x + 80, 150000 - z + 80)
        if not bounds.intersects(tile):
            continue
        roofs = list(footprints(gzip.decompress(packed), (x, z)))
        windows = [p for p in roofs if p is not None and not p.is_empty and bounds.intersects(p)]
        if not windows:
            continue
        window = photo.window(*sh.total_bounds(windows))
        left = max(0, int(np.floor(window.col_off)))
        top = max(0, int(np.floor(window.row_off)))
        right = min(photo.width, int(np.ceil(window.col_off + window.width)))
        bottom = min(photo.height, int(np.ceil(window.row_off + window.height)))
        if left < right and top < bottom:
            yield key, roofs, (left, top, right, bottom)


def measure_tile(photo, roofs, window, raster):
    left, top, right, bottom = window
    affine = photo.window_transform(Window(left, top, right - left, bottom - top))
    inverse = ~affine
    height, width = raster.shape[:2]
    found = {}
    for i, roof in enumerate(roofs):
        if roof is None or roof.is_empty:
            continue
        west, south, east, north = roof.bounds
        u, v = inverse * (west, north)
        U, V = inverse * (east, south)
        cols = np.arange(max(0, int(np.floor(u))), min(width, int(np.ceil(U))))
        rows = np.arange(max(0, int(np.floor(v))), min(height, int(np.ceil(V))))
        c, r = np.meshgrid(cols, rows)
        X, Y = affine * (c + 0.5, r + 0.5)
        pixels = raster[r, c][sh.contains_xy(roof, X, Y)]
        pixels = pixels[np.any(pixels != 0, axis=1)]
        if len(pixels) < 12:
            continue
        value = colour(pixels)
        if value:
            found[i] = value
    return found


def measure_large(image, photo, tiles, result):
    # A single JPEG2000 tile can cover more than a billion overview pixels.
    # Decode only the groups of kilometre windows that contain buildings.
    native = rasterio.open(image)
    groups = defaultdict(list)
    for key, roofs, bounds in tiles:
        groups[(bounds[0] // 7500, bounds[1] // 7500)].append((key, roofs, bounds))
    with native, TemporaryDirectory(prefix='jp2-roof-', dir=image.parent) as temp:
        dest = Path(temp) / 'region.ppm'
        for windows in groups.values():
            l = min(box[0] for _, _, box in windows)
            t = min(box[1] for _, _, box in windows)
            r = max(box[2] for _, _, box in windows)
            b = max(box[3] for _, _, box in windows)
            if shutil.disk_usage(image.parent).free < 25_000_000_000 + 3 * (r - l) * (b - t):
                raise RuntimeError(f'Insufficient disk space for the overview of {image.name}')
            area = f'{l * 4},{t * 4},{min(r * 4, native.width)},{min(b * 4, native.height)}'
            subprocess.run(['opj_decompress', '-quiet', '-threads', '1', '-r', '2',
                            '-d', area, '-i', str(image), '-o', str(dest)], check=True)
            with dest.open('rb') as ppm:
                if ppm.readline().strip() != b'P6':
                    raise ValueError(f'Unexpected OpenJPEG raster in {dest}')
                dimensions = ppm.readline()
                while dimensions.startswith(b'#'):
                    dimensions = ppm.readline()
                width, height = map(int, dimensions.split())
                if ppm.readline().strip() != b'255':
                    raise ValueError(f'Unexpected OpenJPEG sample depth in {dest}')
                raster = np.memmap(ppm, 'u1', mode='r', offset=ppm.tell(), shape=(height, width, 3))
            if (width, height) != (r - l, b - t):
                raise ValueError(f'OpenJPEG crop size mismatch for {image.name}')
            for key, roofs, window in windows:
                x, y, X, Y = window
                found = measure_tile(photo, roofs, window, raster[y - t:Y - t, x - l:X - l])
                if found:
                    result[key] = found
            del raster
            dest.unlink()


def measure(image, destination, packed_tiles=None):
    if packed_tiles is None:
        packed_tiles = packed_world()
    result = {}
    with rasterio.open(image, overview_level=1) as photo:
        if photo.crs.to_epsg() != 2169 and not photo.crs.to_wkt().startswith('PROJCS["LUREF / Luxembourg TM"'):
            raise ValueError(f'Unexpected photo CRS {photo.crs}')
        tiles = tile_windows(photo, packed_tiles)
        if photo.width * photo.height > 540_000_000 and shutil.which('opj_decompress'):
            measure_large(image, photo, tiles, result)
        else:
            overview = photo.read((1, 2, 3)).transpose(1, 2, 0)
            for key, roofs, window in tiles:
                x, y, X, Y = window
                found = measure_tile(photo, roofs, window, overview[y:Y, x:X])
                if found:
                    result[key] = found
    tmp = destination.with_suffix('.tmp')
    tmp.write_text(json.dumps(result, separators=(',', ':')))
    tmp.replace(destination)
    print(image.name, sum(map(len, result.values())), 'roofs', flush=True)


def apply(results):
    world = json.loads((OUT / 'world.json').read_text())
    choice = {}
    for path in results:
        if path.name == 'ortho.json':
            continue
        for key, roofs in json.loads(path.read_text()).items():
            tile = choice.setdefault(int(key), {})
            for ordinal, sample in roofs.items():
                ordinal = int(ordinal)
                if ordinal not in tile or sample[1] > tile[ordinal][1]:
                    tile[ordinal] = sample
    data = streams(world)
    for key, stream in data.items():
        roofs = choice.get(key)
        raw = gzip.decompress(stream)
        count, = struct.unpack_from('<H', raw, 10002)
        end = 0
        for _, _, end in buildings(raw):
            pass
        if not count:
            continue
        if len(raw) not in (end, end + 2 * count):
            raise ValueError(f'Unexpected tile length for {key}')
        if roofs:
            colours = struct.pack(f'<{count}H', *(paint_colour(roofs[i]) if i in roofs else 0 for i in range(count)))
        elif len(raw) != end:
            colours = b''
        else:
            continue
        data[key] = gzip.compress(raw[:end] + colours, compresslevel=6, mtime=0)
    pack(world, data)
    print(sum(map(len, choice.values())), 'measured roofs')


def communes(work, only):
    work.mkdir(parents=True, exist_ok=True)
    metadata = work / 'ortho.json'
    if not metadata.exists():
        urlretrieve(CATALOGUE, metadata)
    sources = json.loads(metadata.read_text())
    if sources['license'] != 'cc-zero':
        raise ValueError('Unexpected orthophoto licence')
    resources = sorted((r for r in sources['resources'] if '-rgb-' in r['title']),
                       key=lambda r: r['title'])
    packed_tiles = packed_world()
    for resource in resources:
        name = Path(resource['title']).stem.split('-rgb-', 1)[1]
        if only and name not in only:
            continue
        result = work / (name + '.json')
        image = result.with_suffix('.jp2')
        if result.exists():
            continue
        expected = resource['filesize']
        present = image.stat().st_size if image.exists() else 0
        if present != expected:
            if shutil.disk_usage(work).free < 25_000_000_000 + expected:
                raise RuntimeError(f'Insufficient disk space for {name}')
            print('Downloading', name, expected, 'bytes', flush=True)
            subprocess.run(['curl', '--fail', '--location', '--silent', '--show-error',
                            '--retry', '3', '--continue-at', '-', resource['url'],
                            '--output', str(image)], check=True)
            if image.stat().st_size != expected:
                raise ValueError(f'Unexpected file size for {name}')
        measure(image, result, packed_tiles)
        image.unlink()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest='mode', required=True)
    sample = modes.add_parser('measure')
    sample.add_argument('image', type=Path)
    sample.add_argument('result', type=Path)
    install = modes.add_parser('apply')
    install.add_argument('results', nargs='+', type=Path)
    batch = modes.add_parser('communes')
    batch.add_argument('work', type=Path)
    batch.add_argument('names', nargs='*')
    args = parser.parse_args()
    if args.mode == 'measure':
        measure(args.image, args.result)
    elif args.mode == 'apply':
        apply(sorted(args.results))
    else:
        communes(args.work, set(args.names))
