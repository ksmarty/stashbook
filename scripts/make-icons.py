#!/usr/bin/env python3
"""Generate the Stashbook mark: a bold cream leaf-and-journal glyph on a green tile."""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"

GREEN = "#12372a"
CREAM = "#f4f1e8"

SIZE = 512
RADIUS = 116

LEAFLETS = [
    (0, 208, 88),
    (-44, 170, 74),
    (44, 170, 74),
    (-82, 136, 62),
    (82, 136, 62),
]
ORIGIN = (256.0, 290.0)
BOOK_Y = 336
BOOK_H = 96
BOOK_RX = 24
LEFT_PAGE = (84, BOOK_Y, 158, BOOK_H)
RIGHT_PAGE = (270, BOOK_Y, 158, BOOK_H)
PAGE_LINES = [
    (112, 364, 96, 12),
    (112, 388, 68, 12),
    (304, 364, 96, 12),
    (304, 388, 68, 12),
]


def leaflet_polygon(angle: float, length: float, width: float, steps: int = 28) -> list[tuple[float, float]]:
    ox, oy = ORIGIN
    a = math.radians(angle)
    dx, dy = math.sin(a), -math.cos(a)
    px, py = math.cos(a), math.sin(a)
    points: list[tuple[float, float]] = []
    for side in (-1, 1):
        indices = range(steps + 1) if side == -1 else range(steps, -1, -1)
        for i in indices:
            t = i / steps
            r = length * t
            half = (width / 2) * (math.sin(math.pi * (t**0.85)) ** 0.72)
            points.append((ox + dx * r + side * px * half, oy + dy * r + side * py * half))
    return points


def svg_points(points: list[tuple[float, float]]) -> str:
    return " ".join(f"{x:.1f},{y:.1f}" for x, y in points)


def build_svg() -> str:
    shapes = []
    for angle, length, width in LEAFLETS:
        shapes.append(
            f'    <polygon points="{svg_points(leaflet_polygon(angle, length, width))}" />'
        )
    lines = "\n".join(
        f'  <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{h / 2:g}" fill="{GREEN}" />'
        for x, y, w, h in PAGE_LINES
    )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}" role="img" aria-label="Stashbook">
  <title>Stashbook</title>
  <rect width="{SIZE}" height="{SIZE}" rx="{RADIUS}" fill="{GREEN}" />
  <rect x="10" y="10" width="{SIZE - 20}" height="{SIZE - 20}" rx="{RADIUS - 8}" fill="none" stroke="{CREAM}" stroke-opacity="0.14" stroke-width="12" />
  <rect x="244" y="266" width="24" height="86" rx="12" fill="{CREAM}" />
  <g fill="{CREAM}" stroke="{GREEN}" stroke-width="10" stroke-linejoin="round">
{chr(10).join(shapes)}
  </g>
  <rect x="{LEFT_PAGE[0]}" y="{LEFT_PAGE[1]}" width="{LEFT_PAGE[2]}" height="{LEFT_PAGE[3]}" rx="{BOOK_RX}" fill="{CREAM}" />
  <rect x="{RIGHT_PAGE[0]}" y="{RIGHT_PAGE[1]}" width="{RIGHT_PAGE[2]}" height="{RIGHT_PAGE[3]}" rx="{BOOK_RX}" fill="{CREAM}" />
{lines}
</svg>
"""


def render_png(size: int, *, full_bleed: bool) -> Image.Image:
    scale = 4
    s = size * scale
    unit = s / SIZE
    image = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    def sc(v: float) -> int:
        return round(v * unit)

    if full_bleed:
        draw.rectangle([0, 0, s, s], fill=GREEN)
    else:
        draw.rounded_rectangle([0, 0, s - 1, s - 1], radius=sc(RADIUS), fill=GREEN)
        draw.rounded_rectangle(
            [sc(10), sc(10), s - 1 - sc(10), s - 1 - sc(10)],
            radius=sc(RADIUS - 8),
            outline=(244, 241, 232, 36),
            width=max(1, sc(12)),
        )

    draw.rounded_rectangle(
        [sc(244), sc(266), sc(244 + 24), sc(266 + 86)],
        radius=sc(12),
        fill=CREAM,
    )
    stroke = max(1, sc(10))
    for angle, length, width in LEAFLETS:
        pts = [(sc(x), sc(y)) for x, y in leaflet_polygon(angle, length, width)]
        draw.polygon(pts, fill=CREAM, outline=GREEN, width=stroke)
        draw.line(pts + [pts[0]], fill=GREEN, width=stroke, joint="curve")

    for x, y, w, h in (LEFT_PAGE, RIGHT_PAGE):
        draw.rounded_rectangle([sc(x), sc(y), sc(x + w), sc(y + h)], radius=sc(BOOK_RX), fill=CREAM)
    for x, y, w, h in PAGE_LINES:
        draw.rounded_rectangle([sc(x), sc(y), sc(x + w), sc(y + h)], radius=sc(h / 2), fill=GREEN)

    return image.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    (PUBLIC / "icons").mkdir(parents=True, exist_ok=True)
    (PUBLIC / "favicon.svg").write_text(build_svg(), encoding="utf-8")
    render_png(192, full_bleed=False).save(PUBLIC / "icons" / "icon-192.png")
    render_png(512, full_bleed=False).save(PUBLIC / "icons" / "icon-512.png")
    render_png(512, full_bleed=True).save(PUBLIC / "icons" / "icon-maskable-512.png")
    render_png(180, full_bleed=True).save(PUBLIC / "apple-touch-icon.png")
    print("wrote favicon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png")


if __name__ == "__main__":
    main()
