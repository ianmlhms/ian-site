"""ACT 2023 v2, CC0. Adapted from Zuch's build_station_patch.lod2_gml.
Read just the CityGML member. Cache validated members outside the worktree.
"""
import json
import os
import shutil
import time
import zipfile
from pathlib import Path
import requests

C = Path(os.environ["C"])
CACHE = C / "lod2"
API = "https://data.public.lu/api/1/datasets/base-de-donnees-nationale-des-batiments-3d-2023/"
PREFIX = "act2023v2-bati3d-"
PATHS = [C.parent / "zuch-work/lod2", C.parent / "luxtram-work/geo/lod2", CACHE]


def catalogue():
    CACHE.mkdir(exist_ok=True)
    file = next((p/"dataset.json" for p in PATHS if (p/"dataset.json").exists()), None)
    if not file:
        file = CACHE/"dataset.json"
        r = requests.get(API, timeout=60)
        r.raise_for_status()
        file.write_bytes(r.content)
    for r in json.loads(file.read_text())["resources"]:
        name = r["url"].split("/")[-1]
        if name.startswith(PREFIX) and name.endswith(".zip"):
            yield name[len(PREFIX):-4], r["url"], r["filesize"]


def local(name):
    return next((p/(name+".gml") for p in PATHS if (p/(name+".gml")).is_file()), None)


class RangeFile:
    def __init__(self, url, size):
        self.url = url
        self.size = size
        self.pos = self.start = 0
        self.buffer = b""
        self.http = requests.Session()

    def seekable(self):
        return True

    def seek(self, pos, how=0):
        self.pos = [0, self.pos, self.size][how]+pos
        return self.pos

    def tell(self):
        return self.pos

    def read(self, n=-1):
        if n < 0:
            n = self.size-self.pos
        if n <= 0 or self.pos >= self.size:
            return b""
        i = self.pos-self.start
        if i < 0 or i+n > len(self.buffer):
            a = self.pos
            if a > self.size-262144:
                a = max(0, self.size-262144)
            b = min(a+max(n, 2**22), self.size)-1
            r = self.http.get(self.url, headers={"Range":f"bytes={a}-{b}"}, timeout=90, stream=True)
            with r:
                r.raise_for_status()
                if r.status_code != 206 or not r.headers.get("Content-Range", "").startswith(f"bytes {a}-{b}/"):
                    raise IOError(f"zip range rejected {r.status_code} {r.headers.get('Content-Range')}")
                self.buffer = r.content
            self.start = a
            i = self.pos-a
        data = self.buffer[i:i+n]
        self.pos += len(data)
        return data


def download(name, url, size):
    tmp = CACHE/(name+".part")
    src = RangeFile(url, size)
    with zipfile.ZipFile(src) as z:
        info = max((i for i in z.infolist() if i.filename.lower().endswith(".gml")), key=lambda i:i.file_size)
        src.buffer = b""
        with z.open(info) as r, tmp.open("wb") as w:
            shutil.copyfileobj(r, w, 1<<20)
        assert info.file_size == tmp.stat().st_size
    tmp.replace(CACHE/(name+".gml"))
    return info.compress_size


if __name__ == "__main__":
    total = used = downloaded = 0
    failed = []
    for name,url,size in catalogue():
        if local(name):
            used += 1
            continue
        for attempt in range(3):
            try:
                total += download(name,url,size)
                downloaded += 1
                print(name, downloaded, total, flush=True)
                break
            except (OSError, zipfile.BadZipFile) as e:
                print(name, attempt, e, flush=True)
                time.sleep(2**attempt)
        else:
            failed.append(name)
    print("reused",used,"downloaded",downloaded,"compressed GML bytes",total)
    if failed:
        raise SystemExit(f"Retry required for {failed}")
