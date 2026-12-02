"""Emit the editable SVG sources. Paths and strokes only — no embedded bitmaps, no filters."""
import pathlib

from brand_config import (
    BOOKMARK_NOTCH, BOOKMARK_NOTCH_W, BOOKMARK_R, CENTRE, FOREST, IVORY, MOSS, SAGE, SIZE,
    TILE_RADIUS,
)
from geometry import bookmark_box, ring_band, spark_points


def ring_path() -> str:
    band = ring_band()
    outer, inner = band["outer"], band["inner"]
    (x1, y1), (x2, y2) = band["p1"], band["p2"]
    (x3, y3), (x4, y4) = band["p3"], band["p4"]
    return (
        f"M {x1:.2f} {y1:.2f} "
        f"A {outer:.2f} {outer:.2f} 0 1 1 {x2:.2f} {y2:.2f} "
        f"L {x3:.2f} {y3:.2f} "
        f"A {inner:.2f} {inner:.2f} 0 1 0 {x4:.2f} {y4:.2f} Z"
    )


def bookmark_path() -> str:
    left, top, right, bottom = bookmark_box()
    r = BOOKMARK_R
    tip_y = bottom - BOOKMARK_NOTCH
    notch_l = CENTRE - BOOKMARK_NOTCH_W / 2
    notch_r = CENTRE + BOOKMARK_NOTCH_W / 2
    return (
        f"M {left + r:.2f} {top:.2f} "
        f"H {right - r:.2f} A {r:.2f} {r:.2f} 0 0 1 {right:.2f} {top + r:.2f} "
        f"V {bottom - r:.2f} A {r:.2f} {r:.2f} 0 0 1 {right - r:.2f} {bottom:.2f} "
        f"H {notch_r:.2f} L {CENTRE:.2f} {tip_y:.2f} L {notch_l:.2f} {bottom:.2f} "
        f"H {left + r:.2f} A {r:.2f} {r:.2f} 0 0 1 {left:.2f} {bottom - r:.2f} "
        f"V {top + r:.2f} A {r:.2f} {r:.2f} 0 0 1 {left + r:.2f} {top:.2f} Z"
    )


def spark_path() -> str:
    points = spark_points()
    head = f"M {points[0][0]:.2f} {points[0][1]:.2f} "
    body = " ".join(f"L {x:.2f} {y:.2f}" for x, y in points[1:])
    return head + body + " Z"


def mark(ring: str, bookmark: str, spark: str, scale: float = 1.0) -> str:
    """The whole mark; `scale` pulls it into a larger canvas without moving the geometry."""
    transform = ""
    if scale != 1.0:
        transform = (
            f' transform="translate({CENTRE:.2f} {CENTRE:.2f}) scale({scale:.5f}) '
            f'translate({-CENTRE:.2f} {-CENTRE:.2f})"'
        )
    return (
        f"  <g{transform}>\n"
        f'    <path d="{ring_path()}" fill="{ring}" fill-rule="nonzero" />\n'
        f'    <path d="{bookmark_path()}" fill="{bookmark}" />\n'
        f'    <path d="{spark_path()}" fill="{spark}" />\n'
        f"  </g>"
    )


def svg(body: str, background: str | None = None, radius: float = 0.0) -> str:
    rect = ""
    if background:
        rect = (
            f'  <rect width="{SIZE}" height="{SIZE}" rx="{radius:.2f}" fill="{background}" />\n'
        )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}" width="{SIZE}" '
        f'height="{SIZE}" role="img" aria-label="HD Status Saver">\n'
        f"{rect}{body}\n</svg>\n"
    )


def write_all(root: pathlib.Path) -> None:
    for folder in ("logo", "android", "wordmark"):
        (root / folder).mkdir(parents=True, exist_ok=True)

    (root / "logo" / "hds-mark.svg").write_text(svg(mark(IVORY, IVORY, SAGE)), encoding="utf-8")
    (root / "logo" / "hds-mark-monochrome.svg").write_text(
        svg(mark("#FFFFFF", "#FFFFFF", "#FFFFFF")), encoding="utf-8"
    )
    (root / "logo" / "hds-mark-on-light.svg").write_text(
        svg(mark(FOREST, FOREST, MOSS)), encoding="utf-8"
    )
    (root / "logo" / "hds-mark-on-dark.svg").write_text(
        svg(mark(IVORY, IVORY, SAGE)), encoding="utf-8"
    )
    (root / "logo" / "hds-mark-on-forest-tile.svg").write_text(
        svg(mark(IVORY, IVORY, SAGE, scale=0.86), background=FOREST, radius=TILE_RADIUS),
        encoding="utf-8",
    )
    (root / "logo" / "hds-app-icon.svg").write_text(
        svg(mark(IVORY, IVORY, SAGE, scale=0.86), background=FOREST, radius=TILE_RADIUS),
        encoding="utf-8",
    )

    (root / "android" / "ic_launcher_background.svg").write_text(
        svg(f'  <rect width="{SIZE}" height="{SIZE}" fill="{FOREST}" />'), encoding="utf-8"
    )
    (root / "android" / "ic_launcher_foreground.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="108" height="108">\n'
        f'  <g transform="scale(0.105469)">\n{mark(IVORY, IVORY, SAGE, scale=0.62)}\n  </g>\n</svg>\n',
        encoding="utf-8",
    )
    (root / "android" / "ic_launcher_monochrome.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="108" height="108">\n'
        f'  <g transform="scale(0.105469)">\n{mark("#FFFFFF", "#FFFFFF", "#FFFFFF", scale=0.62)}\n  </g>\n</svg>\n',
        encoding="utf-8",
    )

    for name, ink, sub in (("forest", FOREST, MOSS), ("ivory", IVORY, SAGE)):
        (root / "wordmark" / f"hds-wordmark-{name}.svg").write_text(
            lockup(mark(ink, ink, SAGE if ink == IVORY else MOSS), ink, sub), encoding="utf-8"
        )


def lockup(mark_body: str, ink: str, sub: str) -> str:
    """Horizontal lockup at 1600 × 512: mark, product name, tagline."""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 512" width="1600" height="512" role="img" aria-label="HD Status Saver — Save. Create. Share.">
  <g transform="translate(40 96) scale(0.3125)">{mark_body}</g>
  <text x="392" y="256" font-family="'Noto Sans','Segoe UI',system-ui,sans-serif" font-size="128"
        font-weight="700" letter-spacing="-2" fill="{ink}">HD Status Saver</text>
  <text x="396" y="338" font-family="'Noto Sans','Segoe UI',system-ui,sans-serif" font-size="52"
        font-weight="500" letter-spacing="7" fill="{sub}">SAVE. CREATE. SHARE.</text>
</svg>
"""
