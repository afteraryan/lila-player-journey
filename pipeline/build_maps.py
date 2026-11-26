"""Make web-sized copies of the minimap pictures.

    python -m pipeline.build_maps --source data/raw/player_data.zip

LILA's pictures are 4320, 2160 and 9000 px wide (30 MB together). The website
gets square WebP copies of one size. Positions are stored as fractions of the
picture (see coords.py), so the size chosen here does not affect accuracy.

GrandRift is 2160 x 2158 px, two rows short of square. It is stretched to
square, which moves a point by at most 0.1 percent of the map.
"""

from __future__ import annotations

import argparse
import io
import zipfile
from pathlib import Path

from PIL import Image

from .config import REPO_DIR, load_config

Image.MAX_IMAGE_PIXELS = None  # the 9000 px picture is above Pillow's default safety limit


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", type=Path, required=True, help="the zip from LILA, or the folder that contains minimaps/")
    args = parser.parse_args()
    cfg = load_config()
    out_dir = REPO_DIR / "public" / "maps"
    out_dir.mkdir(parents=True, exist_ok=True)

    archive = zipfile.ZipFile(args.source) if args.source.is_file() else None
    for m in cfg.maps.values():
        if archive:
            member = next(n for n in archive.namelist() if n.endswith(f"minimaps/{m.source_image}"))
            image = Image.open(io.BytesIO(archive.read(member)))
        else:
            image = Image.open(next(args.source.rglob(m.source_image)))
        original = image.size
        image = image.convert("RGBA").resize((cfg.image_size, cfg.image_size), Image.LANCZOS)
        target = out_dir / Path(m.image).name
        image.save(target, "WEBP", quality=82, method=6)
        print(f"{m.id}: {original[0]} x {original[1]} px -> {cfg.image_size} px, {target.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
