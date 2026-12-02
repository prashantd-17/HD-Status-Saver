"""HD Status Saver — single source of truth for brand geometry and colour.

Every asset in `brand/` and every platform icon is generated from these numbers by
`brand/build/build_assets.py`, so a change here propagates everywhere. Geometry lives in a
1024 × 1024 master square; the Android adaptive icon simply scales the same mark into the
108 dp canvas.
"""

FOREST = "#183B35"      # primary — tile, ring on light, wordmark
MOSS = "#416B55"        # secondary — deep sage, dark-theme ring accent
SAGE = "#A9C7AD"        # accent — the spark, soft highlights
IVORY = "#F5F5F0"       # light surface, mark on forest
CHARCOAL = "#141A17"    # contrast text
NIGHT = "#0E1512"       # dark surface

# Master square
SIZE = 1024
CENTRE = 512.0

# Status ring
RING_RADIUS = 318.0
RING_STROKE = 104.0        # 10 % of the canvas: readable at 24 px
GAP_BISECTOR = -45.0       # degrees, y-down: opening faces the upper right
GAP_HALF = 23.0            # half-angle of the opening (46° total)
GAP_START = GAP_BISECTOR - GAP_HALF
GAP_END = GAP_BISECTOR + GAP_HALF
GAP_OFFSET = RING_RADIUS * __import__("math").sin(__import__("math").radians(GAP_HALF))

# Bookmark (the "saved" half of the idea)
BOOKMARK_W = 168.0
BOOKMARK_H = 244.0
BOOKMARK_Y = 516.0         # centre; nudged down so the spark balances the composition
BOOKMARK_R = 24.0
BOOKMARK_NOTCH = 84.0
BOOKMARK_NOTCH_W = 104.0   # narrower than the ribbon: leaves two clean legs

# Spark (the "create" half of the idea)
SPARK_OUTER = 72.0
SPARK_INNER = 25.0
SPARK_ANGLE = -45.0
SPARK_RADIUS = RING_RADIUS    # sits centred in the ring's opening

# App tile
TILE_RADIUS = 232.0        # 22.6 % — matches the platform squircle family
