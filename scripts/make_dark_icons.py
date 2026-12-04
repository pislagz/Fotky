"""One-off generator for web/public/app-icons/dark/* (#590).

Recolours the light icons in web/public/icons: the blue sky becomes a deep
night blue, the sunflower is dimmed a little (iOS dark icons do the same).
Same shape and artwork. The output is committed; rerun only to regenerate.
"""

from __future__ import annotations

import pathlib

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent / "web" / "public"
NAMES = [
    "favicon-16x16.png",
    "favicon-32x32.png",
    "favicon-96x96.png",
    "apple-touch-icon.png",
    "android-chrome-192x192.png",
    "android-chrome-512x512.png",
    "maskable-icon-192x192.png",
    "maskable-icon-512x512.png",
]


def darken(image: Image.Image) -> Image.Image:
    rgba = np.asarray(image.convert("RGBA")).astype(np.float32)
    r, g, b, a = (rgba[..., i] for i in range(4))
    sky = np.clip((b - np.maximum(r, g) - 15) / 60, 0, 1)
    luma = (0.3 * r + 0.59 * g + 0.11 * b) / 255
    night = np.stack(
        [8 + 22 * luma, 14 + 40 * luma, 34 + 90 * luma], axis=-1
    )  # deep navy, keeps the sky's top-to-bottom gradient
    flower = rgba[..., :3] * 0.82
    out = night * sky[..., None] + flower * (1 - sky[..., None])
    result = np.concatenate([np.clip(out, 0, 255), a[..., None]], axis=-1)
    return Image.fromarray(result.astype(np.uint8), "RGBA")


def main() -> None:
    for name in NAMES:
        src = Image.open(ROOT / "icons" / name)
        dark = darken(src)
        if src.mode == "RGB":
            dark = dark.convert("RGB")
        dark.save(ROOT / "app-icons" / "dark" / name, optimize=True)


if __name__ == "__main__":
    main()
