#!/usr/bin/env python3
"""Generate the Stashbook mark: a gold-lidded stash jar with a cannabis leaf cutout."""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"

GREEN = "#12372a"
CREAM = "#f4f1e8"
GOLD = "#d9a441"

SIZE = 64
TILE_RADIUS = 14

LID = (18, 10, 28, 8, 3)
JAR = (14, 21, 36, 33, 9)
LEAF_BASE = (32.0, 45.0)
LEAFLETS = [
    (0, 20.0, 5.4),
    (24, 18.0, 4.8),
    (-24, 18.0, 4.8),
    (48, 15.5, 4.4),
    (-48, 15.5, 4.4),
    (72, 12.5, 4.0),
    (-72, 12.5, 4.0),
]
STEM = ((32.0, 45.0), (32.0, 50.0), 2.4)


def _rgba(hex_color: str) -> tuple[int, int, int, int]:
    value = hex_color.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), 255)


def leaflet_geometry(angle: float, length: float, width: float):
    """Return the base, tip and two quadratic control points for one leaflet."""
    bx, by = LEAF_BASE
    theta = math.radians(angle)
    dx, dy = math.sin(theta), -math.cos(theta)
    px, py = math.cos(theta), math.sin(theta)
    tx, ty = bx + dx * length, by + dy * length
    mx, my = (bx + tx) / 2, (by + ty) / 2
    return (bx, by), (tx, ty), (mx + px * width, my + py * width), (mx - px * width, my - py * width)


def leaflet_path(angle: float, length: float, width: float) -> str:
    (bx, by), (tx, ty), (c1x, c1y), (c2x, c2y) = leaflet_geometry(angle, length, width)
    return (
        f"M{bx:.2f} {by:.2f} "
        f"Q{c1x:.2f} {c1y:.2f} {tx:.2f} {ty:.2f} "
        f"Q{c2x:.2f} {c2y:.2f} {bx:.2f} {by:.2f} Z"
    )


def leaflet_polygon(angle: float, length: float, width: float, steps: int = 24) -> list[tuple[float, float]]:
    (bx, by), (tx, ty), (c1x, c1y), (c2x, c2y) = leaflet_geometry(angle, length, width)
    points: list[tuple[float, float]] = []
    for t in (i / steps for i in range(steps + 1)):
        u = 1 - t
        points.append((u * u * bx + 2 * u * t * c1x + t * t * tx, u * u * by + 2 * u * t * c1y + t * t * ty))
    for t in (i / steps for i in range(steps, -1, -1)):
        u = 1 - t
        points.append((u * u * tx + 2 * u * t * c2x + t * t * bx, u * u * ty + 2 * u * t * c2y + t * t * by))
    return points


def build_svg() -> str:
    paths = "\n".join(f'  <path d="{leaflet_path(a, l, w)}" fill="{GREEN}"/>' for a, l, w in LEAFLETS)
    lx, ly, lw, lh, lr = LID
    jx, jy, jw, jh, jr = JAR
    (sx1, sy1), (sx2, sy2), sw = STEM
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}" role="img" aria-label="Stashbook">
  <title>Stashbook</title>
  <rect width="{SIZE}" height="{SIZE}" rx="{TILE_RADIUS}" fill="{GREEN}"/>
  <rect x="{lx}" y="{ly}" width="{lw}" height="{lh}" rx="{lr}" fill="{GOLD}"/>
  <rect x="{jx}" y="{jy}" width="{jw}" height="{jh}" rx="{jr}" fill="{CREAM}"/>
{paths}
  <path d="M{sx1:.0f} {sy1:.0f}V{sy2:.0f}" fill="none" stroke="{GREEN}" stroke-width="{sw}" stroke-linecap="round"/>
</svg>
"""


def render_png(size: int, *, full_bleed: bool) -> Image.Image:
    scale = 4
    canvas = size * scale
    unit = canvas / SIZE
    image = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    def px(value: float) -> int:
        return round(value * unit)

    if full_bleed:
        draw.rectangle([0, 0, canvas, canvas], fill=_rgba(GREEN))
    else:
        draw.rounded_rectangle([0, 0, canvas - 1, canvas - 1], radius=px(TILE_RADIUS), fill=_rgba(GREEN))

    lx, ly, lw, lh, lr = LID
    draw.rounded_rectangle(
        [px(lx), px(ly), px(lx + lw), px(ly + lh)],
        radius=px(lr),
        fill=_rgba(GOLD),
    )

    jx, jy, jw, jh, jr = JAR
    draw.rounded_rectangle(
        [px(jx), px(jy), px(jx + jw), px(jy + jh)],
        radius=px(jr),
        fill=_rgba(CREAM),
    )

    for angle, length, width in LEAFLETS:
        draw.polygon([(px(x), px(y)) for x, y in leaflet_polygon(angle, length, width)], fill=_rgba(GREEN))

    (sx1, sy1), (sx2, sy2), sw = STEM
    width = max(1, px(sw))
    draw.line([(px(sx1), px(sy1)), (px(sx2), px(sy2))], fill=_rgba(GREEN), width=width)
    radius = width / 2
    for x, y in ((sx1, sy1), (sx2, sy2)):
        draw.ellipse([px(x) - radius, px(y) - radius, px(x) + radius, px(y) + radius], fill=_rgba(GREEN))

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
