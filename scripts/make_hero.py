#!/usr/bin/env python3
"""Regenerate docs/images/hero.png (README hero) from two demo screenshots.

Steps (CC0 / public-domain demo photos only, never a real library):
  0. python3 scripts/demo_photos.py demo-photos --credits   # downloads, gitignored
  1. .venv/bin/python scripts/dev_demo.py --port 8761 --reset --build --photos-dir demo-photos
  2. cd web && DEMO_URL=http://127.0.0.1:8761 node ../scripts/hero_shots.mjs ../docs/images
     (takes screen-iphone.png at 390x844@3x and screen-mac.png at 1440x900@2x)
  3. python3 scripts/make_hero.py          # needs ImageMagick (`convert` or `magick`)

Pass --shots to also run step 2 (server must already be running; DEMO_URL selects it).
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "docs" / "images"
IM = [
    shutil.which("magick")
    or shutil.which("convert")
    or sys.exit("ImageMagick not found")
]
if Path(IM[0]).name == "magick":
    IM = [IM[0], "convert"]

W, H = 1800, 1000
MAC_W, MAC_H, MAC_BEZEL = 1340, 837, 20  # screen size 1440x900 scaled
PH_W, PH_H, PH_BEZEL = 300, 649, 14  # screen size 390x844 scaled

PH_TOP = (
    30  # iOS status bar strip above the screenshot; the screen fills it edge to edge
)


def run(*args: str) -> None:
    subprocess.run([*IM, *args], check=True)


def rounded(src: Path, dst: Path, w: int, h: int, r: int) -> None:
    mask = dst.with_suffix(".mask.png")
    run(
        "-size",
        f"{w}x{h}",
        "xc:black",
        "-fill",
        "white",
        "-draw",
        f"roundrectangle 0,0 {w - 1},{h - 1} {r},{r}",
        str(mask),
    )
    run(
        str(src),
        "-resize",
        f"{w}x{h}!",
        str(mask),
        "-alpha",
        "off",
        "-compose",
        "CopyOpacity",
        "-composite",
        str(dst),
    )


def device(
    tmp: Path,
    name: str,
    shot: Path,
    sw: int,
    sh: int,
    bezel: int,
    outer_r: int,
    inner_r: int,
    top_extra: int = 0,
) -> Path:
    scr = tmp / f"{name}-screen.png"
    rounded(shot, scr, sw, sh, inner_r)
    w, h = sw + 2 * bezel, sh + 2 * bezel + top_extra
    out = tmp / f"{name}.png"
    run(
        "-size",
        f"{w}x{h}",
        "xc:none",
        "-fill",
        "#17171a",
        "-draw",
        f"roundrectangle 0,0 {w - 1},{h - 1} {outer_r},{outer_r}",
        "-fill",
        "none",
        "-stroke",
        "#3a3a3f",
        "-strokewidth",
        "2",
        "-draw",
        f"roundrectangle 1,1 {w - 2},{h - 2} {outer_r},{outer_r}",
        str(scr),
        "-geometry",
        f"+{bezel}+{bezel + top_extra}",
        "-composite",
        str(out),
    )
    return out


def with_status_bar(tmp: Path, shot: Path, sw: int, sh: int, bar: int) -> Path:
    """Screenshot scaled to sw x sh with an iOS-style status bar strip on top.

    The strip uses the screenshot's own top colour, so the screen reaches the
    top of the phone like a real iPhone and the Dynamic Island sits on it.
    """
    out = tmp / "phone-full.png"
    top = subprocess.run(
        [
            *IM,
            str(shot),
            "-crop",
            "x4+0+0",
            "+repage",
            "-resize",
            "1x1!",
            "-format",
            "%[pixel:p{0,0}]",
            "info:",
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
    rgb = subprocess.run(
        [*IM, "xc:" + top, "-format", "%[fx:luminance]", "info:"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
    ink = "#fff" if float(rgb) < 0.5 else "#000"  # light text on a dark top
    bx, by = sw - 34, bar // 2 + 3  # battery position
    bars = []
    for i in range(4):  # signal bars
        x = bx - 30 + i * 4
        bars += ["-draw", f"rectangle {x},{by + 3 - (i + 1) * 2} {x + 2},{by + 4}"]
    run(
        "-size",
        f"{sw}x{bar}",
        f"xc:{top}",
        "(",
        str(shot),
        "-resize",
        f"{sw}x{sh}!",
        ")",
        "-append",
        "-fill",
        ink,
        "-font",
        "DejaVu-Sans-Bold",
        "-pointsize",
        "12",
        "-annotate",
        f"+28+{bar // 2 + 8}",
        "9:41",
        "-fill",
        "none",
        "-stroke",
        ink,
        "-strokewidth",
        "1",
        "-draw",
        f"roundrectangle {bx},{by - 5} {bx + 19},{by + 4} 3,3",
        "-stroke",
        "none",
        "-fill",
        ink,
        "-draw",
        f"roundrectangle {bx + 2},{by - 3} {bx + 15},{by + 2} 1,1",
        "-draw",
        f"rectangle {bx + 20},{by - 2} {bx + 21},{by + 1}",
        *bars,
        str(out),
    )
    return out


def shadow(src: Path, dst: Path, blur: str) -> None:
    run(
        str(src),
        "(",
        "+clone",
        "-background",
        "black",
        "-shadow",
        blur,
        ")",
        "+swap",
        "-background",
        "none",
        "-layers",
        "merge",
        "+repage",
        str(dst),
    )


def main() -> None:
    if "--shots" in sys.argv:
        env = {
            **os.environ,
            "DEMO_URL": os.environ.get("DEMO_URL", "http://127.0.0.1:8000"),
        }
        subprocess.run(
            ["node", "../scripts/hero_shots.mjs", "../docs/images"],
            cwd=ROOT / "web",
            env=env,
            check=True,
        )
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        mac = device(
            tmp, "mac", IMG / "screen-mac.png", MAC_W, MAC_H, MAC_BEZEL, 34, 14
        )
        phone = device(
            tmp,
            "phone",
            with_status_bar(tmp, IMG / "screen-iphone.png", PH_W, PH_H, PH_TOP),
            PH_W,
            PH_H + PH_TOP,
            PH_BEZEL,
            58,
            44,
        )
        # Dynamic island, a camera dot, and the laptop base.
        run(
            str(phone),
            "-fill",
            "#000",
            "-draw",
            f"roundrectangle {(PH_W + 2 * PH_BEZEL) // 2 - 48},{PH_BEZEL + 10} {(PH_W + 2 * PH_BEZEL) // 2 + 48},{PH_BEZEL + 30} 13,13",
            str(phone),
        )
        mw = MAC_W + 2 * MAC_BEZEL
        run(
            str(mac),
            "-fill",
            "#0a0a0c",
            "-draw",
            f"circle {mw // 2},{MAC_BEZEL // 2} {mw // 2 + 3},{MAC_BEZEL // 2}",
            str(mac),
        )
        base = tmp / "base.png"
        bw = mw + 70
        run(
            "-size",
            f"{bw}x18",
            "xc:none",
            "-fill",
            "#c9cacf",
            "-draw",
            f"roundrectangle 0,0 {bw - 1},40 9,9",
            "-fill",
            "#aeb0b6",
            "-draw",
            f"roundrectangle {bw // 2 - 110},0 {bw // 2 + 110},8 4,4",
            str(base),
        )
        mac_s, phone_s = tmp / "mac-s.png", tmp / "phone-s.png"
        shadow(mac, mac_s, "35x30+0+22")
        shadow(phone, phone_s, "45x28+-6+20")
        mac_x, mac_y = 40, 30
        ph_x = W - (PH_W + 2 * PH_BEZEL) - 50
        ph_y = H - (PH_H + 2 * PH_BEZEL + PH_TOP) - 30
        out = tmp / "hero.png"
        run(
            "-size",
            f"{W}x{H}",
            "xc:none",
            str(mac_s),
            "-geometry",
            f"+{mac_x - 50}+{mac_y - 50}",
            "-composite",
            str(base),
            "-geometry",
            f"+{mac_x + mw // 2 - bw // 2}+{mac_y + MAC_H + 2 * MAC_BEZEL - 2}",
            "-composite",
            str(phone_s),
            "-geometry",
            f"+{ph_x - 50}+{ph_y - 50}",
            "-composite",
            "-define",
            "png:compression-level=9",
            str(out),
        )
        dest = IMG / "hero.png"
        shutil.copy(out, dest)
        if dest.stat().st_size > 1_200_000:  # palette fallback keeps the README light
            run(
                str(out),
                "-colors",
                "256",
                "-define",
                "png:compression-level=9",
                "PNG8:" + str(dest),
            )
        print(dest, dest.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
