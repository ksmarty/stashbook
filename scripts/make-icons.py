#!/usr/bin/env python3
"""Generate Stashbook PWA icons and favicon from one parametric leaf design."""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
ICONS = PUBLIC / "icons"

GREEN = "#12372a"
GREEN_DEEP = "#0c281e"
CREAM = "#f4f1e8"
GOLD = "#d9a441"


def leaflet_points(cx: float, cy: float, angle_deg: float, length: float, width: float, steps: int = 40):
    angle = math.radians(angle_deg)
    cos_a, sin_a = math.cos(angle), math.sin(angle)
    left, right = [], []
    for i in range(steps + 1):
        t = i / steps
        half = width * (math.sin(math.pi * t) ** 0.8) * (1 - 0.22 * t)
        y = -length * t
        for half_x, bucket in ((-half, left), (half, right)):
            x = half_x
            bucket.append((cx + x * cos_a - y * sin_a, cy + x * sin_a + y * cos_a))
    return left + right[::-1]


def leaf_polygons(cx: float, cy: float, scale: float):
    specs = [
        (-72, 0.50, 0.115),
        (-48, 0.70, 0.135),
        (-24, 0.88, 0.15),
        (0, 1.0, 0.16),
        (24, 0.88, 0.15),
        (48, 0.70, 0.135),
        (72, 0.50, 0.115),
    ]
    polygons = []
    for angle, length, width in specs:
        polygons.append(
            leaflet_points(cx, cy, angle, scale * length, scale * width)
        )
    return polygons


def star_points(cx: float, cy: float, outer: float, inner: float, points: int = 5):
    coords = []
    for i in range(points * 2):
        radius = outer if i % 2 == 0 else inner
        angle = -math.pi / 2 + i * math.pi / points
        coords.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
    return coords


def draw_icon(size: int, maskable: bool) -> Image.Image:
    supersample = 4
    s = size * supersample
    image = Image.new("RGBA", (s, s), GREEN)
    draw = ImageDraw.Draw(image)

    # Soft radial-ish vignette rings for depth.
    draw.ellipse((-0.15 * s, -0.25 * s, 1.15 * s, 1.05 * s), fill=GREEN_DEEP)
    draw.ellipse((-0.05 * s, -0.1 * s, 1.05 * s, 1.0 * s), fill=GREEN)

    scale = s * (0.44 if maskable else 0.54)
    base_x, base_y = s * 0.5, s * (0.62 if maskable else 0.64)
    for polygon in leaf_polygons(base_x, base_y, scale):
        draw.polygon(polygon, fill=CREAM)

    # Stem
    stem_w = s * 0.022
    draw.rounded_rectangle(
        (base_x - stem_w / 2, base_y - s * 0.01, base_x + stem_w / 2, base_y + s * 0.11),
        radius=stem_w / 2,
        fill=CREAM,
    )

    # Small gold star, bottom-right of the leaf.
    star_cx, star_cy = s * 0.735, s * 0.72
    star_r = s * (0.075 if maskable else 0.085)
    draw.polygon(star_points(star_cx, star_cy, star_r, star_r * 0.45), fill=GOLD)
    return image.resize((size, size), Image.LANCZOS)


def svg_source() -> str:
    size = 64
    scale = size * 0.54
    base_x, base_y = size * 0.5, size * 0.64
    paths = []
    for polygon in leaf_polygons(base_x, base_y, scale):
        pts = " ".join(f"{x:.2f},{y:.2f}" for x, y in polygon)
        paths.append(f'<polygon points="{pts}" fill="{CREAM}"/>')
    star = " ".join(
        f"{x:.2f},{y:.2f}"
        for x, y in star_points(size * 0.735, size * 0.72, size * 0.085, size * 0.038)
    )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Stashbook">
  <rect width="64" height="64" rx="14" fill="{GREEN}"/>
  <circle cx="32" cy="32" r="27" fill="{GREEN_DEEP}"/>
  <circle cx="32" cy="31" r="23" fill="{GREEN}"/>
  {''.join(paths)}
  <rect x="30.9" y="{base_y - 0.6:.2f}" width="1.4" height="7.4" rx="0.7" fill="{CREAM}"/>
  <polygon points="{star}" fill="{GOLD}"/>
</svg>
"""


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    (PUBLIC / "favicon.svg").write_text(svg_source(), encoding="utf-8")
    draw_icon(192, maskable=False).save(ICONS / "icon-192.png")
    draw_icon(512, maskable=False).save(ICONS / "icon-512.png")
    draw_icon(512, maskable=True).save(ICONS / "icon-maskable-512.png")
    draw_icon(180, maskable=False).save(PUBLIC / "apple-touch-icon.png")
    print("Generated favicon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png")


if __name__ == "__main__":
    main()
