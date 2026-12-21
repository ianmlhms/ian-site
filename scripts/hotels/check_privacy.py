#!/usr/bin/env python3
"""Privacy grep over the published Hotel Atlas data (local files or the live site).

    python3 scripts/hotels/check_privacy.py                    # hotels/data/*.json in this repo
    python3 scripts/hotels/check_privacy.py --live https://ian.lu/hotels/

Fails (exit 1) when any text field contains a name, a relation, an age, a stay / trip hint, a way the data was found or
a review excerpt longer than 15 words. URLs are skipped (a host name may contain a word by accident).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.request

from export import ALL_MONTHS, size_limit, valid_beach, valid_fact, valid_website

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(REPO, "hotels", "data")
FORBIDDEN = re.compile(
    r"ownstay|our stay|we stayed|\bian\b|\bquinn\b|\bmaureen\b|\braoul\b|mulheim|\bpapa\b|\bmama\b|\bmum\b|\bmom\b|\bdad\b|teen"
    r"|\bkids?\b|\b(?:my|our|his|her) son\b|12-year|\b12\+|\b12-17\b|(?<![\w-])(?:the|this|our|your|my) family\b(?![- ]\w)|\bfamilies with\b"
    r"|\bwe\b|\bour\b|\bours\b|\bmy\b|\bstayed\b|\bbooked\b|\bparents?\b|youngster"
    r"|luxair|connector|snippet|existing record|hotels\.json|claude|\bllm\b|\bagent\b|\bbatch\b|\bbrief\b",
    re.I,
)
URL = re.compile(r"https?://\S+")


def strings(node, path=""):
    if isinstance(node, str):
        yield path, node
    elif isinstance(node, list):
        for item in node:
            yield from strings(item, path)
    elif isinstance(node, dict):
        for key, value in node.items():
            yield from strings(value, f"{path}.{key}" if path else key)


def load(source):
    if source.startswith("http"):
        base = source.rstrip("/") + "/data/"
        html = urllib.request.urlopen(urllib.request.Request(source, headers={"User-Agent": "hotel-check"}), timeout=30).read().decode()
        version = re.search(r'name="hotels-data" content="([0-9a-f]+)"', html).group(1)
        def fetch(name):
            with urllib.request.urlopen(f"{base}{name}.{version}.json", timeout=60) as response:
                body = response.read()
            return json.loads(body), len(body)

        files = {"index": fetch("index")}
        index = files["index"][0]
        for name in [*index["chunks"], index["geo"], index.get("trip"), index.get("beach")]:
            if name:
                files[name] = fetch(name)
        return files
    files = {}
    for name in sorted(os.listdir(source)):
        if name.endswith(".json"):
            with open(os.path.join(source, name), "rb") as handle:
                body = handle.read()
            files[name] = json.loads(body), len(body)
    return files


def check_trip(files, index, suffix, problems):
    name = index.get("trip")
    if not name:
        return
    data = files.get(name + suffix, (None, 0))[0]
    ids = {hotel["i"] for hotel in index["hotels"]}
    if not isinstance(data, dict) or set(data) != ids:
        problems.append((name, "", "trip facts must cover exactly the published hotel ids", ""))
        return
    for rid, row in data.items():
        if not isinstance(row, list) or len(row) != 3 or not all(
            valid_fact(value, limit) for value, limit in zip(row, (ALL_MONTHS, 1, 1))
        ):
            problems.append((name, rid, "invalid trip fact values", ""))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", help="page URL, e.g. https://ian.lu/hotels/")
    args = parser.parse_args()
    files = load(args.live or DATA)
    problems, checked = [], 0
    index_names = [name for name in files if name.split(".")[0] == "index"]
    if len(index_names) != 1:
        sys.exit("expected exactly one published hotel index")
    index_name = index_names[0]
    index = files[index_name][0]
    suffix = index_name[len("index"):]
    check_trip(files, index, suffix, problems)
    ids = {hotel["i"] for hotel in index["hotels"]}
    if index.get("beach") != "beach" or "beach" + suffix not in files:
        problems.append(("beach", "", "missing beach file or index reference", ""))
    for name, (data, size) in files.items():
        kind = name.split(".")[0]
        limit = size_limit(kind)
        if size > limit:
            problems.append((name, "", f"{size} bytes exceeds {limit}", ""))
        if kind == "beach" and not valid_beach(data, ids):
            problems.append((name, "", "expected published hotel ids and integer distances in 0..10000 metres", ""))
        if kind.startswith("d-"):
            for rid, detail in data.items():
                if "web" in detail and not valid_website(detail["web"]):
                    problems.append((name, rid, "invalid hotel website", ""))
        for path, text in strings(data):
            if path.endswith((".src", "tau", "bku")) or URL.fullmatch(text):
                continue
            checked += 1
            for match in FORBIDDEN.finditer(URL.sub("", text)):
                problems.append((name, path, match.group(0), text[:120]))
            if path.endswith(".q") and len(text.split()) > 15 and not URL.match(text) and not re.match(r"^[A-Z][a-z]+ 20\d\d$", text):
                problems.append((name, path, "excerpt > 15 words", text[:120]))
    raw = json.dumps({name: data for name, (data, _) in files.items()}, ensure_ascii=False)
    for needle in ("ownStay", "Our stay", "our stay"):
        if needle in raw:
            problems.append(("all", "", needle, ""))
    print(f"{len(files)} files, {checked} text fields checked, {len(problems)} problems")
    for item in problems[:40]:
        print("  ", item)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
