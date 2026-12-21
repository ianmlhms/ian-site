#!/usr/bin/env python3
"""Distance from every hotel pin to the nearest mapped beach (OpenStreetMap natural=beach).

Reads the hotel pins from <src>/geo/coords.json and manual.json (the same pins the map uses), asks the public
Overpass API for the beaches around each group of hotels and writes <src>/geo/beach.json:

    {hotel id: metres to the nearest beach, rounded to 50 m}   (only hotels with a beach within MAX_M)

A hotel that is missing from the file has no mapped beach within MAX_M; OSM is volunteer data, so a beach can
be missing there too. The answers are cached per group in <src>/geo/beach-cache.json (private, outside the repo),
so a re-run only asks for groups whose pins changed. Be gentle to the free service: one request every few seconds.

    python3 scripts/hotels/beaches.py [--src DIR] [--limit N]
"""
import argparse
import json
import math
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_SRC = os.path.expanduser("~/Library/CloudStorage/OneDrive-Mulheims/hotel-atlas")
ENDPOINTS = ["https://overpass.openstreetmap.fr/api/interpreter", "https://lz4.overpass-api.de/api/interpreter"]
USER_AGENT = "hotel-atlas-beach-distance/1.0"
MAX_M = 10_000      # the widest radius the filter offers
CELL = 0.25         # degrees; hotels in the same cell share one query
PAUSE = 4           # seconds between requests
ROUND_M = 50
EARTH = 6_371_000


def load_pins(src):
    pins = {}
    for name in ("coords.json", "manual.json"):
        path = os.path.join(src, "geo", name)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as handle:
            for rid, point in json.load(handle).items():
                if isinstance(point, list) and len(point) >= 2 and all(isinstance(v, (int, float)) for v in point[:2]):
                    pins[rid] = (float(point[0]), float(point[1]))
    return pins


def project(lat, lon, lat0, lon0):
    """Metres east / north of (lat0, lon0); fine for the ten kilometres around a hotel."""
    x = math.radians(lon - lon0) * math.cos(math.radians(lat0)) * EARTH
    y = math.radians(lat - lat0) * EARTH
    return x, y


def segment_distance(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    length = dx * dx + dy * dy
    t = 0 if length == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / length))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def lines(element):
    """The vertex lists of a beach: a node is one point, a way one line, a relation one line per member."""
    if element["type"] == "node":
        yield [(element["lat"], element["lon"])]
    elif element["type"] == "way":
        yield [(p["lat"], p["lon"]) for p in element.get("geometry", [])]
    else:
        for member in element.get("members", []):
            if member.get("geometry"):
                yield [(p["lat"], p["lon"]) for p in member["geometry"]]


def nearest(lat, lon, beaches):
    best = None
    for element in beaches:
        for line in lines(element):
            pts = [project(a, b, lat, lon) for a, b in line]
            if len(pts) == 1:
                d = math.hypot(*pts[0])
            else:
                d = min(segment_distance(0, 0, *pts[i], *pts[i + 1]) for i in range(len(pts) - 1))
            if best is None or d < best:
                best = d
    return best


def overpass(box):
    south, west, north, east = box
    query = (f'[out:json][timeout:120];(nwr["natural"="beach"]({south:.4f},{west:.4f},{north:.4f},{east:.4f}););out geom;')
    body = urllib.parse.urlencode({"data": query}).encode()
    last = None
    for attempt in range(6):
        endpoint = ENDPOINTS[attempt % len(ENDPOINTS)]
        try:
            request = urllib.request.Request(endpoint, data=body, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=180) as response:
                return json.loads(response.read())["elements"]
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as error:
            last = error
            time.sleep(PAUSE * (attempt + 2))
    raise RuntimeError(f"Overpass failed for {box}: {last}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=DEFAULT_SRC)
    parser.add_argument("--limit", type=int, default=0, help="only the first N groups (testing)")
    args = parser.parse_args()
    pins = load_pins(args.src)
    cache_path = os.path.join(args.src, "geo", "beach-cache.json")
    cache = json.load(open(cache_path, encoding="utf-8")) if os.path.exists(cache_path) else {}

    groups = {}
    for rid, (lat, lon) in pins.items():
        groups.setdefault((math.floor(lat / CELL), math.floor(lon / CELL)), {})[rid] = [round(lat, 4), round(lon, 4)]
    print(f"{len(pins)} pins in {len(groups)} groups", file=sys.stderr)

    todo = 0
    failed = []
    for number, (key, members) in enumerate(sorted(groups.items()), 1):
        name = f"{key[0]},{key[1]}"
        if cache.get(name, {}).get("pins") == members:
            continue
        if args.limit and todo >= args.limit:
            break
        todo += 1
        margin_lat = MAX_M / 111_000
        lats = [p[0] for p in members.values()]
        lons = [p[1] for p in members.values()]
        mid = (min(lats) + max(lats)) / 2
        margin_lon = margin_lat / max(0.2, math.cos(math.radians(mid)))
        try:
            beaches = overpass((min(lats) - margin_lat, min(lons) - margin_lon, max(lats) + margin_lat, max(lons) + margin_lon))
        except RuntimeError as error:
            failed.append(name)
            print(f"[{number}/{len(groups)}] group {name}: {error}", file=sys.stderr)
            continue
        found = {}
        for rid, (lat, lon) in members.items():
            d = nearest(lat, lon, beaches)
            if d is not None and d <= MAX_M:
                found[rid] = int(round(d / ROUND_M) * ROUND_M)
        cache[name] = {"pins": members, "beaches": len(beaches), "d": found}
        with open(cache_path, "w", encoding="utf-8") as handle:
            json.dump(cache, handle, ensure_ascii=False)
        print(f"[{number}/{len(groups)}] group {name}: {len(members)} hotels, {len(beaches)} beaches, {len(found)} within {MAX_M // 1000} km",
              file=sys.stderr)
        time.sleep(PAUSE)

    if failed:
        sys.exit(f"{len(failed)} groups failed; beach.json not written, run again (finished groups are cached)")

    result = {}
    for name, entry in cache.items():
        for rid, d in entry["d"].items():
            if rid in pins:
                result[rid] = d
    with open(os.path.join(args.src, "geo", "beach.json"), "w", encoding="utf-8") as handle:
        json.dump(dict(sorted(result.items())), handle, ensure_ascii=False, indent=0)
    print(f"{len(result)} of {len(pins)} hotels have a mapped beach within {MAX_M // 1000} km", file=sys.stderr)


if __name__ == "__main__":
    main()
