"""Warm the winter face and ear skin toward the regular Frieren palette.

The winter frames paint the face with two pinkish tones, (253,186,169) and
(254,191,175), while the regular shell uses a single (253,193,167), and the
winter ears sit about 6 degrees of hue pinker than the regular ones.

Face: the largest patch of the two main tones above the coat (the hands use
them too), with the smaller patches that start within its height, is grown by a few pixels to take in its shading. Ears: the skin
patches beside the face, level with it. Inside those areas the two main tones
become the regular one and the other skin shades turn a little toward orange.
Hands, eyes, earrings and the scarf stay as they are.
"""

import colorsys

import numpy as np
from scipy import ndimage

WINTER_FACE = ((253, 186, 169), (254, 191, 175))
REGULAR_FACE = (253, 193, 167)
FACE_BOTTOM = 150  # rows below this belong to the coat and hands
FACE_MARGIN = 8     # columns beyond the face where a cut-off face patch may centre
GROW = 3           # pixels of shading taken in around the main tones
HUE_SHIFT = 6      # degrees toward orange for the face shading
HUE_LIMIT = 18     # regular face hue, never pushed past it
EAR_MIN = 20       # smallest skin patch beside the face counted as an ear


def face_area(im):
    rgb = im[:, :, :3].astype(np.int16)
    main = np.zeros(im.shape[:2], dtype=bool)
    for color in WINTER_FACE:
        main |= np.all(rgb == color, axis=2)
    main[FACE_BOTTOM:] = False
    labels, count = ndimage.label(main)
    if not count:
        return main
    sizes = ndimage.sum(main, labels, range(1, count + 1))
    largest = labels == 1 + int(np.argmax(sizes))
    rows, cols = np.nonzero(largest)
    # Patches the eyes cut off from the face (under them, by the nose) count
    # too: they start within the face's height and centre within its width
    # (the ears, which use the same tones, centre far outside it).
    face = largest.copy()
    for index in range(1, count + 1):
        patch_rows, patch_cols = np.nonzero(labels == index)
        if (rows.min() <= patch_rows.min() <= rows.max()
                and cols.min() - FACE_MARGIN <= patch_cols.mean() <= cols.max() + FACE_MARGIN):
            face |= labels == index
    return ndimage.binary_fill_holes(ndimage.binary_dilation(face, iterations=GROW))


def is_skin(red, green, blue):
    return warm_shade(red, green, blue) is not None


def ear_area(im, face):
    """Skin patches left and right of the face whose centre is level with it."""
    skin = np.zeros(im.shape[:2], dtype=bool)
    for y, x in zip(*np.nonzero(im[:FACE_BOTTOM, :, 3] == 255)):
        skin[y, x] = is_skin(*(int(v) for v in im[y, x, :3]))
    skin &= ~face
    face_rows, face_cols = np.nonzero(face)
    if not face_rows.size:
        return skin & False
    labels, count = ndimage.label(skin)
    ears = np.zeros_like(skin)
    for index in range(1, count + 1):
        patch = labels == index
        rows, cols = np.nonzero(patch)
        beside = cols.max() < face_cols.min() or cols.min() > face_cols.max()
        level = face_rows.min() <= rows.mean() <= face_rows.max()
        if rows.size >= EAR_MIN and beside and level:
            ears |= patch
    return ears


def warm_shade(red, green, blue):
    hue, sat, val = colorsys.rgb_to_hsv(red / 255, green / 255, blue / 255)
    degrees = hue * 360
    if degrees >= 180:
        degrees -= 360
    skin = red > 140 and red - green > 20 and red - blue > 10 and 0.08 < sat < 0.6
    if not skin or not -10 <= degrees <= 17:
        return None
    degrees = min(degrees + HUE_SHIFT, HUE_LIMIT)
    return tuple(round(c * 255) for c in colorsys.hsv_to_rgb((degrees % 360) / 360, sat, val))


def warm_face(im):
    out = im.copy()
    face = face_area(im)
    area = (face | ear_area(im, face)) & (im[:, :, 3] == 255)
    for y, x in zip(*np.nonzero(area)):
        color = tuple(int(v) for v in im[y, x, :3])
        if color in WINTER_FACE:
            out[y, x, :3] = REGULAR_FACE
            continue
        shade = warm_shade(*color)
        if shade is not None:
            out[y, x, :3] = shade
    return out
