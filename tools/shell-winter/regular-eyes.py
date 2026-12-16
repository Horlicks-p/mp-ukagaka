"""Give the winter frames the regular Frieren eyes.

The winter eyes are about 10 rows tall against the regular 14, and the scarf
sits two rows under them, so they cannot grow downward without moving the
scarf's rim (that attempt left a jagged edge). Instead the regular eyes are
pasted one row higher than in the regular shell: their lower edge stays where
the winter eyes end and the extra height goes into the forehead.

Every frame is first matched against the three winter eye states (open,
closed, half open) at small offsets, because the head dips, tilts and sinks
from frame to frame. The regular eyes of the same state are then pasted at
that offset. Transparent cells and the scarf (in the lowest rows, since a
few winter eye pixels are just as blue) are never overwritten.

The winter closed and half-open eyes came from video and shade the lids a
little beyond the pasted box; around those states every cell that differs
from the winter open eyes goes back to the open picture first, so only the
regular lids remain.

Blinks take the regular blink; while asleep (the sleep frames and the closed
frames of waking up) the closed eyes come from the regular sleep instead,
whose lids are plainer. The regular sleep-02 is its idle head moved down
three whole cells, so its eyes are read three rows lower.
"""

from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SHELL = HERE.parents[1] / "ghost" / "Frieren" / "shell"
REGULAR = SHELL / "Frieren"

# Winter eye picture per state, and the regular frame that has the same state
# with the head in its idle place.
STATES = {
    "open": (HERE / "idle-00-redraw.svg", REGULAR / "idle" / "frieren-idle-00.svg"),
    "closed": (HERE / "idle-blink.svg", REGULAR / "idle" / "frieren-idle-02.svg"),
    "half": (HERE / "idle-half.svg", REGULAR / "wake" / "frieren-wake-04.svg"),
}
SLEEP_EYES = (REGULAR / "sleep" / "frieren-sleep-02.svg", 3)
COLUMNS = (np.s_[87:100], np.s_[108:124])  # left and right eye, lashes included
ROWS = np.s_[83:98]                        # winter rows that receive the eyes
# Winter areas that receive the regular eyes: both eye boxes, plus the two
# columns by the left eye's inner corner, where the winter lid shading runs on
# past the box (stopping above the nose highlight).
PASTE = ((ROWS, COLUMNS[0]), (np.s_[83:95], np.s_[100:102]), (ROWS, COLUMNS[1]))
LIFT = 1                                   # regular rows 84..98 land on 83..97
SCARF_FROM = 95                            # only these lowest rows can hold scarf
MATCH_ROWS = np.s_[84:98]                  # winter eye rows compared when matching
SHIFTS_X = range(-2, 3)
SHIFTS_Y = range(-1, 8)
LID_AREA = np.s_[76:100, 80:131]           # where the winter blink was painted


def scarf(rgb):
    red, green, blue = np.moveaxis(rgb.astype(np.int16), 2, 0)
    return (blue > red + 19) & (blue > green + 9)


def eye_window(im, columns, rows, dx=0, dy=0):
    return im[rows.start + dy:rows.stop + dy, columns.start + dx:columns.stop + dx]


class RegularEyes:
    def __init__(self, load, prepare=lambda frame: frame):
        """`prepare` is applied to the winter open eyes before they are used
        to clear lid shading, so they match the frame being written."""
        self.winter = {state: load(paths[0]) for state, paths in STATES.items()}
        self.regular = {state: load(paths[1]) for state, paths in STATES.items()}
        self.sleep = load(SLEEP_EYES[0])
        self.open = prepare(self.winter["open"])
        self.lids = {}
        for state, picture in self.winter.items():
            lids = np.zeros(picture.shape[:2], dtype=bool)
            lids[LID_AREA] = np.any(picture[LID_AREA] != self.winter["open"][LID_AREA], axis=2)
            self.lids[state] = lids

    def match(self, frame):
        """(state, dx, dy) whose winter eyes look most like this frame's."""
        best = None
        for state, picture in self.winter.items():
            for dx in SHIFTS_X:
                for dy in SHIFTS_Y:
                    cost = 0.0
                    for columns in COLUMNS:
                        want = eye_window(picture, columns, MATCH_ROWS)[:, :, :3].astype(float)
                        have = eye_window(frame, columns, MATCH_ROWS, dx, dy)[:, :, :3].astype(float)
                        cost += np.abs(want - have).sum()
                    if best is None or cost < best[0]:
                        best = (cost, state, dx, dy)
        return best[1:]

    def apply(self, frame, matched_on, asleep=False):
        """Paste the regular eyes into `frame`, placed by matching `matched_on`."""
        state, dx, dy = self.match(matched_on)
        donor, drop = self.regular[state], 0
        if asleep and state == "closed":
            donor, drop = self.sleep, SLEEP_EYES[1]
        out = frame.copy()
        for y, x in zip(*np.nonzero(self.lids[state])):
            if out[y + dy, x + dx, 3] == 255 and self.open[y, x, 3] == 255:
                out[y + dy, x + dx] = self.open[y, x]
        for rows, columns in PASTE:
            target = eye_window(out, columns, rows, dx, dy)
            source = eye_window(donor, columns, rows, 0, LIFT + drop)
            low = (np.arange(rows.start, rows.stop) >= SCARF_FROM)[:, None]
            keep = (target[:, :, 3] != 255) | (source[:, :, 3] != 255) | (low & scarf(target[:, :, :3]))
            target[~keep] = source[~keep]
        return out, (state, dx, dy)
