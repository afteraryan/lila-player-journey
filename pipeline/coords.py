"""World coordinates to minimap coordinates.

The game is 3D. `x` and `z` are the ground plane, `y` is height. The minimap is
a top-down picture, so only `x` and `z` are used.

We convert to (u, v), a position on the picture as a fraction from 0 to 1:
u = 0 is the left edge, u = 1 the right edge, v = 0 the TOP edge, v = 1 the
bottom edge. Fractions do not depend on the picture's pixel size (the README
says 1024 px, the real files are 4320, 2160 and 9000 px), so any renderer just
multiplies by the size it draws at.

    u = (x - origin_x) / scale
    v = 1 - (z - origin_z) / scale      # flipped: pictures count rows from the top
"""

from __future__ import annotations

import numpy as np

from .config import MapConfig


def world_to_uv(x, z, m: MapConfig):
    """Works on single numbers and on numpy arrays."""
    u = (np.asarray(x, dtype="float64") - m.origin_x) / m.scale
    v = 1.0 - (np.asarray(z, dtype="float64") - m.origin_z) / m.scale
    return u, v


def uv_to_cell(u, v, grid: int):
    """Which heatmap cell a (u, v) position falls in. Cell (0, 0) is top-left."""
    gx = np.clip(np.floor(np.asarray(u) * grid), 0, grid - 1).astype("int32")
    gy = np.clip(np.floor(np.asarray(v) * grid), 0, grid - 1).astype("int32")
    return gx, gy
