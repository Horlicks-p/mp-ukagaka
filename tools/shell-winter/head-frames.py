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
import json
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
# Head pose per read frame (tilt in degrees, whole cells sideways), fitted to
# the picked video frames by comparing the posed head layer with each frame.
# The fit also suggested a one-cell slide; it kinked the hair tips and the
# scarf's end, so the head only tilts.
# Taking the video's own head cells made the hair outline flicker.
READ_POSE = [(0.5, 0), (0.75, 0), (1.0, 0), (1.25, 0), (1.5, 0), (-0.5, 0), (-1.0, 0)]
READ_SEAM = 132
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
WAKE_LIFT = (1, (150,))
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
    """The whole head as one layer, posed per READ_POSE: the outline stays the
    same drawing in every frame instead of being rebuilt from video cells."""
    frames = []
    for tilt, shift in READ_POSE:
        frame = book.place_head(idle, book.pose_head(idle, tilt, shift))
        # Below READ_SEAM the hair tips lie on the coat; turned, they would
        # kink where the head layer ends, so idle-00's tips stay.
        frame[READ_SEAM:] = idle[READ_SEAM:]
        # Just above the seam, a turned strand can lose its dark edge to the
        # light cloth beside it, cutting a corner off the tip: keep idle's edge.
        near = np.zeros(frame.shape[:2], bool)
        near[READ_SEAM - 4:READ_SEAM] = True
        lum, idle_lum = frame[:, :, :3] @ book.LUM, idle[:, :, :3] @ book.LUM
        cut = near & (idle_lum < 140) & (lum > idle_lum + 60) & (idle[:, :, 3] > 0)
        frame[cut] = idle[cut]
        frames.append(keep_outline(tidy_edge(trim_ledges(frame)), idle))
    return frames


def tidy_edge(frame, bottom=READ_SEAM):
    """Cut one-cell spurs and fill one-cell notches on the head's outline."""
    frame = frame.copy()
    for _ in range(4):
        solid = frame[:, :, 3] > 0
        sides = ndimage.convolve(solid.astype(int), book.CROSS, mode="constant") - solid
        spur, notch = solid & (sides <= 1), ~solid & (sides >= 3)
        spur[bottom:] = notch[bottom:] = False
        if not (spur.any() or notch.any()):
            break
        frame[spur] = 0
        if notch.any():
            _, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
            frame[notch] = frame[iy[notch], ix[notch]]
    return frame


def keep_outline(frame, idle, bottom=112, lighter=40):
    """A tilted head can leave light inner hair on its outer edge, which
    flashes as a white strip. Give such edge cells idle-00's outline colour
    for that row and side."""
    frame = frame.copy()
    for side in (1, -1):
        for y in range(bottom):
            got, ref = frame[y, ::side], idle[y, ::side]
            if not (got[:, 3] > 0).any() or not (ref[:, 3] > 0).any():
                continue
            x, rx = int((got[:, 3] > 0).argmax()), int((ref[:, 3] > 0).argmax())
            if got[x, :3] @ book.LUM > ref[rx, :3] @ book.LUM + lighter:
                frame[y, x if side == 1 else W - 1 - x] = ref[rx]
    return frame


def trim_ledges(frame, bottom=112, longest=6):
    """A slight tilt breaks the head's straight sides into steps; a short run
    of rows sticking out one cell from the run above (and not narrower below) reads as a
    loose strip of hair. Trim it back into line."""
    frame = frame.copy()
    for side in (1, -1):
        solid = frame[:bottom, ::side, 3] > 0
        edge = np.where(solid.any(1), solid.argmax(1), -1)
        y = 0
        while y < bottom:
            end = y
            while end + 1 < bottom and edge[end + 1] == edge[y]:
                end += 1
            above, below = edge[y - 1] if y else -1, edge[end + 1] if end + 1 < bottom else -1
            if edge[y] >= 0 and end - y < longest and above == edge[y] + 1 and below > edge[y]:
                col = edge[y] if side == 1 else W - 1 - edge[y]
                frame[y:end + 1, col] = 0
            y = end + 1
    return frame


def shot(frame):
    page = Image.new("RGBA", (W, H), (150, 175, 150, 255))
    page.alpha_composite(Image.fromarray(frame))
    return page.convert("RGB")


# The regular idle/ sequence, frame by frame: open or blinking eyes, head up
# or dipped one cell as if reading closely. The body never moves; only the
# head layer (with the hair tips over the coat) drops. Timing is read from the
# regular shell's assets.json, so the winter idle plays the same way.
IDLE_POSES = ["up", "up", "up-blink", "down", "down", "down-blink",
              "down", "down", "down", "down", "down", "up-blink"]
REGULAR_ASSETS = HERE.parents[1] / "ghost" / "Frieren" / "shell" / "Frieren" / "assets.json"


def dip_head(idle, picture, cells=1):
    """picture's head layer moved down by `cells` over idle's body."""
    layer = picture.copy()
    layer[~(book.head_shape() & (picture[:, :, 3] > 0))] = 0
    frame = book.place_head(idle, np.roll(layer, cells, 0))
    return tidy_edge(trim_ledges(frame), bottom=150)


def build_idle(idle, closed):
    poses = {"up": idle, "up-blink": closed, "down": dip_head(idle, idle), "down-blink": dip_head(idle, closed)}
    return [poses[name] for name in IDLE_POSES]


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

    frames = build_idle(idle, closed)
    (HERE / "idle").mkdir(exist_ok=True)
    for number, frame in enumerate(frames):
        title = "winter-idle-%02d" % number
        (HERE / "idle" / (title + ".svg")).write_text(
            pix.rgba_to_svg(frame, "Frieren " + title.replace("-", " ")), encoding="utf-8", newline="\n")
    timing = json.loads(REGULAR_ASSETS.read_text(encoding="utf-8"))["sequences"]["idle"]["frames"]
    animate("idle.gif", frames, [f["duration_ms"] for f in timing])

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
