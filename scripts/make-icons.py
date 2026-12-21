#!/usr/bin/env python3
"""Generate Stashbook's flat leaf-and-ribbon mark as SVG and PNG icons."""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
GREEN = "#12372a"
CREAM = "#f4f1e8"
GOLD = "#d9a441"


def cubic(p0, p1, p2, p3, steps=10):
    out = []
    for i in range(1, steps + 1):
        t = i / steps
        mt = 1 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        out.append((x, y))
    return out


def leaflet_points(length: float, width: float) -> list[tuple[float, float]]:
    """A serrated leaflet with its base at (0, 0) and tip at (0, -length)."""
    l, w = length, width
    pts: list[tuple[float, float]] = [(0.0, 0.0)]

    def c(p1, p2, p3):
        pts.extend(cubic(pts[-1], p1, p2, p3))

    # Right edge, base to tip.
    c((0.42 * w, -0.06 * l), (0.88 * w, -0.11 * l), (1.02 * w, -0.20 * l))
    pts.append((0.70 * w, -0.25 * l))
    c((0.98 * w, -0.28 * l), (1.08 * w, -0.36 * l), (1.04 * w, -0.43 * l))
    pts.append((0.72 * w, -0.47 * l))
    c((0.98 * w, -0.51 * l), (0.94 * w, -0.61 * l), (0.82 * w, -0.67 * l))
    pts.append((0.48 * w, -0.70 * l))
    c((0.56 * w, -0.79 * l), (0.32 * w, -0.92 * l), (0.0, -l))

    # Left edge, tip back to base (deliberately a little different).
    c((-0.36 * w, -0.91 * l), (-0.64 * w, -0.79 * l), (-0.58 * w, -0.70 * l))
    pts.append((-0.86 * w, -0.67 * l))
    c((-0.98 * w, -0.61 * l), (-1.02 * w, -0.51 * l), (-0.78 * w, -0.47 * l))
    pts.append((-1.08 * w, -0.43 * l))
    c((-1.10 * w, -0.36 * l), (-1.00 * w, -0.28 * l), (-0.74 * w, -0.25 * l))
    pts.append((-1.02 * w, -0.20 * l))
    c((-0.88 * w, -0.11 * l), (-0.42 * w, -0.06 * l), (0.0, 0.0))
    return pts


def rotate(points, angle_deg: float, origin=(32.0, 38.0)):
    a = math.radians(angle_deg)
    ca, sa = math.cos(a), math.sin(a)
    ox, oy = origin
    return [
        (ox + (x * ca - y * sa), oy + (x * sa + y * ca))
        for x, y in points
    ]


LEAFLETS = [
    (86, 21.0, 4.8),
    (-86, 21.0, 4.8),
    (58, 25.5, 5.8),
    (-58, 25.5, 5.8),
    (30, 30.0, 6.6),
    (-30, 30.0, 6.6),
    (0, 33.0, 7.0),
]

RIBBON = [(26.5, 37.0), (37.5, 37.0), (37.5, 61.0), (32.0, 56.0), (26.5, 61.0)]


def build_shapes():
    leaves = []
    for angle, length, width in LEAFLETS:
        pts = rotate(leaflet_points(length, width), angle)
        mid = rotate([(0.0, -2.0), (0.0, -length * 0.78)], angle)
        leaves.append((pts, mid))
    return leaves


def svg_path(points) -> str:
    head, *rest = points
    return f"M{head[0]:.2f} {head[1]:.2f}" + "".join(
        f"L{x:.2f} {y:.2f}" for x, y in rest
    ) + "Z"


def write_svg(path: Path):
    leaves = build_shapes()
    body = [f'<rect x="2" y="2" width="60" height="60" rx="14" fill="{GREEN}"/>']
    body.append(f'<path d="{svg_path(RIBBON)}" fill="{GOLD}"/>')
    for pts, _ in leaves:
        body.append(f'<path d="{svg_path(pts)}" fill="{CREAM}"/>')
    for _, (a, b) in leaves:
        body.append(
            f'<path d="M{a[0]:.2f} {a[1]:.2f}L{b[0]:.2f} {b[1]:.2f}" '
            f'stroke="{GREEN}" stroke-width="1.35" stroke-linecap="round"/>'
        )
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" '
        'role="img" aria-label="Stashbook leaf and bookmark">'
        + "".join(body)
        + "</svg>\n"
    )
    path.write_text(svg, encoding="utf-8")


def render_png(size: int, *, maskable: bool = False, rounded: bool = True) -> Image.Image:
    ss = 4
    canvas = size * ss
    img = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if maskable or not rounded:
        draw.rectangle([0, 0, canvas, canvas], fill=GREEN)
    else:
        radius = int(canvas * 14 / 64)
        draw.rounded_rectangle([0, 0, canvas - 1, canvas - 1], radius=radius, fill=GREEN)

    scale = (size * 0.8 if maskable else size) / 64 * ss
    offset = (canvas - 64 * scale) / 2

    def project(points):
        return [(offset + x * scale, offset + y * scale) for x, y in points]

    draw.polygon(project(RIBBON), fill=GOLD)
    for pts, _ in build_shapes():
        draw.polygon(project(pts), fill=CREAM)
    for _, (a, b) in build_shapes():
        pa, pb = project([a, b])
        draw.line([pa, pb], fill=GREEN, width=max(1, round(1.35 * scale)))

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main():
    icons = PUBLIC / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    write_svg(PUBLIC / "favicon.svg")
    render_png(192).save(icons / "icon-192.png")
    render_png(512).save(icons / "icon-512.png")
    render_png(512, maskable=True, rounded=False).save(icons / "icon-maskable-512.png")
    render_png(180, rounded=False).save(PUBLIC / "apple-touch-icon.png")
    print("wrote favicon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png")


if __name__ == "__main__":
    main()
