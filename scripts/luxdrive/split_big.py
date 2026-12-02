#!/usr/bin/env python3
"""Split the big Lux Drive data files into parts of at most PART_BYTES.

School web filters (the school iPads) stall or block single binary downloads of several MB: Lux Drive hung on its loading
screen at school while Ski Alpen and MTB (largest file 3.2 MB) loaded. The game fetches <stem>-0.bin, <stem>-1.bin, ... (ending .bin, so they are served as application/octet-stream like every other game file;
"terrain.bin.4" came as application/x-troff-man) in parallel
and joins them (pb/lux-drive/main.js, reader). The whole file stays next to the parts for the bake/probe scripts.

    python3 scripts/luxdrive/split_big.py     # after every bake; writes pb/lux-drive/data/parts.json
"""
import json
import os

DATA = os.path.join(os.path.dirname(__file__), "..", "..", "pb", "lux-drive", "data")
PART_BYTES = 1_500_000
SPLIT_ABOVE = 2_000_000


def part_path(path, i):
    return f"{path[:-4]}-{i}.bin"


def main():
    parts = {}
    for name in sorted(os.listdir(DATA)):
        path = os.path.join(DATA, name)
        if not name.endswith(".bin") or os.path.getsize(path) <= SPLIT_ABOVE:
            continue
        blob = open(path, "rb").read()
        count = (len(blob) + PART_BYTES - 1) // PART_BYTES
        for i in range(count):
            with open(part_path(path, i), "wb") as out:
                out.write(blob[i * PART_BYTES:(i + 1) * PART_BYTES])
        parts[name] = count
        print(f"{name}: {len(blob)} bytes -> {count} parts")
    with open(os.path.join(DATA, "parts.json"), "w") as out:
        json.dump(parts, out)
        out.write("\n")


if __name__ == "__main__":
    main()
