"""Graft the original shell's eyelid motion onto the winter reference SVG."""

import argparse
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "frieren-svg"))
import pix


# Eye windows in 208×328 shell coordinates. The colour offsets match the
# neighbouring skin in the winter reference and keep its blush through a blink.
EYE_ROWS = slice(84, 99)
LASH_ROWS = slice(91 - EYE_ROWS.start, 96 - EYE_ROWS.start)
EYES = (
    (slice(82, 101), (-3, -11, 7)),
    (slice(109, 129), (0, -6, 9)),
)


def graft_blink(winter, original_open, original_blink):
    frame = winter.copy()
    for cols, skin_offset in EYES:
        target = frame[EYE_ROWS, cols]
        before = original_open[EYE_ROWS, cols]
        after = original_blink[EYE_ROWS, cols]
        colors = after[:, :, :3].astype(np.int16)
        red, green, blue = np.moveaxis(colors, 2, 0)

        take = np.any(after != before, axis=2)
        # An unchanged dark lash can still belong to the closed line. Include
        # it so that a differently placed iris does not leave a hole in that line.
        take[LASH_ROWS] |= np.max(colors[LASH_ROWS], axis=2) < 115
        take &= (after[:, :, 3] == 255) & (target[:, :, 3] == 255)

        skin = (red > 145) & (green > 95) & (red - green > 20) & (red - blue > 13)
        colors[skin] += skin_offset
        target[take, :3] = np.clip(colors[take], 0, 255)
    # Match the surrounding skin where a grey donor pixel sits above the right lid.
    frame[90, 120, :3] = frame[90, 121, :3]
    return frame


def main(lower_scarf=False):
    original_idle = Path(pix.SHELL) / "idle"
    source = HERE / "idle-00-redraw.svg"
    output = HERE / "idle-blink.svg"
    if lower_scarf:
        source = HERE / "out" / "idle-00-scarf-lowered.svg"
        output = HERE / "out" / "idle-blink-scarf-lowered.svg"
    winter = pix.svg_to_rgba(source)
    original_open = pix.svg_to_rgba(original_idle / "frieren-idle-00.svg")
    original_blink = pix.svg_to_rgba(original_idle / "frieren-idle-02.svg")
    frame = graft_blink(winter, original_open, original_blink)
    svg = pix.rgba_to_svg(frame, "Frieren winter idle blink")
    output.write_text(svg, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lower-scarf", action="store_true", help="Blink using the lower scarf comparison.")
    main(parser.parse_args().lower_scarf)
