"""Warm the winter face skin toward the regular Frieren palette.

The winter frames paint the face with two pinkish tones, (253,186,169) and
(254,191,175), while the regular shell uses a single (253,193,167). Only the
face changes: the largest patch of those two tones above the coat (the hands
use them too) is grown by a few pixels to take in its shading, and inside that
area the two main tones become the regular one and the other skin shades turn
a little toward orange. Ears, hands, eyes and the scarf stay as they are.
"""

import colorsys

import numpy as np
from scipy import ndimage

WINTER_FACE = ((253, 186, 169), (254, 191, 175))
REGULAR_FACE = (253, 193, 167)
FACE_BOTTOM = 150  # rows below this belong to the coat and hands
GROW = 3           # pixels of shading taken in around the main tones
HUE_SHIFT = 6      # degrees toward orange for the face shading
HUE_LIMIT = 18     # regular face hue, never pushed past it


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
    face = labels == 1 + int(np.argmax(sizes))
    return ndimage.binary_fill_holes(ndimage.binary_dilation(face, iterations=GROW))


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
    area = face_area(im) & (im[:, :, 3] == 255)
    for y, x in zip(*np.nonzero(area)):
        color = tuple(int(v) for v in im[y, x, :3])
        if color in WINTER_FACE:
            out[y, x, :3] = REGULAR_FACE
            continue
        shade = warm_shade(*color)
        if shade is not None:
            out[y, x, :3] = shade
    return out
