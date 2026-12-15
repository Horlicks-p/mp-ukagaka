"""Winter frames in which only the head moves: reading, sleeping, waking.

Reading: the picked video frames in read-book-8/ tilt the head over
an unmoving body. Only the head is taken from them; the body stays idle-00.

Sleeping: the head (hair, ears, face, scarf) is cut out of the idle picture as
its own layer, along the outline of reference/winter-2-head.png, and moved down by whole cells, so every pixel keeps its shape;
the coat above the hands is squeezed a little at the same time.
The closed eyes come from idle-blink.svg.

Outputs: read/winter-read-NN.svg, sleep/winter-sleep-NN.svg, wake/winter-wake-01.svg,
head-layer.svg and previews in out/. Run book-frames.py first.

Usage (repo root): python tools/shell-winter/head-frames.py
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

READ_DIR = HERE / "read-book-8"
# 0162-0168 and 0183-0189 are blinks; 0240 is the open-eyed pose between 0160 and 0169.
READ_PICKS = [155, 158, 160, 240, 169, 197, 200]
# (frame, ms); frame 0 is idle-00. Tilt, hold, come back, small counter-tilt.
READ_PLAY = [(0, 2400), (1, 150), (2, 150), (3, 150), (4, 150), (5, 2400), (4, 150), (3, 150),
             (2, 150), (1, 150), (0, 300), (6, 150), (7, 2400), (6, 150)]
# Head drop in cells per sleep frame, then (frame, ms): the regular shell's
# ten-step sleep sequence played with its three distinct heights, but with a
# longer breath (5 s instead of 3.6 s).
SLEEP_DROP = [3, 4, 5]
# The upper body sinks with it, as measured on the regular shell (1, 2, 2
# cells) while hands and book stay. These coat rows are taken out: they lie in
# plain cloth between the buttons and fold lines, so no detail is cut.
SLEEP_SQUEEZE = [(157,), (148, 157), (148, 157)]
# Waking, also measured on the regular shell: the head rises 5, 3, 1 cells with
# closed eyes, then idle-half, then idle-00, 80 ms each. Only the third pose is
# a new drawing; the first two are sleep-03 and sleep-01.
WAKE_LIFT = (1, (157,))
WAKE_MS = 80
SLEEP_PLAY = [(3, 600), (2, 450), (1, 2600), (2, 750), (3, 600)]


def squeeze(picture, rows):
    """Take rows out; everything above them moves down to close the gap."""
    kept = np.delete(picture, rows, axis=0)
    return np.concatenate([np.zeros_like(picture[:len(rows)]), kept])


def drop_head(idle, closed, head, cells):
    """Move the head layer down, healing whatever it uncovers."""
    body = idle.copy()
    body[head] = 0
    moved = np.zeros_like(head)
    moved[cells:] = head[:H - cells]
    bare = head & ~moved
    # Uncovered cells between body pixels belong to the coat; the rest is page.
    coat = (body[:, :, 3] > 0)
    shut = ndimage.binary_fill_holes(coat | moved) & bare
    _, (iy, ix) = ndimage.distance_transform_edt(~coat, return_indices=True)
    body[shut] = body[iy[shut], ix[shut]]
    out = body
    out[moved] = np.roll(closed, cells, 0)[moved]
    labels, count = ndimage.label(out[:, :, 3] > 0, BOX3)
    if count > 1:
        out[~book.largest(out[:, :, 3] > 0)] = 0
    return out


def build_read(idle, head):
    paths = [READ_DIR / ("frame_%04d.png" % n) for n in READ_PICKS]
    rest, *video = book.load_video([READ_DIR / "frame_0150.png"] + paths)
    solid = idle[:, :, 3] == 255
    match = book.matcher(idle, rest)
    deep = ndimage.binary_erosion(solid, BOX3, iterations=3)
    deep[125:] = False
    # The tilt stays within a few cells of the resting head.
    zone = dilate(head, BOX3, iterations=5)
    frames = []
    for cells in video:
        mask = book.moved(cells, rest, limit=26) & zone
        page = np.abs(cells - cells[2, 2]).sum(-1)
        clear = book.background(cells, cells[2, 2], 24)
        clear = dilate(clear, book.CROSS, iterations=2, mask=clear | (page < 60)) & ~deep
        clear &= ~book.ponytail(clear)
        frame = idle.copy()
        frame[mask, :3] = match(cells[mask])
        frame[mask, 3] = np.where(clear[mask], 0, 255)
        frame[frame[:, :, 3] == 0] = 0
        frame = book.clean_edge(frame)
        solid_now = frame[:, :, 3] > 0
        spur = solid_now & ~ndimage.binary_opening(solid_now, np.ones((2, 2)))
        spur[110:] = False
        frame[spur] = 0
        frames.append(frame)
    return frames


def shot(frame):
    page = Image.new("RGBA", (W, H), (150, 175, 150, 255))
    page.alpha_composite(Image.fromarray(frame))
    return page.convert("RGB")


def write(folder, name, frames):
    (HERE / folder).mkdir(exist_ok=True)
    for number, frame in enumerate(frames, 1):
        title = "%s-%02d" % (name, number)
        (HERE / folder / (title + ".svg")).write_text(
            pix.rgba_to_svg(frame, "Frieren " + title.replace("-", " ")), encoding="utf-8", newline="\n")


def animate(name, frames, times):
    big = [shot(f).resize((W * 2, H * 2), Image.NEAREST) for f in frames]
    big[0].save(HERE / "out" / name, save_all=True, append_images=big[1:], duration=times, loop=0)


def main():
    (HERE / "out").mkdir(exist_ok=True)
    idle = pix.svg_to_rgba(HERE / "idle-00-redraw.svg")
    closed = pix.svg_to_rgba(HERE / "idle-blink.svg")
    head = book.head_shape() & (idle[:, :, 3] > 0)
    layer = idle.copy()
    layer[~head] = 0
    (HERE / "head-layer.svg").write_text(
        pix.rgba_to_svg(layer, "Frieren winter head layer"), encoding="utf-8", newline="\n")

    read = build_read(idle, head)
    write("read", "winter-read", read)
    animate("read.gif", [([idle] + read)[n] for n, _ in READ_PLAY], [ms for _, ms in READ_PLAY])

    sleep_mod = import_module("sleep-frames")
    if (HERE / "sleep-video-4").exists():
        sleep = sleep_mod.build_sleep(idle, closed)
        write("sleep", "winter-sleep", sleep)
        animate("sleep.gif", [sleep[n - 1] for n, _ in sleep_mod.SLEEP_PLAY], [ms for _, ms in sleep_mod.SLEEP_PLAY])
    else:
        sleep = [drop_head(squeeze(idle, rows), squeeze(closed, rows), squeeze(head, rows), cells - len(rows))
                 for cells, rows in zip(SLEEP_DROP, SLEEP_SQUEEZE)]
        write("sleep", "winter-sleep", sleep)
        animate("sleep.gif", [sleep[n - 1] for n, _ in SLEEP_PLAY], [ms for _, ms in SLEEP_PLAY])

    cells, rows = WAKE_LIFT
    lift = drop_head(squeeze(idle, rows), squeeze(closed, rows), squeeze(head, rows), cells - len(rows))
    write("wake", "winter-wake", [lift])
    half = pix.svg_to_rgba(HERE / "idle-half.svg")
    animate("wake.gif", [sleep[-1], sleep[-2], lift, half, idle], [900, WAKE_MS, WAKE_MS, WAKE_MS, 1500])

    row = [layer, *read, sleep[0], sleep[-1]]
    sheet = Image.new("RGB", (W * 5, H * 2), (150, 175, 150))
    for k, frame in enumerate(row):
        sheet.paste(shot(frame), (k % 5 * W, k // 5 * H))
    sheet.save(HERE / "out" / "head-frames.png")


if __name__ == "__main__":
    main()
