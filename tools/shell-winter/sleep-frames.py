"""Winter sleeping frames from the Gemini breathing video.

Measures four breathing heights (inhale peak -> exhale trough, -1..+2 cells)
from the picked video frames in sleep-video-4/. The picture itself is always
idle-blink.svg (idle-00 with the eyes of reference/eyes-closed.png): only the
upper body is raised or lowered by those heights, so the coat stays the same
drawing as idle-00 and waking does not jump. Hands, book, chest and legs stay.

Outputs: sleep/winter-sleep-01.svg .. winter-sleep-04.svg,
out/sleep-frames.png and out/sleep.gif.

Usage (repo root): python tools/shell-winter/sleep-frames.py
"""

from importlib import import_module
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
book = import_module("book-frames")
pix, dilate, BOX3, H, W = book.pix, book.dilate, book.BOX3, book.H, book.W

SLEEP_DIR = HERE / "sleep-video-4"
SLEEP_PICKS = [60, 69, 79, 86]  # inhale peak (-1) -> neutral (0) -> mid (+1) -> exhale trough (+2)
# Symmetric deep breath cycle (~4.4 s, matching regular shell's gentle cadence): (frame_1based, ms)
SLEEP_PLAY = [(1, 1600), (2, 350), (3, 350), (4, 1400), (3, 350), (2, 350)]

# Fit of the 720x1280 sleep video's settled frames (60..86) to the 208x328 shell grid,
# measured on the unmoving lower body / chest (y >= 210) against idle-00-redraw.svg.
SLEEP_SCALE = (0.2905753968253968, 0.2885973763874874)
SLEEP_OFFSET = (-0.7837301587301546, -0.32290615539858436)
# Plain coat rows that absorb the breath: the flattest full-width cloth rows,
# clear of the sleeve folds (157) and the outline step (148). WAKE_LIFT in
# head-frames.py uses the same first row, so waking does not jump.
BREATH_ROWS = (150, 147)


def sample_sleep_video(paths):
    cols = (np.arange(W) + 0.5 - SLEEP_OFFSET[0]) / SLEEP_SCALE[0]
    rows = (np.arange(H) + 0.5 - SLEEP_OFFSET[1]) / SLEEP_SCALE[1]
    out = []
    for path in paths:
        pixels = np.array(Image.open(path).convert("RGB")).astype(float)
        out.append(book.sample(ndimage.uniform_filter(pixels, (3, 3, 0)), cols, rows))
    return out


def best_face_dy(cur, idle_bg):
    """Best whole-cell vertical offset of the face/forehead relative to idle."""
    best_e, best_d = 1e18, 0
    sub = cur[68:84, 80:130]
    for dy in range(-2, 4):
        e = np.abs(sub - idle_bg[68 - dy:84 - dy, 80:130]).mean()
        if e < best_e:
            best_e, best_d = e, dy
    return best_d


def shift_upper(picture, dy):
    """Move everything above the hands by dy cells; hands, book, chest and legs stay.

    Rows are taken out of (or doubled in) plain coat cloth between the buttons
    and fold lines, as head-frames.py does, so the coat keeps idle-00's drawing.
    """
    rows = BREATH_ROWS[:abs(dy)]
    if dy > 0:
        kept = np.delete(picture, rows, axis=0)
        return np.concatenate([np.zeros_like(picture[:dy]), kept])
    if dy < 0:
        doubled = np.insert(picture, rows, picture[list(rows)], axis=0)
        return doubled[-dy:]
    return picture.copy()


def build_sleep(idle, closed):
    """Closed-eye idle, raised and lowered by the breathing heights of the video."""
    paths = [SLEEP_DIR / ("frame_%04d.png" % n) for n in SLEEP_PICKS]
    solid = idle[:, :, 3] == 255
    idle_bg = np.full((H, W, 3), 253.0)
    idle_bg[solid] = idle[solid, :3]
    frames = []
    for cells in sample_sleep_video(paths):
        dy = best_face_dy(cells, idle_bg)
        frame = shift_upper(closed, dy)
        frame[~book.largest(frame[:, :, 3] > 0)] = 0
        frames.append(frame)
    print("breathing heights", [best_face_dy(c, idle_bg) for c in sample_sleep_video(paths)])
    return frames


def shot(frame):
    page = Image.new("RGBA", (W, H), (150, 175, 150, 255))
    page.alpha_composite(Image.fromarray(frame))
    return page.convert("RGB")


def main():
    (HERE / "sleep").mkdir(exist_ok=True)
    (HERE / "out").mkdir(exist_ok=True)
    idle = pix.svg_to_rgba(HERE / "idle-00-redraw.svg")
    closed = pix.svg_to_rgba(HERE / "idle-blink.svg")

    frames = build_sleep(idle, closed)
    for number, frame in enumerate(frames, 1):
        title = "winter-sleep-%02d" % number
        (HERE / "sleep" / (title + ".svg")).write_text(
            pix.rgba_to_svg(frame, "Frieren " + title.replace("-", " ")),
            encoding="utf-8",
            newline="\n",
        )

    shots = [shot(f) for f in frames]
    sheet = Image.new("RGB", (W * len(shots), H), (150, 175, 150))
    for k, s in enumerate(shots):
        sheet.paste(s, (k * W, 0))
    sheet.save(HERE / "out" / "sleep-frames.png")

    big = [shots[n - 1].resize((W * 2, H * 2), Image.NEAREST) for n, _ in SLEEP_PLAY]
    big[0].save(
        HERE / "out" / "sleep.gif",
        save_all=True,
        append_images=big[1:],
        duration=[ms for _, ms in SLEEP_PLAY],
        loop=0,
    )
    print(f"Wrote {len(frames)} sleep SVGs and out/sleep.gif")


if __name__ == "__main__":
    main()
