#!/usr/bin/env python3
"""
Copies the root profile.png (WITHOUT modifying it!) into:
  1. site/assets/img/profile.png         (byte-for-byte copy for site/index.html & GitHub Pages)
  2. Embeds a PNG data URI into assets/readme/hero-banner.svg and
     assets/readme/hero-banner-light.svg so the GitHub profile README renders
     your exact portrait layered in front of the circular LY rings.

Uses Python standard library only (no pip install required). If Pillow is
installed, the SVG-embedded copy is gently resized to <=560px wide for faster
README loading; profile.png itself is NEVER modified.

Usage:
  python scripts/make-hero-portrait.py
"""

import base64
import io
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "profile.png"
SITE_OUT = ROOT / "site" / "assets" / "img" / "profile.png"
SVGS = [
    ROOT / "assets" / "readme" / "hero-banner.svg",
    ROOT / "assets" / "readme" / "hero-banner-light.svg",
]
EMBED_MAX_WIDTH = 560


def build_embed_bytes(src: Path) -> bytes:
    """Return PNG bytes for inline SVG embedding without altering src."""
    try:
        from PIL import Image  # optional optimization only

        img = Image.open(src).convert("RGBA")
        if img.width > EMBED_MAX_WIDTH:
            ratio = EMBED_MAX_WIDTH / img.width
            img = img.resize(
                (EMBED_MAX_WIDTH, int(img.height * ratio)),
                Image.Resampling.LANCZOS,
            )
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        return buf.getvalue()
    except Exception:
        return src.read_bytes()


def main() -> None:
    if not SRC.exists():
        raise FileNotFoundError(f"Source portrait not found: {SRC}")

    # 1. Byte-for-byte copy for site/index.html (leaves profile.png untouched)
    SITE_OUT.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(SRC, SITE_OUT)
    print(f"Copied profile.png -> {SITE_OUT}")

    # 2. Embed inline into both dark and light GitHub README hero SVGs
    b64 = base64.b64encode(build_embed_bytes(SRC)).decode("ascii")
    data_uri = f"data:image/png;base64,{b64}"

    box_w, box_h = 465, 482
    slot_svg = (
        f'<g id="hero-portrait-slot" mask="url(#hero-portrait-fade)">'
        f'<image href="{data_uri}" xlink:href="{data_uri}" x="725" y="0" width="{box_w}" height="{box_h}" '
        f'preserveAspectRatio="xMidYMax meet"/></g>'
    )

    pattern = re.compile(
        r'<g id="hero-portrait-slot"[^>]*>.*?</g>', re.DOTALL
    )
    for svg_path in SVGS:
        if not svg_path.exists():
            continue
        text = svg_path.read_text(encoding="utf-8")
        if pattern.search(text):
            updated = pattern.sub(slot_svg, text, count=1)
            svg_path.write_text(updated, encoding="utf-8")
            print(f"Embedded profile.png -> {svg_path}")
        else:
            print(f'Skipped {svg_path}: <g id="hero-portrait-slot"> not found')

    print("Done! Original profile.png was not modified.")


if __name__ == "__main__":
    main()
