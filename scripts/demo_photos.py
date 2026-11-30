#!/usr/bin/env python3
"""Download ~30 CC0 / public-domain photos from Wikimedia Commons for the README shots.

    python3 scripts/demo_photos.py [DIR] [--credits]

DIR defaults to `demo-photos/` at the repo root (gitignored; the photos are never
committed). Files are fetched as 800px thumbnails. Every file's license is re-checked
against the Commons API at run time and anything that is not CC0 / public domain is
skipped. `--credits` also rewrites docs/images/CREDITS.md (source URL, author, license).
Images from Unsplash, Pexels or Pixabay are deliberately not used.
"""

from __future__ import annotations

import html
import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_DIR = ROOT / "demo-photos"
CREDITS = ROOT / "docs" / "images" / "CREDITS.md"
API = "https://commons.wikimedia.org/w/api.php"
UA = {
    "User-Agent": "apple-photos-app-docs/1.0 (README demo images; github.com/pislagz/apple-photos-app)"
}

# Commons file titles. Landscapes, animals, food, cities and nature; no portraits.
TITLES = [
    "Lake Mountain Landscape.jpg",
    "Mountain lake dam.jpg",
    "Autumn Forest Path with Tall Trees.jpg",
    "Autumn forest near Avenue du Bourg-Royal, Quebec City.jpg",
    "Pine and Birch Forest in Autumn, Szczecin.jpg",
    "Sunset, Lone Ranch Beach, Oregon.jpg",
    "La Fajana beach sunset, La Palma.jpg",
    "Juan Griego Sunset.jpg",
    "Dog on dirt road.jpg",
    "Dog resting on the grass.jpg",
    "Eisvogel kingfisher.jpg",
    "Emu bird standing.jpg",
    "Flower in Penvenan.jpg",
    "Monarch butterfly on butterfly bush flower.jpg",
    "Party food dish 4 spinach cheese.jpg",
    "Fruit market in Genoa, Italy - DSC01268.JPG",
    "Belle Tout Lighthouse, June 2020 01.jpg",
    "Boat Harbour Beach 20190722-004.jpg",
    "Waterfall at Rouken Glen, Autumn.jpg",
    "Victoria Harbour skyscrapers.jpg",
    "Smith Mountain Lake February 2025.jpg",
    "Sunset Beach Geraldton.jpg",
    "Lake Allatoona viewed from Pine Mountain, April 2015.jpg",
    "Quebec City skyline across the St Lawrence River 2.jpg",
    "Rio de Janeiro skyline and Sugarloaf Mountain at sunset, Brazil 3.jpg",
    "Pont Royal and Musée d'Orsay, Paris 10 July 2020.jpg",
    "Bir-Hakeim bridge, Paris 24 June 2021.jpg",
    "Cascade de Bras Rouge 2024.jpg",
    "Waterfall in forest.jpg",
    "Red fox in yard, Charlton MA 2025-12-26.jpg",
    "Lighthouse Chania evening sun.jpg",
    "Coast line from Pointe du Hoc.jpg",
    "Snow-covered Quebec City skyline in fog.jpg",
    "20190121 Nara deer-5.jpg",
    "Blue fishing boat harbour Eretria Euboea Greece.jpg",
    "Herzog-Friedrich-Straße in Innsbruck's Historic Old Town, Austria.jpg",
    "Landmannalaugar desert road.jpg",
]
OK_LICENSE = re.compile(r"^(CC0|Public domain)", re.IGNORECASE)


def _get(url: str) -> bytes:
    for attempt in range(6):
        try:
            with urllib.request.urlopen(
                urllib.request.Request(url, headers=UA), timeout=60
            ) as r:
                return r.read()
        except urllib.error.HTTPError as exc:
            if exc.code != 429 or attempt == 5:
                raise
            time.sleep(10 * (attempt + 1))
    raise AssertionError


def _plain(value: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", value))).strip()


def lookup() -> list[dict[str, str]]:
    found: dict[str, dict[str, str]] = {}
    for start in range(0, len(TITLES), 20):
        params = {
            "action": "query",
            "format": "json",
            "prop": "imageinfo",
            "iiprop": "url|extmetadata",
            "iiurlwidth": 800,
            "titles": "|".join("File:" + t for t in TITLES[start : start + 20]),
        }
        data = json.loads(_get(API + "?" + urllib.parse.urlencode(params)))
        for page in data["query"]["pages"].values():
            info = page.get("imageinfo", [{}])[0]
            meta = info.get("extmetadata", {})
            license_ = _plain(meta.get("LicenseShortName", {}).get("value", ""))
            if not info or not OK_LICENSE.match(license_):
                print("skipping (not CC0/PD or missing):", page["title"])
                continue
            found[page["title"][5:]] = {
                "title": page["title"][5:],
                "author": _plain(meta.get("Artist", {}).get("value", "")) or "unknown",
                "license": license_,
                "page": info["descriptionurl"],
                "thumb": info["thumburl"],
            }
        time.sleep(2)
    return [found[t] for t in TITLES if t in found]


def write_credits(items: list[dict[str, str]]) -> None:
    lines = [
        "# Image credits",
        "",
        "The README screenshots show photos from Wikimedia Commons, all released under CC0 or",
        "in the public domain. The photos themselves are not stored in this repository:",
        "`scripts/demo_photos.py` downloads them at run time.",
        "",
        "| # | File | Author | License |",
        "|---|------|--------|---------|",
    ]
    for n, it in enumerate(items, start=1):
        author = it["author"].replace("|", "/")[:60]
        lines.append(
            f"| {n} | [{it['title']}]({it['page']}) | {author} | {it['license']} |"
        )
    CREDITS.parent.mkdir(parents=True, exist_ok=True)
    CREDITS.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dest = pathlib.Path(args[0]) if args else DEFAULT_DIR
    dest.mkdir(parents=True, exist_ok=True)
    items = lookup()
    for n, it in enumerate(items, start=1):
        target = dest / f"{n:02d}.jpg"
        if not target.exists():
            target.write_bytes(_get(it["thumb"]))
            time.sleep(1.5)
    print(f"{len(items)} photos in {dest}")
    if "--credits" in sys.argv:
        write_credits(items)
    return 0


if __name__ == "__main__":
    sys.exit(main())
