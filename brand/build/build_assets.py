"""Generate every brand raster from the shared geometry.

Run from the repository root:

    python3 -m venv .venv-brand && .venv-brand/bin/pip install pillow
    .venv-brand/bin/python brand/build/build_assets.py

Pillow is a build-time tool only; it is not an application dependency. The SVG sources are
written first (they are the editable originals) and the PNGs are produced from the same
parameters, so the two can never disagree.
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))

import math

from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import svg_source  # noqa: E402
from brand_config import (  # noqa: E402
    BOOKMARK_NOTCH, BOOKMARK_NOTCH_W, BOOKMARK_R, FOREST, GAP_BISECTOR, GAP_OFFSET, IVORY,
    NIGHT, RING_RADIUS, RING_STROKE, SAGE, SIZE, TILE_RADIUS,
)
from geometry import bookmark_box, ring_band  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
BRAND = ROOT / "brand"
SS = 4  # supersampling factor


def _mask(size: int, draw_fn):
    img = Image.new("L", (size * SS, size * SS), 0)
    draw_fn(ImageDraw.Draw(img), size * SS)
    return img


def _ring_mask(canvas: int, scale: float, offset: float, stroke: float = RING_STROKE):
    """Annulus minus a slot with parallel sides — the filled band drawn by svg_source."""
    def draw(d, px):
        unit = px / SIZE * scale
        cx = cy = px / 2 + offset * unit
        band = ring_band(stroke)
        outer = band["outer"] * unit
        inner = band["inner"] * unit
        d.ellipse([cx - outer, cy - outer, cx + outer, cy + outer], fill=255)
        d.ellipse([cx - inner, cy - inner, cx + inner, cy + inner], fill=0)
        half = GAP_OFFSET * unit
        reach = outer * 1.3
        ux, uy = math.cos(math.radians(GAP_BISECTOR)), math.sin(math.radians(GAP_BISECTOR))
        vx, vy = -uy, ux
        slot = [
            (cx + vx * half, cy + vy * half),
            (cx + ux * reach + vx * half, cy + uy * reach + vy * half),
            (cx + ux * reach - vx * half, cy + uy * reach - vy * half),
            (cx - vx * half, cy - vy * half),
        ]
        d.polygon(slot, fill=0)

    return _mask(canvas, draw)


def _bookmark_mask(canvas: int, scale: float, offset: float):
    def draw(d, px):
        unit = px / SIZE * scale
        cx = cy = px / 2 + offset * unit
        left, top, right, bottom = bookmark_box()
        box = [
            cx + (left - 512) * unit, cy + (top - 512) * unit,
            cx + (right - 512) * unit, cy + (bottom - 512) * unit,
        ]
        d.rounded_rectangle(box, radius=BOOKMARK_R * unit, fill=255)
        tip = cy + (bottom - BOOKMARK_NOTCH - 512) * unit
        notch = BOOKMARK_NOTCH_W / 2 * unit
        d.polygon(
            [(cx - notch, box[3] + 4), (cx + notch, box[3] + 4), (cx, tip)],
            fill=0,
        )

    return _mask(canvas, draw)


def _spark_mask(canvas: int, scale: float, offset: float):
    from geometry import spark_points

    def draw(d, px):
        unit = px / SIZE * scale
        cx = cy = px / 2 + offset * unit
        points = [
            (cx + (x - 512) * unit, cy + (y - 512) * unit) for x, y in spark_points()
        ]
        d.polygon(points, fill=255)

    return _mask(canvas, draw)


def mark_image(canvas: int, scale: float, ring_color: str, bookmark_color: str,
               spark_color: str | None, small: bool = False) -> Image.Image:
    """The mark on transparency, rendered at `canvas` px.

    `small` applies an optical correction for favicon/legacy-launcher sizes: a slightly
    thicker ring and a larger spark, so the silhouette survives at 24–48 px.
    """
    big = canvas * SS
    stroke = RING_STROKE + 14 if small else RING_STROKE
    layer = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    rings = _ring_mask(canvas, scale, 0, stroke).resize((big, big), Image.LANCZOS)
    books = _bookmark_mask(canvas, scale, 0).resize((big, big), Image.LANCZOS)
    layer.paste(Image.new("RGBA", (big, big), ring_color), (0, 0), rings)
    layer.paste(Image.new("RGBA", (big, big), bookmark_color), (0, 0), books)
    if spark_color:
        sparks = _spark_mask(canvas, scale * (1.18 if small else 1.0), 0).resize((big, big), Image.LANCZOS)
        layer.paste(Image.new("RGBA", (big, big), spark_color), (0, 0), sparks)
    return layer.resize((canvas, canvas), Image.LANCZOS)


def tile_image(canvas: int, *, background: str = FOREST, radius_ratio: float = TILE_RADIUS / SIZE,
               circle: bool = False, mark_scale: float = 0.86, maskable: bool = False) -> Image.Image:
    small = canvas <= 96
    big = canvas * SS
    base = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    if maskable:
        ImageDraw.Draw(base).rectangle([0, 0, big, big], fill=background)
    elif circle:
        ImageDraw.Draw(base).ellipse([0, 0, big - 1, big - 1], fill=background)
    else:
        ImageDraw.Draw(base).rounded_rectangle(
            [0, 0, big - 1, big - 1], radius=int(big * radius_ratio), fill=background
        )
    scale = mark_scale * (0.74 if maskable else 1.0)
    mark = mark_image(canvas, scale, IVORY, IVORY, SAGE, small=small)
    base.alpha_composite(mark.resize((big, big), Image.LANCZOS))
    return base.resize((canvas, canvas), Image.LANCZOS)


def wordmark_png(width: int, ink: str, sub: str, font_dir: pathlib.Path) -> Image.Image:
    height = int(width * 512 / 1600)
    img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    mark_px = int(width * 0.16)
    img.alpha_composite(mark_image(mark_px, 1.0, ink, ink, SAGE if ink == IVORY else None),
                        (int(width * 0.025), int(height * 0.19)))
    title = ImageFont.truetype(str(font_dir / "DejaVuSans-Bold.ttf"), int(width * 0.080))
    tagline = ImageFont.truetype(str(font_dir / "DejaVuSans.ttf"), int(width * 0.0325))
    d = ImageDraw.Draw(img)
    d.text((width * 0.245, height * 0.30), "HD Status Saver", font=title, fill=ink, anchor="lm")
    d.text((width * 0.247, height * 0.575), "S A V E .   C R E A T E .   S H A R E .",
           font=tagline, fill=sub, anchor="lm")
    return img


def write_png(img: Image.Image, path: pathlib.Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)


def _splash(width: int, height: int, background: str, folder: pathlib.Path) -> None:
    """Brand-surface launch image at a given pixel size (mark ≈ 26 % of the short side)."""
    canvas = Image.new("RGBA", (width, height), background)
    side = int(min(width, height) * 0.26)
    logo = tile_image(side, radius_ratio=TILE_RADIUS / SIZE)
    canvas.alpha_composite(logo, ((width - side) // 2, (height - side) // 2))
    write_png(canvas, folder / "splash.png")


def build() -> None:
    svg_source.write_all(BRAND)

    png = BRAND / "png"
    write_png(tile_image(1024), png / "hds-app-icon-1024.png")
    write_png(tile_image(512), png / "hds-app-icon-512.png")
    write_png(mark_image(1024, 1.0, IVORY, IVORY, SAGE), png / "hds-mark-ivory-1024.png")
    write_png(mark_image(512, 1.0, IVORY, IVORY, SAGE), png / "hds-mark-ivory-512.png")
    write_png(mark_image(512, 1.0, FOREST, FOREST, "#416B55"), png / "hds-mark-forest-512.png")
    write_png(mark_image(512, 1.0, "#FFFFFF", "#FFFFFF", "#FFFFFF"),
              png / "hds-mark-monochrome-512.png")
    write_png(tile_image(512, maskable=True), png / "hds-app-icon-maskable-512.png")
    write_png(tile_image(512, circle=True), png / "hds-app-icon-round-512.png")

    font_dir = pathlib.Path("/usr/share/fonts/truetype/dejavu")
    if font_dir.exists():
        write_png(wordmark_png(1600, FOREST, "#416B55", font_dir),
                  BRAND / "wordmark" / "hds-wordmark-forest-1600.png")
        write_png(wordmark_png(1600, IVORY, SAGE, font_dir),
                  BRAND / "wordmark" / "hds-wordmark-ivory-1600.png")

    # ── Web ────────────────────────────────────────────────────────────────
    web = ROOT / "public"
    icons = web / "icons"
    write_png(tile_image(192), icons / "app-icon-192.png")
    write_png(tile_image(512), icons / "app-icon-512.png")
    write_png(tile_image(512, maskable=True), icons / "app-icon-maskable-512.png")
    write_png(tile_image(180), web / "apple-touch-icon.png")
    favicon = tile_image(64)
    write_png(favicon.resize((32, 32), Image.LANCZOS), web / "favicon.png")
    favicon.resize((48, 48), Image.LANCZOS).save(
        web / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)]
    )

    # ── Android launcher icons ─────────────────────────────────────────────
    res = ROOT / "android/app/src/main/res"
    legacy = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    foreground = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
    for density, size in legacy.items():
        write_png(tile_image(size, radius_ratio=0.0), res / f"mipmap-{density}" / "ic_launcher.png")
        write_png(tile_image(size, circle=True), res / f"mipmap-{density}" / "ic_launcher_round.png")
    for density, size in foreground.items():
        write_png(mark_image(size, 0.62 * 1024 / 1024, IVORY, IVORY, SAGE),
                  res / f"mipmap-{density}" / "ic_launcher_foreground.png")
    write_png(mark_image(512, 0.62, "#FFFFFF", "#FFFFFF", "#FFFFFF"),
              res / "drawable" / "ic_launcher_monochrome.png")

    # ── Splash ─────────────────────────────────────────────────────────────
    # Capacitor draws its launch screen from @drawable/splash with CENTER_CROP, so the
    # bitmaps are generated per density *and* orientation (the layout Capacitor expects)
    # instead of one 2732 px square that would decode to ~30 MB on every launch.
    write_png(tile_image(512), res / "drawable" / "ic_splash_mark.png")
    portrait = {"mdpi": (320, 480), "hdpi": (480, 800), "xhdpi": (720, 1280),
                "xxhdpi": (960, 1600), "xxxhdpi": (1280, 1920)}
    landscape = {k: (h, w) for k, (w, h) in portrait.items()}
    for background, night in ((IVORY, False), (NIGHT, True)):
        suffix = "-night" if night else ""
        mode = "night-" if night else ""
        for density, (width, height) in portrait.items():
            _splash(width, height, background, res / f"drawable-port-{mode}{density}")
        for density, (width, height) in landscape.items():
            _splash(width, height, background, res / f"drawable-land-{mode}{density}")
        _splash(1080, 1920, background, res / f"drawable{suffix}")

    splash_dir = BRAND / "splash"
    write_png(tile_image(1024), splash_dir / "splash-light-1024.png")
    night = Image.new("RGBA", (1024, 1024), NIGHT)
    night.alpha_composite(tile_image(512), (256, 256))
    write_png(night, splash_dir / "splash-dark-1024.png")

    print("brand assets written")


if __name__ == "__main__":
    build()
