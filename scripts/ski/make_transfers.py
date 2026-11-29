#!/usr/bin/env python3
"""Writes pb/ski/data/<rid>/transfers.json (29 Nov 2026, "connect-all"): the bus / train / shuttle stops and links of a resort.

    ~/Library/Caches/luxtram-work/.venv/bin/python scripts/ski/make_transfers.py <rid> [<rid> ...]

Reads scripts/ski/official/<rid>.transfers.json:
    {"source": "free text printed in the HANDOFF",
     "stops": [{"id": "dd", "name": "Davos Dorf", "osm": "node/286674751", "lonlat": [9.8384, 46.8084], "heading": 0}],
     "links": [{"from": "dd", "to": "dp", "kind": "bus|train|shuttle", "name": "RhB Davos Dorf - Platz", "min": 5, "oneway": false}]}
and writes the same with the stops in the resort frame (x, z in metres): { stops: [{ id, name, x, z, osm }], links }.
Only real stops (OSM highway=bus_stop / railway=station / halt next to the lift station), only real lines; the minutes are the
timetable's ride (a wait is added by the game). The lift stations a stop reaches on foot are found by the nav engine (STOP_R)."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import Frame  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", ".."))


def main():
    for rid in sys.argv[1:]:
        spec = json.load(open(os.path.join(HERE, "official", f"{rid}.transfers.json"), encoding="utf-8"))
        f = Frame(rid)
        stops = []
        ids = set()
        for s in spec["stops"]:
            lon, lat = s["lonlat"]
            x, z = f.to_world(lon, lat)
            assert s["id"] not in ids, s["id"]
            ids.add(s["id"])
            stops.append({"id": s["id"], "name": s["name"], "x": round(float(x), 1), "z": round(float(z), 1), "heading": s.get("heading", 0), "osm": s.get("osm", "")})
        links = []
        for lk in spec["links"]:
            assert lk["from"] in ids and lk["to"] in ids, lk
            links.append({k: lk[k] for k in ("from", "to", "kind", "name", "min") if k in lk} | ({"oneway": True} if lk.get("oneway") else {}))
        out = {"stops": stops, "links": links}
        path = os.path.join(REPO, "pb", "ski", "data", rid, "transfers.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"{rid}: {len(stops)} stops, {len(links)} links -> {path}")
        print("  source:", spec.get("source", ""))


if __name__ == "__main__":
    main()
