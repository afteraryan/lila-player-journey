"""The coordinate conversion, checked against the worked example in LILA's README."""

import numpy as np
import pytest

from pipeline.config import load_config
from pipeline.coords import uv_to_cell, world_to_uv

CFG = load_config()


def test_readme_worked_example():
    # README: AmbroseValley, world x=-301.45, z=-355.55 lands on pixel (78, 890)
    # of a 1024 px picture.
    u, v = world_to_uv(-301.45, -355.55, CFG.maps["AmbroseValley"])
    assert round(float(u) * 1024) == 78
    assert round(float(v) * 1024) == 890


@pytest.mark.parametrize("map_id", ["AmbroseValley", "GrandRift", "Lockdown"])
def test_corners(map_id):
    m = CFG.maps[map_id]
    # the origin is the bottom-left corner of the picture
    assert world_to_uv(m.origin_x, m.origin_z, m) == (0.0, 1.0)
    # one full scale further in x and z is the top-right corner
    assert world_to_uv(m.origin_x + m.scale, m.origin_z + m.scale, m) == (1.0, 0.0)


def test_north_is_up():
    # a bigger world z must be higher on the picture (a smaller v)
    m = CFG.maps["Lockdown"]
    _, v_south = world_to_uv(0, -100, m)
    _, v_north = world_to_uv(0, 100, m)
    assert v_north < v_south


def test_cells_stay_inside_the_grid():
    gx, gy = uv_to_cell(np.array([0.0, 0.5, 1.0]), np.array([0.0, 0.5, 1.0]), 256)
    assert gx.tolist() == [0, 128, 255]
    assert gy.tolist() == [0, 128, 255]
