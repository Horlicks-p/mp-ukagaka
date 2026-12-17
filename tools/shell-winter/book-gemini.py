"""Pick the winter book turn from the Gemini video and repair its second half.

reference/gemini-book/ holds the 110 frames of a Gemini video that turns one
page and then, from frame 67, starts turning a second page with a longer
scarf. The sequence we keep is 1-67, then 74-110 (the hand keeps moving
right across the cut). Frames 67 and 74-110 are repaired:

- Head, hair and scarf (rows above SEAM) come from a frame of the first
  half. The head turns back over 76-93 in the same way it turned over 40-55,
  so each frame borrows the first-half head with the same turn progress.
- The longer scarf also leaves a shadow on the chest just below SEAM; that
  band comes from the same head frame, shifted to this frame's lean.
- The second page (74-85) and its settling edge (86-92) are covered with the
  coat of frame 66, shifted horizontally to this frame's lean so the buttons
  stay whole, and with the left page of frame 66.
- From frame 93 the left page lies flat, so the frame keeps its own page and
  the left hand relaxes back to rest as in the video.
- The right page next to the hand comes from frame PLATE (flat book).

Outputs: reference/gemini-book-picked/NN_frame-XXXX.png (the PICK frames, at
video size) and, for checking, out/gemini-book-pick.gif at the shell timing.

Usage (repo root): python tools/shell-winter/book-gemini.py
"""

from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
SRC = HERE / "reference" / "gemini-book"
PICKED = HERE / "reference" / "gemini-book-picked"
OUT = HERE / "out"

# Video frames used for the book_flip sequence, in order. The last one is the
# first frame again: it stands in for the winter idle picture, which ends the
# turn in the shell.
PICK = [1, 24, 28, 31, 37, 43, 49, 58, 76, 81, 86, 100, 105, 1]
PICK_NAMES = [f"{n:02d}_frame-{i:04d}.png" for n, i in enumerate(PICK, 1)]
FRAME_MS = 150

SEAM = 800          # rows above: head, hair and scarf
# The borrowed head leans differently. End its mask inside the plain white
# coat, above the first step of the right sleeve, so the arm moves as a unit.
SHOULDER_X = 780
SHADOW = 850        # rows SEAM..SHADOW: scarf shadow on the chest
CHEST = (425, 660)  # columns between the two hair locks
BT = 990            # top of the book
SPINE = 520         # book spine; the left page is left of it
HAND66 = 600        # left edge of the right hand in frame 66
PLATE = 100         # frame with a flat book and the hand at the edge
LEFT_SETTLED = 92   # last frame whose left page still bulges
REPAIRED = [67] + list(range(74, 111))

FACE = (slice(172, 570), slice(150, 930))


def load(i):
    return np.array(Image.open(SRC / f"frame_{i:04d}.png").convert("RGB")).astype(np.int16)


def small(a):
    return a[FACE][::4, ::4].astype(float)


def hand_left(a):
    """Left edge of the right (page-turning) hand."""
    c = a[880:1250, 480:960]
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    s = (r > 200) & (g > 110) & (g < 175) & (b > 90) & (b < 160) & (r - g > 45)
    return int(np.percentile(np.nonzero(s)[1], 3)) + 480


def button_x(a):
    """x of the right button column (upper row), which the second page never covers."""
    c = a[805:840, 570:660]
    m = (c[..., 0] > 80) & (c[..., 0] < 180) & (c[..., 1] < 75) & (c[..., 2] < 75)
    return int(np.nonzero(m)[1].mean()) + 570


def shift_cols(dst, src, x0, x1, dx):
    """dst[:, x0:x1] = src shifted right by dx."""
    dst[:, x0:x1] = src[:, x0 - dx:x1 - dx]


def repair(F):
    h1, h66 = small(F[1]), small(F[66])

    def progress(a):
        d1, d6 = np.abs(a - h1).mean(), np.abs(a - h66).mean()
        return d1 / (d1 + d6)

    first_half = {k: progress(small(F[k])) for k in range(20, 67)}
    out = {}
    for j in REPAIRED:
        pj = progress(small(F[j]))
        k = min(first_half, key=lambda k: abs(first_half[k] - pj))
        im = F[j].copy()
        # Follow the hair tip as the head straightens, staying inside the
        # first brown step of the sleeve on both sides of the cut.
        y, x = (705 if j <= LEFT_SETTLED else 687), SHOULDER_X
        im[:y] = F[k][:y]
        im[y:SEAM, :x] = F[k][y:SEAM, :x]
        shift_cols(im[SEAM:SHADOW], F[k][SEAM:SHADOW], *CHEST, button_x(F[j]) - button_x(F[k]))

        hl = hand_left(F[j]) - 40
        if 74 <= j <= LEFT_SETTLED:
            dx = button_x(F[j]) - button_x(F[66])
            cx = min(hl, HAND66)
            shift_cols(im[SEAM:BT], F[66][SEAM:BT], max(dx, 0), cx, dx)
        if j >= 74:
            im[BT:1260, SPINE:hl] = F[PLATE][BT:1260, SPINE:hl]
            if j <= LEFT_SETTLED:
                im[BT:1260, :SPINE] = F[66][BT:1260, :SPINE]
        out[j] = im
    return out


def main():
    F = {i: load(i) for i in range(1, 111)}
    fixed = repair(F)
    PICKED.mkdir(exist_ok=True)
    # Other references (e.g. 00_winter clothes.png) can live alongside the picks.
    frames = []
    for name, i in zip(PICK_NAMES, PICK):
        im = Image.fromarray(fixed.get(i, F[i]).astype(np.uint8))
        im.save(PICKED / name)
        frames.append(im.crop((82, 172, 992, 1863)).resize((300, 558), Image.LANCZOS))
    OUT.mkdir(exist_ok=True)
    frames[0].save(OUT / "gemini-book-pick.gif", save_all=True, append_images=frames[1:],
                   duration=[FRAME_MS] * (len(frames) - 1) + [1500], loop=0)
    print(f"{len(PICK)} frames -> {PICKED.relative_to(HERE.parents[1])}")


if __name__ == "__main__":
    main()
