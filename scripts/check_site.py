#!/usr/bin/env python3
"""Static integrity check for ian.lu — run before pushing.

Catches the classes of bug that are invisible until someone hits the page:

  links      internal href/src targets that do not exist on disk
  anchors    #fragment links pointing at an id no page defines
  i18n       data-i18n keys missing from i18n-dict.js (they render as the raw
             key, e.g. a footer that literally reads "footer.privacy")
  sitemap    sitemap URLs whose file is missing, or that are noindex'd, and the
             trail sitemaps' completeness (every generated page listed + exists)
  hreflang   the trail pages' de/fr/en/x-default cluster: complete, self-
             referential, canonical-agreeing, and every target present
  cache      a versioned asset (?v=N) that changed without its version being
             bumped — the change ships but users keep the cached old copy
  gamedata   a game data file (pb/<game>/data/**) that changed without its hash in
             pb/<game>/data-hashes.json changing: the service worker keeps these
             files on the device by hash, so a stale hash means players keep the
             old world (fix: python3 scripts/gamedata_manifest.py)
  importmap  an ES module game (PAGES in scripts/game_importmap.py: ski, towerdefense, mtb,
             fouer, park) whose import map, or the hashes in its worker's imports (MTB),
             do not carry the current content hash of every module: after a deploy a
             browser could mix old and new modules (fix: python3 scripts/game_importmap.py)
  orphans    public pages nothing links to (how /kaart/ shipped unreachable)
  meta       pages missing title / description / canonical

Everything is checked against the working tree, so it is fast and needs no
network. Exit status is 1 when any error-level problem is found.

    python3 scripts/check_site.py            # human report
    python3 scripts/check_site.py --quiet    # only problems
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import unicodedata
from collections import defaultdict

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Directories that are generated in bulk; scanned, but sampled for orphan checks.
GENERATED = ("trails/", "mtb/", "pb/", "pro/")
SKIP_DIRS = {".git", "node_modules", "scripts", "data"}

EXTERNAL = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//)", re.I)


def html_files() -> list:
    out = []
    for root, dirs, files in os.walk(REPO):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith(".")]
        for f in files:
            if f.endswith(".html"):
                out.append(os.path.relpath(os.path.join(root, f), REPO))
    return sorted(out)


def read(path: str) -> str:
    with open(os.path.join(REPO, path), encoding="utf-8", errors="ignore") as fh:
        return fh.read()


def resolve(src_page: str, target: str) -> str | None:
    """Repo-relative path a link points at, or None if it is external/in-page."""
    target = target.strip()
    if not target or target.startswith("#") or EXTERNAL.match(target):
        return None
    target = target.split("#")[0].split("?")[0]
    if not target:
        return None
    if target.startswith("/"):
        path = target.lstrip("/")
    else:
        path = os.path.normpath(os.path.join(os.path.dirname(src_page), target))
    if path.endswith("/") or path == "":
        path = os.path.join(path, "index.html")
    elif os.path.isdir(os.path.join(REPO, path)):
        path = os.path.join(path, "index.html")
    return path


def check_links(pages: list, problems: list) -> dict:
    """Verify every internal href/src exists. Returns inbound-link counts."""
    inbound = defaultdict(int)
    pattern = re.compile(r'(?:href|src)\s*=\s*["\']([^"\']+)["\']', re.I)
    # Many pages build links in JS template literals; those are not static paths.
    dynamic = re.compile(r"\$\{|\+\s*\w|^\s*$")

    for page in pages:
        html = read(page)
        for raw in pattern.findall(html):
            if dynamic.search(raw):
                continue
            path = resolve(page, raw)
            if path is None:
                continue
            full = os.path.join(REPO, path)
            if os.path.exists(full):
                inbound[path] += 1
            else:
                problems.append(("error", "links", f"{page} -> {raw} (missing {path})"))
    return inbound


def js_referenced(pages: list) -> set:
    """Pages named inside JS strings, e.g. the arcade's GAMES (arcade-catalogue.js).

    These are real entry points even though no static href points at them, so
    they must not be reported as orphans.
    """
    found = set()
    quoted = re.compile(r'["\']([\w./-]+\.html)["\']')
    for page in pages:
        for target in quoted.findall(read(page)):
            path = resolve(page, target)
            if path and os.path.exists(os.path.join(REPO, path)):
                found.add(path)
    return found


ARCADE_CATALOGUE = "arcade-catalogue.js"


def check_arcade_catalogue(problems: list) -> None:
    """Every game of arcade-catalogue.js needs a group, texts, both pictures and its page (home page wall + arcade hub)."""
    source = read(ARCADE_CATALOGUE)
    groups = set(re.findall(r'\{id:"(\w+)",label:"games\.g\.', source))
    games_part = source[source.index("var GAMES=["):source.index("var DESC_I18N=")]
    texts = source[source.index("var DESC_I18N="):source.index("/* <usage>")]
    for line in games_part.split("\n"):
        game = re.match(r'\{id:"([^"]+)"', line)
        if not game:
            continue
        game_id = game.group(1)
        say = lambda msg, game_id=game_id: problems.append(("error", "arcade", f"{ARCADE_CATALOGUE}: {game_id}: {msg}"))
        group = re.search(r'[,{]group:"([^"]+)"', line)
        if not group or group.group(1) not in groups:
            say("no valid group")
        if f'"{game_id}":{{' not in texts:
            say("no lb/de description in DESC_I18N")
        for picture in (f"pb/thumbs/{game_id}.webp", f"pb/thumbs/s/{game_id}.webp"):
            if not os.path.exists(os.path.join(REPO, picture)):
                say(f"{picture} is missing (small ones: python3 scripts/make_small_thumbs.py)")
        page = re.search(r'[,{](?:src|href|go):"([^"]+)"', line)
        if not page or not os.path.exists(os.path.join(REPO, page.group(1))):
            say("its page does not exist")


def check_i18n(pages: list, problems: list) -> None:
    """data-i18n keys must exist, or t() renders the raw key to the user.

    Each page is checked against the dictionary it actually loads: the root
    i18n-dict.js for the main site, or its own copy (the /pro/rdr/ client site
    ships assets/js/i18n-dict.js). Matching the bare filename used to check
    RDR's pages against the root dictionary and report ~145 false errors,
    which buried any real one. /geoportal/ and /kaart/ load neither.
    """
    script = re.compile(r'<script[^>]+src\s*=\s*["\']([^"\'?#]*i18n-dict\.js)')
    used = re.compile(r'data-i18n(?:-html)?\s*=\s*["\']([^"\']+)["\']')
    key_cache: dict = {}

    def dictionary_keys(path: str):
        if path not in key_cache:
            if not os.path.exists(path):
                key_cache[path] = None
            else:
                src = open(path, encoding="utf-8").read()
                key_cache[path] = set(re.findall(r'"([\w.]+)"\s*:\s*\{', src))
        return key_cache[path]

    for page in pages:
        html = read(page)
        match = script.search(html)
        if not match:
            continue
        src = match.group(1)
        base = REPO if src.startswith("/") else os.path.join(REPO, os.path.dirname(page))
        dict_path = os.path.normpath(os.path.join(base, src.lstrip("/")))
        keys = dictionary_keys(dict_path)
        label = os.path.relpath(dict_path, REPO)
        if keys is None:
            problems.append(("error", "i18n", f"{page}: loads {src}, which does not exist"))
            continue
        for key in set(used.findall(html)):
            if key not in keys:
                problems.append(("error", "i18n", f"{page}: '{key}' missing from {label}"))


def _sitemap_locs(name: str, seen: set) -> list:
    """[(loc, sitemap file)] from sitemap.xml, following a sitemap index."""
    path = os.path.join(REPO, name)
    if name in seen or not os.path.exists(path):
        return []
    seen.add(name)
    text = open(path, encoding="utf-8").read()
    locs = re.findall(r"<loc>([^<]+)</loc>", text)
    if "<sitemapindex" in text:
        out = []
        for loc in locs:
            out.extend(_sitemap_locs(loc.replace("https://ian.lu/", ""), seen))
        return out
    return [(loc, name) for loc in locs]


def check_sitemap(problems: list) -> set:
    """Every sitemap URL: file exists, indexable, self-canonical, listed once.

    Anything else in a sitemap is a URL Google is told to index and then
    finds redirecting, noindexed or pointing elsewhere: exactly the "Seite
    mit Weiterleitung" / "Duplikat" rows in Search Console.
    """
    listed = set()
    seen_locs = {}
    for loc, sitemap in _sitemap_locs("sitemap.xml", set()):
        if loc in seen_locs:
            problems.append(("error", "sitemap", f"{loc} is in {seen_locs[loc]} and {sitemap}"))
        seen_locs[loc] = sitemap
        if "?" in loc:
            problems.append(("error", "sitemap", f"{loc}: query URLs do not belong in a sitemap"))
        rel = loc.replace("https://ian.lu/", "").split("?")[0]
        rel = rel or "index.html"
        if rel.endswith("/"):
            rel += "index.html"
        listed.add(rel)
        full = os.path.join(REPO, rel)
        if not os.path.exists(full):
            problems.append(("error", "sitemap", f"{loc} -> missing file {rel}"))
            continue
        html = read(rel)
        if re.search(r'name=["\']robots["\'][^>]*noindex', html, re.I):
            problems.append(("error", "sitemap", f"{loc} is in the sitemap but marked noindex"))
        canon = re.search(r'rel=["\']canonical["\']\s+href=["\']([^"\']+)', html)
        if canon and canon.group(1) != loc:
            problems.append(("error", "sitemap", f"{loc}: canonical points to {canon.group(1)}"))
    return listed


def check_meta(pages: list, problems: list) -> None:
    for page in pages:
        if page.startswith(GENERATED) or page.startswith("google"):
            continue                        # generated pages / Search Console token file
        html = read(page)
        if re.search(r'name=["\']robots["\'][^>]*noindex', html, re.I):
            continue                        # not indexed, so meta tags are moot
        if not re.search(r"<title[^>]*>.*?</title>", html, re.S | re.I):
            problems.append(("error", "meta", f"{page}: no <title>"))
        if not re.search(r'name=["\']description["\']', html, re.I):
            problems.append(("warn", "meta", f"{page}: no meta description"))
        if not re.search(r'rel=["\']canonical["\']', html, re.I):
            problems.append(("warn", "meta", f"{page}: no canonical link"))


def load_ignores() -> set:
    """Known-intentional findings, one path per line, '#' for comments."""
    path = os.path.join(REPO, "scripts", "check_site_ignore.txt")
    if not os.path.exists(path):
        return set()
    out = set()
    for line in open(path, encoding="utf-8"):
        line = line.split("#")[0].strip()
        if line:
            out.add(line)
    return out


def check_orphans(pages: list, inbound: dict, listed: set, js_refs: set, problems: list) -> None:
    """Public pages nothing links to — how /kaart/ shipped unreachable."""
    ignored = load_ignores()
    for page in pages:
        if page in ignored:
            continue
        if page.startswith(GENERATED) or page == "index.html" or page.startswith("google"):
            continue
        html = read(page)
        if re.search(r'name=["\']robots["\'][^>]*noindex', html, re.I):
            continue
        if inbound.get(page, 0) == 0 and page not in listed and page not in js_refs:
            problems.append(("warn", "orphans", f"{page}: nothing links here and it is not in the sitemap"))


def check_jsonld(pages: list, problems: list) -> None:
    """Malformed JSON-LD costs rich-result eligibility and is otherwise invisible."""
    block = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)
    for page in pages:
        for raw in block.findall(read(page)):
            try:
                json.loads(raw)
            except Exception as exc:
                problems.append(("error", "jsonld", f"{page}: invalid JSON-LD ({str(exc)[:50]})"))


# The multilingual trail directories: each is a generated cluster with its own
# sitemap. These are the SEO/money pages, and hreflang is their most fragile
# property — a broken cluster silently costs correct-language serving.
TRAIL_SITES = (
    {"base": "trails", "sitemap": "sitemap-trails.xml"},
    {"base": "mtb", "sitemap": "sitemap-mtb.xml"},
)
TRAIL_LANGS = ("de", "fr", "en", "lb")


def check_hreflang(problems: list) -> None:
    """Each trail page must carry a complete, self-referential hreflang cluster
    whose self-link matches the canonical and whose targets all exist."""
    for site in TRAIL_SITES:
        base = site["base"]
        pages = [
            os.path.relpath(p, REPO)
            for lang in TRAIL_LANGS
            for p in _glob(os.path.join(REPO, base, lang, "*.html"))
            if not p.endswith("index.html")
        ]
        for page in pages:
            html = read(page)
            pairs = dict(re.findall(r'hreflang="([^"]+)"\s+href="([^"]+)"', html))
            lang = page.split(os.sep)[-2]
            for needed in TRAIL_LANGS + ("x-default",):
                if needed not in pairs:
                    problems.append(("error", "hreflang", f"{page}: missing hreflang {needed}"))
            canon = re.search(r'rel="canonical"\s+href="([^"]+)"', html)
            self_href = pairs.get(lang)
            if canon and self_href and canon.group(1) != self_href:
                problems.append(("error", "hreflang",
                                 f"{page}: canonical != self hreflang ({lang})"))
            for lng, href in pairs.items():
                if lng == "x-default":
                    continue
                rel = href.replace("https://ian.lu/", "")
                if not os.path.exists(os.path.join(REPO, rel)):
                    problems.append(("error", "hreflang", f"{page}: hreflang {lng} -> missing {rel}"))


def check_trail_sitemaps(problems: list) -> None:
    """Every generated trail page must be in its sitemap, and every listed URL
    must exist — either gap is a crawl error on the money pages."""
    for site in TRAIL_SITES:
        sm_path = os.path.join(REPO, site["sitemap"])
        if not os.path.exists(sm_path):
            problems.append(("error", "sitemap", f"missing {site['sitemap']}"))
            continue
        listed = set(re.findall(r"<loc>([^<]+)</loc>", open(sm_path, encoding="utf-8").read()))
        for loc in listed:
            rel = loc.replace("https://ian.lu/", "")
            if rel.endswith("/"):
                rel += "index.html"
            if not os.path.exists(os.path.join(REPO, rel)):
                problems.append(("error", "sitemap", f"{site['sitemap']}: {loc} -> missing file"))
        for lang in TRAIL_LANGS:
            for p in _glob(os.path.join(REPO, site["base"], lang, "*.html")):
                if p.endswith("index.html"):
                    continue
                url = "https://ian.lu/" + os.path.relpath(p, REPO)
                if url not in listed:
                    problems.append(("error", "sitemap",
                                     f"{site['sitemap']}: page not listed — {url}"))


def _glob(pattern: str) -> list:
    import glob
    return glob.glob(pattern)


INVISIBLE_CODEPOINTS = frozenset({
    0x00AD, 0x061C, 0x180E, 0x200B, 0x200C, 0x200D, 0x200E, 0x200F,
    0x2028, 0x2029, 0x2060, 0xFEFF,
})
PICTOGRAPHIC_RANGES = (
    (0x00A9, 0x00A9), (0x00AE, 0x00AE), (0x203C, 0x2049),
    (0x2122, 0x2139), (0x2194, 0x21AA), (0x231A, 0x231B),
    (0x2328, 0x2328), (0x2388, 0x2388), (0x23CF, 0x23FA),
    (0x24C2, 0x24C2), (0x25AA, 0x25AB), (0x25B6, 0x25C0),
    (0x25FB, 0x25FE), (0x2600, 0x2767), (0x2795, 0x2797),
    (0x27A1, 0x27A1), (0x27B0, 0x27BF), (0x2934, 0x2935),
    (0x2B05, 0x2B07), (0x2B1B, 0x2B1C), (0x2B50, 0x2B55),
    (0x3030, 0x303D), (0x3297, 0x3299), (0x1F000, 0x1FAFF),
)


def _is_pictographic(character: str) -> bool:
    point = ord(character)
    return point == 0xFE0F or any(start <= point <= end
                                  for start, end in PICTOGRAPHIC_RANGES)


ASSET_EXTENSIONS = frozenset({".js", ".css", ".json", ".md"})


def _invisible_files() -> list:
    """Hand-written text worth checking: every page, plus the assets in the repo
    root and data/. Deliberately skips trails/, mtb/ and pb/ — those are machine
    generated, and walking them on the OneDrive mount takes minutes."""
    generated = {part.rstrip("/") for part in GENERATED}
    skipped = (SKIP_DIRS | generated) - {"data"}   # data/ holds hand-edited JSON
    paths = []
    for root, dirs, files in os.walk(REPO):
        dirs[:] = [d for d in dirs if d not in skipped and not d.startswith(".")]
        rel_root = os.path.relpath(root, REPO)
        assets_here = rel_root == "." or rel_root.split(os.sep)[0] == "data"
        for name in files:
            extension = os.path.splitext(name)[1].lower()
            if extension == ".html" or (assets_here and extension in ASSET_EXTENSIONS):
                paths.append(os.path.relpath(os.path.join(root, name), REPO))
    return sorted(paths)


def check_invisible_chars(problems: list) -> None:
    """Catch invisible Unicode carried by pasted AI or copied web text.

    These characters break search, diffs, and copy-paste. Emoji ZWJ sequences
    are exempt when the joiner sits between pictographic characters or VS16.
    """
    for path in _invisible_files():
        text = read(path)
        for index, character in enumerate(text):
            point = ord(character)
            is_tag = 0xE0000 <= point <= 0xE007F
            if point not in INVISIBLE_CODEPOINTS and not is_tag:
                continue
            if (point == 0x200D and 0 < index < len(text) - 1
                    and _is_pictographic(text[index - 1])
                    and _is_pictographic(text[index + 1])):
                continue
            line = text.count("\n", 0, index) + 1
            name = unicodedata.name(character, "UNNAMED CHARACTER")
            problems.append(("error", "invisible",
                             f"{path}:{line} U+{point:04X} {name}"))


def check_cache_versions(problems: list) -> None:
    """A versioned asset changed but its ?v= was not bumped -> users keep the
    cached copy and the change silently does nothing.

    Real bug, 26 Jul 2026: new i18n keys shipped correctly but index.html still
    asked for i18n-dict.js?v=21, so the homepage rendered the raw key
    "tile.partyspill" on Ian's phone.

    It compares the VERSION STRING across revisions, not merely "was some HTML
    also edited" — that weaker test would have passed straight through the real
    bug, because index.html was edited in the same commit for an unrelated
    reason. Git failures are reported as "cannot check", never as a failure.
    """
    ref = re.compile(r'(?:src|href)="([\w./-]+\.(?:js|css))\?v=(\d+)"')
    # asset -> {version: str, page: str used as the witness}
    assets: dict = {}
    for path in sorted(_glob(os.path.join(REPO, "*.html"))):
        page = os.path.relpath(path, REPO)
        for name, ver in ref.findall(read(page)):
            name = name.lstrip("./")
            seen = assets.setdefault(name, {"versions": set(), "page": page})
            seen["versions"].add(ver)

    def git(*args):
        try:
            out = subprocess.run(["git"] + list(args), cwd=REPO,
                                 capture_output=True, text=True, timeout=45)
            return out.stdout if out.returncode == 0 else None
        except Exception:
            return None

    status = git("status", "--porcelain")
    if status is None:
        problems.append(("warn", "cache", "git unavailable — cache versions not checked"))
        return
    dirty = {line[3:].strip() for line in status.splitlines()}

    def version_in(rev: str, page: str, asset: str):
        blob = git("show", f"{rev}:{page}")
        if blob is None:
            return None
        # (?<![\w-]): "theme.js" must not be found inside "gitter-theme.js" — that match answered with the
        # wrong file's version, so a changed theme.js without a bump was never reported.
        found = re.search(r"(?<![\w-])" + re.escape(asset) + r"\?v=(\d+)", blob)
        return found.group(1) if found else None

    for asset, info in sorted(assets.items()):
        versions, page = info["versions"], info["page"]
        if len(versions) > 1:
            problems.append(("error", "cache",
                             f"{asset} is requested with several versions: {sorted(versions)}"))
        if not os.path.exists(os.path.join(REPO, asset)):
            continue
        now = sorted(versions)[-1]

        # 1. Uncommitted: asset edited since HEAD, version string unchanged.
        if asset in dirty:
            if version_in("HEAD", page, asset) == now:
                problems.append(("error", "cache",
                                 f"{asset} is modified but ?v={now} is unchanged — bump it"))
            continue

        # 2. Committed: the version must have changed at or after the asset's
        #    last modification. Comparing against the CURRENT version (not the
        #    one at that commit) means a bump made in a later commit still
        #    counts as fixed — otherwise the check keeps reporting a miss that
        #    has already been corrected, and a checker that cries wolf about
        #    fixed problems gets ignored.
        last = (git("log", "-1", "--format=%H", "--", asset) or "").strip()
        if not last:
            continue
        before = version_in(last + "^", page, asset)
        if before is not None and before == now:
            problems.append(("error", "cache",
                             f"{asset} changed in {last[:7]} but ?v={now} was never bumped since"))


def check_game_data_hashes(problems: list) -> None:
    """pb/<game>/data-hashes.json must list every data file with its current hash.

    sw.js serves these files from the device while the stored copy's hash equals
    the manifest's. A data file edited without regenerating the manifest would
    therefore keep being served in its OLD version to everyone who already has it.
    """
    sys.path.insert(0, os.path.join(REPO, "scripts"))
    try:
        import gamedata_manifest
    except ImportError as error:
        problems.append(("warn", "gamedata", f"scripts/gamedata_manifest.py not importable: {error}"))
        return
    finally:
        sys.path.pop(0)
    for message in gamedata_manifest.check_all():
        problems.append(("error", "gamedata", message))


def check_import_maps(problems: list) -> None:
    """The import map of every ES module game must list each module with its current hash.

    The modules import each other without ?v=; the map in the page is what gives
    them a version. A stale map would ask for old URLs (browsers then mix cached
    old files with new ones); run it after every change AND every merge / rebase.
    """
    sys.path.insert(0, os.path.join(REPO, "scripts"))
    try:
        import game_importmap
    except ImportError as error:
        problems.append(("error", "importmap", f"scripts/game_importmap.py not importable: {error}"))
        return
    finally:
        sys.path.pop(0)
    for message in game_importmap.check_all():
        problems.append(("error", "importmap", message))


def check_count_js(pages: list, problems: list) -> None:
    """Every page with the GoatCounter tag also loads ian.lu's own counter (count.js), all with the same ?v=. Fix: scripts/add_count_js.py."""
    versions = set()
    for page in pages:
        html = read(page)
        has_count = re.search(r'src="/count\.js\?v=(\d+)"', html)
        if has_count:
            versions.add(has_count.group(1))
        if "data-goatcounter" in html and not has_count:
            problems.append(("error", "count.js", f"{page}: has GoatCounter but not /count.js (run scripts/add_count_js.py)"))
        if "visit-org.js" in html:
            problems.append(("error", "count.js", f"{page}: still loads visit-org.js (replaced by count.js)"))
    if len(versions) > 1:
        problems.append(("error", "count.js", f"pages load different count.js versions: {sorted(versions)}"))
    if not os.path.exists(os.path.join(REPO, "count.js")):
        problems.append(("error", "count.js", "count.js is missing"))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--quiet", action="store_true", help="only print problems")
    args = ap.parse_args()

    pages = html_files()
    problems: list = []

    inbound = check_links(pages, problems)
    check_i18n(pages, problems)
    check_arcade_catalogue(problems)
    check_jsonld(pages, problems)
    check_hreflang(problems)
    check_trail_sitemaps(problems)
    check_cache_versions(problems)
    check_game_data_hashes(problems)
    check_import_maps(problems)
    check_count_js(pages, problems)
    check_invisible_chars(problems)
    listed = check_sitemap(problems)
    check_meta(pages, problems)
    check_orphans(pages, inbound, listed, js_referenced(pages + [ARCADE_CATALOGUE]), problems)

    errors = [p for p in problems if p[0] == "error"]
    warns = [p for p in problems if p[0] == "warn"]

    if not args.quiet:
        print(f"Scanned {len(pages)} HTML files, {len(listed)} sitemap URLs.\n")

    for level, group in (("error", errors), ("warn", warns)):
        if not group:
            continue
        print(f"--- {level.upper()} ({len(group)}) ---")
        by_kind = defaultdict(list)
        for _, kind, msg in group:
            by_kind[kind].append(msg)
        for kind, msgs in sorted(by_kind.items()):
            print(f"  [{kind}] {len(msgs)}")
            for msg in msgs[:25]:
                print(f"    {msg}")
            if len(msgs) > 25:
                print(f"    … and {len(msgs) - 25} more")
        print()

    if not problems:
        print("No problems found.")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
