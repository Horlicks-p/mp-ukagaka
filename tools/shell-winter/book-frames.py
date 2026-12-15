"""Turn the picked flip-book video frames into winter book SVGs.

The shell grid is sampled from the baseline picture (BASELINE). Each video
frame in flip-book-13/ is mapped onto the same grid; cells that do not move
keep the baseline's pixels, so legs, chest and coat stay still. The video drew
the turning arm (frames 04-10) with the regular shell's tan cuff: cuff_to_coat()
redraws it as the winter coat's sleeve, on two-cell blocks.

The head always comes from these pictures; nothing is taken from the regular
shell. The blink takes its eyes from reference/eyes-closed.png.

Outputs: idle-00-redraw.svg, idle-blink.svg, idle-half.svg, book/winter-book-NN.svg and, for comparing,
out/book-frames.png and out/book-frames.gif.

Usage (repo root): python tools/shell-winter/book-frames.py
Needs Pillow, NumPy, SciPy.
"""

from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "frieren-svg"))
import pix

BASELINE = HERE / "reference" / "winter-2-new.png"
FRAMES = HERE / "flip-book-13"
HEAD_CUT = HERE / "reference" / "winter-2-head.png"  # pixel-exact piece of BASELINE
HEAD_CUT_AT = (412, 226)
EYES_CLOSED = HERE / "reference" / "eyes-closed.png"  # same framing as the video
PAGE = (253, 245, 243)  # BASELINE's background; edge cells blended with it get cleaned
H, W = pix.H, pix.W

# Same placement as sample-reference.js: baseline pixels -> shell cells.
REF_BOX = (234, 226, 1361, 2463)
SHELL_BOX = (31, 30, 177, 319)
COLS = REF_BOX[0] + (np.arange(W) + 0.5 - SHELL_BOX[0]) * (REF_BOX[2] - REF_BOX[0]) / (SHELL_BOX[2] - SHELL_BOX[0])
ROWS = REF_BOX[1] + (np.arange(H) + 0.5 - SHELL_BOX[1]) * (REF_BOX[3] - REF_BOX[1]) / (SHELL_BOX[3] - SHELL_BOX[1])
# Measured fit of the 720x1280 video against the 1600x2524 baseline.
VIDEO_SCALE, VIDEO_OFFSET = (1.97277, 1.97192), (89.11, 0.2956)

# Head pose per book frame: (tilt in degrees, whole cells sideways). The video
# tilts the head 1.3 degrees, then slides it left by half a cell - too little
# for this grid, where only some edges would move. The slide is drawn as two
# cells (the regular shell uses four), so hair, face and scarf move together.
HEAD_POSE = {3: (-1.3, 0), 4: (-1.3, 0), 5: (-0.6, -1), 6: (0, -2), 7: (0, -2), 8: (0, -2),
             9: (0, -2), 10: (0, -2), 11: (0, -2), 12: (0, -1)}
NECK = (787.5, 927.0)  # pivot of the tilt, in baseline pixels
TAN_FRAMES = range(4, 11)
# With the arm raised, a narrow strip of page shows between sleeve and chest.
GAP_FRAMES, GAP = range(6, 9), np.s_[159:172, 152:156]
LUM = np.array([0.3, 0.6, 0.1])
BOX3 = np.ones((3, 3))
CROSS = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]])
DARK = (62, 32, 36)
# The resting sleeve's own folds (shell cells) give the redrawn cuff its line colours.
LINE_CELLS, FOLD_CELLS = np.s_[160:163, 61:75], np.s_[166:169, 64:75]
TONES = np.array([(250, 243, 237), (238, 227, 219), (216, 194, 187)], float)
dilate = ndimage.binary_dilation


def sample(pixels, cols, rows):
    cols, rows = np.floor(cols + 0.5).astype(int), np.floor(rows + 0.5).astype(int)
    inside = ((rows >= 0) & (rows < pixels.shape[0]))[:, None] & ((cols >= 0) & (cols < pixels.shape[1]))
    out = pixels[np.clip(rows, 0, pixels.shape[0] - 1)[:, None], np.clip(cols, 0, pixels.shape[1] - 1)].astype(float)
    out[~inside] = pixels[5, 5]
    return out


