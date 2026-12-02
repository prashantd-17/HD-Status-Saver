"""Shared geometry so the SVG source and the raster exports cannot drift apart."""
import math

from brand_config import (
    BOOKMARK_H, BOOKMARK_NOTCH, BOOKMARK_R, BOOKMARK_W, BOOKMARK_Y, CENTRE,
    GAP_BISECTOR, GAP_HALF, GAP_OFFSET, RING_RADIUS, RING_STROKE,
    SPARK_ANGLE, SPARK_INNER, SPARK_OUTER, SPARK_RADIUS,
)


def polar(angle_deg: float, radius: float) -> tuple[float, float]:
    a = math.radians(angle_deg)
    return CENTRE + radius * math.cos(a), CENTRE + radius * math.sin(a)


def ring_band(stroke: float = RING_STROKE) -> dict[str, tuple[float, float] | float]:
    """The ring as a filled band whose two arc ends are cut by parallel lines.

    Both ends therefore face the same way, which reads as a deliberate opening rather
    than as a chopped stroke, and keeps the SVG and the raster exports identical.
    """
    outer = RING_RADIUS + stroke / 2
    inner = RING_RADIUS - stroke / 2
    a_outer = math.degrees(math.asin(GAP_OFFSET / outer))
    a_inner = math.degrees(math.asin(GAP_OFFSET / inner))
    return {
        "outer": outer,
        "inner": inner,
        "p1": polar(GAP_BISECTOR + a_outer, outer),
        "p2": polar(GAP_BISECTOR - a_outer, outer),
        "p3": polar(GAP_BISECTOR - a_inner, inner),
        "p4": polar(GAP_BISECTOR + a_inner, inner),
    }


def spark_points() -> list[tuple[float, float]]:
    cx, cy = polar(SPARK_ANGLE, SPARK_RADIUS)
    points = []
    for index in range(8):
        radius = SPARK_OUTER if index % 2 == 0 else SPARK_INNER
        angle = math.radians(-90 + index * 45)
        points.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
    return points


def bookmark_box() -> tuple[float, float, float, float]:
    left = CENTRE - BOOKMARK_W / 2
    top = BOOKMARK_Y - BOOKMARK_H / 2
    return left, top, left + BOOKMARK_W, top + BOOKMARK_H
