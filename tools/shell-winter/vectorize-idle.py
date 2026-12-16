"""Turn the aligned winter (2) reference into a Frieren shell SVG."""

import argparse
from pathlib import Path
import sys

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "frieren-svg"))
import pix


def warm_skin(rgb):
    red, green, blue = np.moveaxis(rgb, 2, 0)
    return (red > 145) & (green > 95) & (red - green > 20) & (red - blue > 13)


def align_open_eyes(winter, regular):
    """Match the regular eye openings while keeping the winter highlights."""
    target = winter[:, :, :3].astype(np.int16)
    donor = regular[:, :, :3].astype(np.int16)
    red, green, blue = np.moveaxis(target, 2, 0)
    scarf = (blue > red + 19) & (blue > green + 9)
    donor_skin = warm_skin(donor)
    safe = (winter[:, :, 3] == 255) & (regular[:, :, 3] == 255)
    safe &= ~scarf & ~(donor_skin & warm_skin(target))

    eyes = (
        (slice(88, 99), slice(91, 98), slice(90, 92), (-3, -11, 7)),
        (slice(112, 122), slice(115, 120), slice(119, 121), (0, -6, 9)),
    )
    for opening, lower_edge, highlight, skin_offset in eyes:
        take = np.zeros(safe.shape, dtype=bool)
        take[88:96, opening] = True
        take[96:99, lower_edge] = True
        take[91:93, highlight] = False
        take &= safe
        pixels = donor[take]
        pixels[donor_skin[take]] += skin_offset
        winter[take, :3] = np.clip(pixels, 0, 255)


def lower_scarf_rim(winter, regular):
    # Column spans along the face. Each includes the dark edge and its first
    # solid blue row, so the original rim keeps its shading when moved.
    spans = (
        (slice(89, 91), 99, 101),
        (slice(91, 92), 99, 102),
        (slice(92, 96), 101, 103),
        (slice(96, 100), 102, 104),
        (slice(100, 101), 102, 106),
        (slice(101, 102), 105, 106),
        (slice(102, 109), 105, 107),
        (slice(109, 110), 105, 106),
        (slice(110, 111), 102, 105),
        (slice(111, 118), 102, 104),
        (slice(118, 119), 101, 103),
        (slice(119, 120), 100, 102),
        (slice(120, 121), 99, 101),
    )
    for columns, top, bottom in spans:
        winter[top + 1:bottom + 1, columns] = winter[top:bottom, columns].copy()
        winter[top, columns] = regular[top, columns]


def main(lower_scarf=False):
    source = HERE / "reference" / "winter-2-grid.png"
    with Image.open(source) as image:
        frame = np.array(image.convert("RGBA"))

    if frame.shape != (pix.H, pix.W, 4):
        raise ValueError("The winter reference must be aligned to the 208×328 shell grid.")
    if not set(np.unique(frame[:, :, 3])) <= {0, 255}:
        raise ValueError("The aligned winter reference must have binary alpha.")

    # Keep a palette from the winter reference itself. Its blues and creams
    # differ from the regular shell's master palette.
    opaque = frame[:, :, 3] == 255
    pixels = Image.fromarray(frame[opaque, :3][None, :, :])
    quantized = pixels.quantize(colors=256, kmeans=2, dither=Image.Dither.NONE).convert("RGB")
    frame[opaque, :3] = np.asarray(quantized)[0]
    frame[~opaque, :3] = 0

    # Background removal also took the pale highlights inside the left
    # ponytail. Restore just those transparent cells from the regular SVG.
    ponytail = np.s_[32:65, 65:84]
    regular_idle = pix.svg_to_rgba(Path(pix.SHELL) / "idle" / "frieren-idle-00.svg")
    winter_hair = frame[ponytail]
    regular_hair = regular_idle[ponytail]
    missing = (winter_hair[:, :, 3] == 0) & (regular_hair[:, :, 3] == 255)
    winter_hair[missing] = regular_hair[missing]
    align_open_eyes(frame, regular_idle)

    output = HERE / "idle-00-redraw.svg"
    title = "Frieren winter idle-00 from reference (2)"
    if lower_scarf:
        lower_scarf_rim(frame, regular_idle)
        output = HERE / "out" / "idle-00-scarf-lowered.svg"
        output.parent.mkdir(exist_ok=True)
        title = "Frieren winter idle-00 with the scarf rim lowered one pixel"
    svg = pix.rgba_to_svg(frame, title)
    output.write_text(svg, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lower-scarf", action="store_true", help="Export the lower scarf comparison.")
    main(parser.parse_args().lower_scarf)