def background(cells, page, limit):
    """Page-coloured cells connected to the border."""
    near = np.abs(cells - page).sum(-1) <= limit
    labels, _ = ndimage.label(near)
    edge = np.unique(np.r_[labels[0], labels[-1], labels[:, 0], labels[:, -1]])
    return np.isin(labels, edge[edge > 0])


def largest(mask):
    labels, count = ndimage.label(mask, BOX3)
    return labels == 1 + int(np.argmax(ndimage.sum(mask, labels, range(1, count + 1))))


def find_cuff_and_hand(a):
    r, g, b = np.moveaxis(a, 2, 0)
    core = (r - b > 62) & (g - b > 0.62 * (r - g)) & (r > 110) & (r - g > 8)
    core[:150] = core[188:] = False
    core[:, :105] = core[:, 160:] = False  # the chest starts at x=160
    core = largest(core)
    near = dilate(core, BOX3, iterations=5)
    near[:, 161:] = False
    brown = near & (r - b > 26) & (g - b > 0.36 * (r - g)) & (r - g > 3) & (a @ LUM < 232)
    labels, _ = ndimage.label(brown | core, BOX3)
    cuff = labels == labels[tuple(np.argwhere(core)[0])]

    hand = (r - g > 45) & (g - b < 0.45 * (r - g)) & (r > 140)
    hand[:140] = hand[192:] = False
    hand[:, :95] = hand[:, 158:] = False
    hand = ndimage.binary_opening(hand, np.ones((2, 2))) & ~ndimage.binary_erosion(cuff, BOX3)
    labels, count = ndimage.label(hand)
    touch = [(dilate(labels == k, BOX3, iterations=5) & cuff).sum() * ((labels == k).sum() > 60) for k in range(1, count + 1)]
    hand = labels == 1 + int(np.argmax(touch))

    cuff = ndimage.binary_fill_holes(ndimage.binary_closing(cuff, BOX3, iterations=2)) & ~hand
    return largest(ndimage.binary_opening(cuff, np.ones((4, 4)))), hand


