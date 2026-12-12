#!/usr/bin/env python3
"""Hotel Atlas: the hotel's own website, from the OpenStreetMap object the geocoder matched.

    python3 scripts/hotels/websites.py [--src PATH]

Reads <src>/geo/coords.json (entries with an OSM ref such as "W123", written by geocode.py), asks Nominatim's lookup
endpoint for their tags in batches of 50 (1 request per second, generic User-Agent, cached), and writes
<src>/geo/websites.json: {hotel id: "https://..."} from the website / contact:website / url tags.
Only plain http(s) addresses are kept; booking platforms are left out (they are not the hotel's own site).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

DEFAULT_SRC = os.path.expanduser("~/Library/CloudStorage/OneDrive-Mulheims/hotel-atlas")
ENDPOINT = "https://nominatim.openstreetmap.org/lookup"
USER_AGENT = "hotel-atlas-map-geocoder/1.0 (static site build, one-off)"
MIN_INTERVAL_S = 1.1
BATCH = 50
TAGS = ("website", "contact:website", "url")
NOT_OWN_SITE = re.compile(r"booking\.com|expedia|tripadvisor|hotels\.com|agoda|airbnb|facebook\.com|instagram\.com|google\.", re.I)
URL = re.compile(r"^https?://[^\s\"'<>]+$")


def clean(value):
    url = (value or "").strip().split(";")[0].strip()
    if url and not url.startswith(("http://", "https://")):
        url = "https://" + url
    return url if URL.match(url) and not NOT_OWN_SITE.search(url) else None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=DEFAULT_SRC)
    args = parser.parse_args()
    geo = os.path.join(args.src, "geo")
    coords = json.load(open(os.path.join(geo, "coords.json"), encoding="utf-8"))
    refs = {v[3]: hid for hid, v in coords.items() if len(v) > 3 and isinstance(v[3], str) and re.match(r"^[NWR]\d+$", v[3])}
    cache_path = os.path.join(geo, "lookup-cache.json")
    cache = json.load(open(cache_path, encoding="utf-8")) if os.path.exists(cache_path) else {}
    todo = [ref for ref in sorted(refs) if ref not in cache]
    last, sent = 0.0, 0
    for start in range(0, len(todo), BATCH):
        batch = todo[start:start + BATCH]
        wait = MIN_INTERVAL_S - (time.monotonic() - last)
        if wait > 0:
            time.sleep(wait)
        query = urllib.parse.urlencode({"osm_ids": ",".join(batch), "format": "jsonv2", "extratags": "1"})
        request = urllib.request.Request(f"{ENDPOINT}?{query}", headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                results = json.load(response)
        except Exception as error:      # keep what we have; a re-run asks only for the missing refs
            print(f"lookup failed for batch {start // BATCH}: {error}", file=sys.stderr)
            break
        finally:
            last = time.monotonic()
        sent += 1
        found = {f"{(r.get('osm_type') or ' ')[0].upper()}{r.get('osm_id')}": (r.get("extratags") or {}) for r in results}
        for ref in batch:
            cache[ref] = found.get(ref, {})
    with open(cache_path + ".tmp", "w", encoding="utf-8") as handle:
        json.dump(cache, handle, ensure_ascii=False)
    os.replace(cache_path + ".tmp", cache_path)
    websites = {}
    for ref, hid in refs.items():
        tags = cache.get(ref) or {}
        url = next((clean(tags.get(tag)) for tag in TAGS if clean(tags.get(tag))), None)
        if url:
            websites[hid] = url
    with open(os.path.join(geo, "websites.json"), "w", encoding="utf-8") as handle:
        json.dump(dict(sorted(websites.items())), handle, ensure_ascii=False, indent=0)
    print(f"{len(refs)} OSM objects, {sent} requests sent, {len(websites)} hotel websites")


if __name__ == "__main__":
    main()