def blocks(a):
    return a.reshape(H // 2, 2, W // 2, 2).mean((1, 3))


def unblock(a):
    return np.repeat(np.repeat(a, 2, 0), 2, 1)


def cuff_to_coat(a, line, fold_colour):
    cuff, hand = find_cuff_and_hand(a)
    r, g, b = np.moveaxis(a, 2, 0)
    light, spread, out = a @ LUM, a.max(-1) - a.min(-1), a.copy()
    cells = ndimage.binary_opening(blocks(cuff.astype(float)) >= 0.5, np.ones((2, 2)))
    area = unblock(cells) & ~hand
    middle = int(np.argwhere(area)[:, 0].mean())

    # Saw-tooth trim and grey fur left above the cuff: use the nearest coat colour.
    trim = dilate(area, BOX3, iterations=4) & ~area & ~hand & ~dilate(hand, BOX3, iterations=2) & (light < 175)
    trim &= ((spread < 30) & (light > 85)) | ((r - b > 24) & (g - b > 0.3 * (r - g)))
    trim[middle:] = False
    trim[:, 158:] = False
    _, (iy, ix) = ndimage.distance_transform_edt(trim | area | hand, return_indices=True)
    out[trim] = a[iy[trim], ix[trim]]

    # The old cuff's inside around the wrist becomes the coat's shadow.
    inside = dilate(area, BOX3, iterations=9) & ~area & ~trim & ~hand
    inside &= (r - g > 18) & (r - b > 30) & (g - b > 0.3 * (r - g)) & (light < 165) & (light > 30)
    inside[:, 158:] = False
    ramp = zip(DARK, (128, 94, 92), line)
    out[inside] = np.stack([np.interp(light[inside], [45, 90, 150], c) for c in ramp], 1)

    # Black dots the video left along the saw-tooth edge, away from the wrist.
    dots = dilate(area, BOX3, iterations=4) & ~area & ~dilate(hand, BOX3, iterations=5) & (light < 60)
    dots[:, 158:] = False
    _, (iy, ix) = ndimage.distance_transform_edt(dots | area | inside | dilate(dots, BOX3) & (light < 80), return_indices=True)
    out[dots] = a[iy[dots], ix[dots]]

    # Flat tones, one fold running along the cuff, then the outline.
    shade = blocks(ndimage.median_filter(np.where(cuff, light, np.median(light[cuff])), 5))
    paint = TONES[np.where(shade > 178, 0, np.where(shade > 142, 1, 2))]
    wrist = blocks(hand.astype(float)) >= 0.5
    to_hand = ndimage.distance_transform_edt(~wrist)
    to_arm = ndimage.distance_transform_edt(cells | dilate(wrist, BOX3, iterations=2))
    span = to_hand + to_arm
    fold = cells & (np.abs(to_hand - 0.55 * span) <= 0.55) & (ndimage.distance_transform_edt(cells) > 1.5)
    paint[fold] = fold_colour
    rim = cells & ~ndimage.binary_erosion(cells, CROSS)
    paint[rim] = line
    paint[rim & dilate(wrist, BOX3)] = DARK
    out[area] = unblock(paint)[area]
    return out


def moved(a, rest, limit=34, smallest=12):
    mask = np.abs(a - rest).max(-1) > limit
    labels, count = ndimage.label(mask, BOX3)
    sizes = ndimage.sum(mask, labels, range(1, count + 1))
    mask = np.isin(labels, 1 + np.nonzero(sizes >= smallest)[0])
    mask = ndimage.binary_fill_holes(dilate(ndimage.binary_closing(mask, BOX3), BOX3))
    mask[205:] = False  # legs, boots and chest never move
    return mask


def clean_edge(frame):
    """Drop light page remnants that sit on the outline, and stray cells."""
    frame = frame.copy()
    light = frame[:, :, :3] @ LUM
    steps = [(0, 1), (0, -1), (1, 0), (-1, 0)]
    for _ in range(2):
        solid = frame[:, :, 3] > 0
        drop = np.zeros_like(solid)
        for dy, dx in steps:
            outside = ~np.roll(solid, (dy, dx), (0, 1))
            inner = np.roll(light, (-dy, -dx), (0, 1))
            inner_solid = np.roll(solid, (-dy, -dx), (0, 1))
            # White hair and cream cloth are thick; a remnant has dark art behind it.
            drop |= solid & outside & ((inner_solid & (light - inner > 45)) | ~inner_solid) & (light > 170)
        spread = frame[:, :, :3].max(-1).astype(int) - frame[:, :, :3].min(-1)
        drop &= spread < 60
        drop[205:] &= light[205:] > 200
        frame[drop] = 0
    frame[~largest(frame[:, :, 3] > 0)] = 0
    return frame


def defringe(frame, page):
    """Outline cells blended with the page show as a white rim on dark sites.

    Each outline cell is compared with the solid art just inside it: a cell
    that lies between that art and the page colour is a blend. Mostly page ->
    dropped; partly page -> takes the inner colour. Then one-cell spurs are cut
    and one-cell notches filled, so the outline steps cleanly.
    """
    frame = frame.copy()
    page = np.asarray(page, float)
    for _ in range(2):
        solid = frame[:, :, 3] > 0
        rgb = frame[:, :, :3].astype(float)
        rim = solid & ~ndimage.binary_erosion(solid, BOX3, border_value=0)
        inner = solid & ~rim
        count = ndimage.uniform_filter(inner.astype(float), 5)
        ref = np.dstack([ndimage.uniform_filter(rgb[:, :, k] * inner, 5) for k in range(3)])
        ref /= np.maximum(count, 1e-6)[..., None]
        towards = page - ref
        t = ((rgb - ref) * towards).sum(-1) / np.maximum((towards ** 2).sum(-1), 1)
        off_line = np.linalg.norm(rgb - ref - t[..., None] * towards, axis=-1)
        blend = rim & (count > 0) & (np.linalg.norm(towards, axis=-1) > 60) & (off_line < 40)
        frame[blend & (t > 0.6)] = 0
        soft = blend & (t > 0.3) & (t <= 0.6)
        palette = np.unique(frame[inner][:, :3], axis=0).astype(float)
        frame[soft, :3] = palette[((ref[soft][:, None] - palette) ** 2).sum(-1).argmin(1)]
    for _ in range(2):
        solid = frame[:, :, 3] > 0
        sides = ndimage.convolve(solid.astype(int), CROSS, mode="constant") - solid
        frame[solid & (sides <= 1)] = 0
        notch = ~solid & (sides >= 3)
        if notch.any():
            _, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
            frame[notch] = frame[iy[notch], ix[notch]]
    frame[~largest(frame[:, :, 3] > 0)] = 0
    return frame


def ponytail(clear):
    """The left ponytail's white highlights merge with the page; keep them."""
    tail = np.zeros_like(clear)
    tail[30:68, 62:82] = True
    return tail & ndimage.binary_closing(~clear, BOX3, iterations=3)


def head_shape():
    """The maintainer's own cut-out of the head, as a shell-grid mask."""
    cut = np.asarray(Image.open(HEAD_CUT))[:, :, 3]
    page = np.zeros(np.asarray(Image.open(BASELINE)).shape[:2], np.uint8)
    x, y = HEAD_CUT_AT
    page[y:y + cut.shape[0], x:x + cut.shape[1]] = cut
    return sample(np.dstack([page] * 3), COLS, ROWS)[:, :, 0] >= 128


def pose_head(idle, tilt, shift):
    """The whole head as one layer, tilted about the neck and moved sideways."""
    if not tilt:
        layer = idle.copy()
        layer[~head_shape()] = 0
    else:
        # Turn the full-size cut, then sample it: edges stay hard.
        cut = np.asarray(Image.open(HEAD_CUT))
        x, y = np.meshgrid(COLS - NECK[0], ROWS - NECK[1])
        turn = np.radians(tilt)
        col = np.floor(x * np.cos(turn) - y * np.sin(turn) + NECK[0] - HEAD_CUT_AT[0] + 0.5).astype(int)
        row = np.floor(y * np.cos(turn) + x * np.sin(turn) + NECK[1] - HEAD_CUT_AT[1] + 0.5).astype(int)
        inside = (row >= 0) & (row < cut.shape[0]) & (col >= 0) & (col < cut.shape[1])
        layer = np.zeros_like(idle)
        layer[inside] = cut[row[inside], col[inside]]
        solid = layer[:, :, 3] >= 128
        layer[~solid] = 0
        palette = np.unique(idle[idle[:, :, 3] > 0][:, :3], axis=0).astype(float)
        layer[solid, :3] = palette[((layer[solid][:, None, :3] - palette) ** 2).sum(-1).argmin(1)]
        layer[solid, 3] = 255
    return np.roll(layer, shift, 1)


def place_head(idle, layer):
    """Swap the idle head for `layer`, healing the coat it uncovers."""
    head = head_shape() & (idle[:, :, 3] > 0)
    out = idle.copy()
    out[head] = 0
    cover = layer[:, :, 3] > 0
    coat = out[:, :, 3] > 0
    shut = ndimage.binary_fill_holes(coat | cover) & head & ~cover
    _, (iy, ix) = ndimage.distance_transform_edt(~coat, return_indices=True)
    out[shut] = out[iy[shut], ix[shut]]
    out[cover] = layer[cover]
    out[~largest(out[:, :, 3] > 0)] = 0
    return out


def drop_stray_hair(frame, layer, front):
    """Clear hair-coloured cells left beside the moved head (blended edges)."""
    cover = layer[:, :, 3] > 0
    r, g, b = np.moveaxis(frame[:, :, :3].astype(int), 2, 0)
    light = frame[:, :, :3] @ LUM
    spread = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    hair = (frame[:, :, 3] > 0) & (spread < 45) & (light > 70) & (((b >= r - 8) & (light < 215)) | (b > r + 2))
    stray = hair & ~cover & ~front & dilate(head_shape() | cover, BOX3, iterations=4)
    stray[:104] = stray[150:] = False
    _, (iy, ix) = ndimage.distance_transform_edt(stray | cover, return_indices=True)
    out = frame.copy()
    out[stray] = frame[iy[stray], ix[stray]]
    return out


def drop_spurs(frame):
    """Remove single cells sticking out of the head's outline."""
    solid = frame[:, :, 3] > 0
    spur = solid & ~ndimage.binary_opening(solid, np.ones((2, 2)))
    spur[110:] = False
    frame[spur] = 0
    return frame


def build_idle():
    picture = np.array(Image.open(BASELINE).convert("RGB"))
    cells = sample(picture, COLS, ROWS)
    clear = background(cells, picture[0, 0].astype(float), 40)
    clear &= ~ponytail(clear)
    idle = np.dstack([cells, np.where(clear, 0, 255)]).astype(np.uint8)
    opaque = ~clear
    strip = Image.fromarray(idle[opaque, :3][None])
    idle[opaque, :3] = np.asarray(strip.quantize(colors=256, kmeans=2, dither=Image.Dither.NONE).convert("RGB"))[0]
    idle[clear] = 0
    idle = clean_edge(idle)
    # Above the shoulders the outline is the maintainer's cut.
    head = head_shape()
    top = np.arange(H)[:, None] < 108
    idle[top & ~head] = 0
    missing = top & head & (idle[:, :, 3] == 0)
    if missing.any():
        colours = np.unique(idle[idle[:, :, 3] > 0][:, :3], axis=0).astype(float)
        idle[missing, :3] = colours[((cells[missing][:, None] - colours) ** 2).sum(-1).argmin(1)]
        idle[missing, 3] = 255
    return defringe(idle, PAGE)


def load_video(paths):
    """Video frames sampled onto the shell grid."""
    cols = (COLS - VIDEO_OFFSET[0]) / VIDEO_SCALE[0]
    rows = (ROWS - VIDEO_OFFSET[1]) / VIDEO_SCALE[1]
    video = []
    for path in paths:
        pixels = np.array(Image.open(path).convert("RGB")).astype(float)
        video.append(sample(ndimage.uniform_filter(pixels, (3, 3, 0)), cols, rows))
    return video


def matcher(idle, rest):
    """Return a function giving video cells the baseline's tint and palette."""
    solid = idle[:, :, 3] == 255
    tint = np.median((idle[:, :, :3].astype(float) - rest)[solid], axis=0)
    palette = np.unique(idle[solid][:, :3], axis=0).astype(float)

    def match(cells):
        wanted = np.clip(cells + tint, 0, 255)
        return palette[((wanted[:, None] - palette) ** 2).sum(-1).argmin(1)]
    return match


def close_eyes(idle):
    """Idle with the closed eyes of EYES_CLOSED; only the eye area changes."""
    rest, cells = load_video([sorted(FRAMES.glob("*.png"))[0], EYES_CLOSED])
    mask = moved(cells, rest, limit=24)
    face = np.zeros_like(mask)
    face[76:100, 80:131] = True
    mask &= face
    frame = idle.copy()
    frame[mask, :3] = matcher(idle, rest)(cells[mask])
    return frame


def half_close_eyes(idle, closed):
    """Half-open eyes after video frame 0163 (its head is tilted): the lid bar
    sits three cells lower, with the closed eye's lid above it and the idle
    eye's iris below. Only existing pixels are used, so nothing is blurred."""
    frame = idle.copy()
    for lid, tip in ((np.s_[87:98], np.s_[84:87]), (np.s_[113:124], np.s_[124:127])):
        frame[76:88, lid] = closed[76:88, lid]
        frame[87:91, lid] = idle[84:88, lid]
        frame[76:88, tip] = closed[76:88, tip]
    return frame


def build_book(idle):
    video = load_video(sorted(FRAMES.glob("*.png")))
    rest, solid = video[0], idle[:, :, 3] == 255
    # The video is slightly tinted; bring it back to the baseline's colours.
    match = matcher(idle, rest)
    deep = ndimage.binary_erosion(solid, BOX3, iterations=3)
    deep[125:] = False
    line, fold = (np.median(rest[c].reshape(-1, 3), axis=0) for c in (LINE_CELLS, FOLD_CELLS))
    print("cuff line", line, "fold", fold)
    frames = [idle.copy()]
    for number, cells in enumerate(video[1:], 2):
        mask = moved(cells, rest)
        page = np.abs(cells - cells[2, 2]).sum(-1)
        clear = background(cells, cells[2, 2], 24)
        clear = dilate(clear, CROSS, iterations=2, mask=clear | (page < 60)) & ~deep
        clear &= ~ponytail(clear)
        if number in TAN_FRAMES:
            fixed = cuff_to_coat(cells, line, fold)
            mask |= np.any(fixed != cells, axis=2)
            cells = fixed
        if number in GAP_FRAMES:
            clear[GAP] |= cells[GAP] @ LUM > 150
            mask[GAP] = True
        # The video's own head is left out: only arm, hand, page and book are
        # taken. Over the hair tips that means everything but hair and coat.
        tilt, shift = HEAD_POSE.get(number, (0, 0))
        layer = pose_head(idle, tilt, shift)
        zone = dilate(head_shape() | (layer[:, :, 3] > 0), BOX3, iterations=2)
        r, g, b = np.moveaxis(cells, 2, 0)
        front = (r - b > 40) | (g - r > 12) | (cells @ LUM < 60)
        front[:122] = False
        mask[:112] = False
        front = ndimage.binary_opening(front & mask, np.ones((2, 2)))
        mask &= ~zone | front
        frame = place_head(idle, layer)
        frame[mask, :3] = match(cells[mask])
        frame[mask, 3] = np.where(clear[mask], 0, 255)
        frame[frame[:, :, 3] == 0] = 0
        if number in HEAD_POSE:
            frame = drop_spurs(clean_edge(drop_stray_hair(frame, layer, front)))
        else:
            frame = clean_edge(frame)
        frames.append(defringe(frame, PAGE))
    return frames


def main():
    idle = build_idle()
    (HERE / "idle-00-redraw.svg").write_text(
        pix.rgba_to_svg(idle, "Frieren winter idle-00"), encoding="utf-8", newline="\n")
    closed = close_eyes(idle)
    for name, frame in (("idle-blink", closed), ("idle-half", half_close_eyes(idle, closed))):
        (HERE / (name + ".svg")).write_text(
            pix.rgba_to_svg(frame, "Frieren winter " + name.replace("-", " ")), encoding="utf-8", newline="\n")
    (HERE / "book").mkdir(exist_ok=True)
    (HERE / "out").mkdir(exist_ok=True)
    frames = build_book(idle)
    shots = []
    for number, frame in enumerate(frames, 1):
        name = "winter-book-%02d" % number
        (HERE / "book" / (name + ".svg")).write_text(
            pix.rgba_to_svg(frame, "Frieren " + name.replace("-", " ")), encoding="utf-8", newline="\n")
        shot = Image.new("RGBA", (W, H), (150, 175, 150, 255))
        shot.alpha_composite(Image.fromarray(frame))
        shots.append(shot.convert("RGB"))
    sheet = Image.new("RGB", (W * 7, H * 2), (150, 175, 150))
    for k, shot in enumerate(shots):
        sheet.paste(shot, (k % 7 * W, k // 7 * H))
    sheet.save(HERE / "out" / "book-frames.png")
    big = [s.resize((W * 2, H * 2), Image.NEAREST) for s in shots + shots[:1]]
    big[0].save(HERE / "out" / "book-frames.gif", save_all=True, append_images=big[1:],
                duration=[150] * len(shots) + [1200], loop=0)


if __name__ == "__main__":
    main()
