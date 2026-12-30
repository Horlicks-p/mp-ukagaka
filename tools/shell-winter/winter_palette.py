"""Bounded CIE76 colour reduction for the shipped winter pixel paths."""

import numpy as np
from scipy.spatial.distance import cdist


MERGE_DE = 6.0
SPECK_DE = 8.0
PUPIL_RGB = (0x34, 0x19, 0x1D)
# Two swatches from the winter review palette (914aa22). The same pale
# originals occur in the coat and pages, so never remap them globally.
HAIR_WHITE = (0xFE, 0xFD, 0xFE)
SCARF_BLUE = (0x77, 0x99, 0xC2)


def lab(rgb):
    """8-bit sRGB triples to CIELAB, D65 white point."""
    srgb = np.asarray(rgb, dtype=float) / 255
    linear = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    xyz = linear @ np.array([
        [0.4124564, 0.3575761, 0.1804375],
        [0.2126729, 0.7151522, 0.0721750],
        [0.0193339, 0.1191920, 0.9503041],
    ]).T
    xyz /= [0.95047, 1.0, 1.08883]
    d = 6 / 29
    x, y, z = np.where(xyz > d**3, np.cbrt(xyz), xyz / (3 * d**2) + 4 / 29).T
    return np.stack((116 * y - 16, 500 * (x - y), 200 * (y - z)), axis=-1)


class WinterPalette:
    def __init__(self, reference):
        # Use the same unmodified resting pose even for --book-only. Prefer
        # common original colours, with exact black as the outline anchor.
        rgb, counts = np.unique(reference[reference[..., 3] == 255, :3],
                                axis=0, return_counts=True)
        values = lab(rgb)
        distances = cdist(values, values)
        keep = [0] if not rgb[0].any() else []
        for i in np.argsort(-counts, kind="stable"):
            if not keep or distances[i, keep].min() > MERGE_DE:
                keep.append(i)
        # Reserve this exact ink for the Chrome pupil backing path. Other
        # colours must not merge into it and change the run geometry.
        self.rgb = rgb[keep]
        self.rgb = self.rgb[~(self.rgb == PUPIL_RGB).all(axis=1)]

    def _propose(self, frame):
        opaque = frame[..., 3] == 255
        colors, inverse = np.unique(frame[opaque, :3], axis=0, return_inverse=True)
        inverse = inverse.reshape(-1)
        values = lab(colors)
        distances = cdist(values, lab(self.rgb))
        nearest = distances.argmin(axis=1)
        # A new pose may have a new ink. Never force it to a distant swatch.
        extra = (distances.min(axis=1) > MERGE_DE) | (colors == PUPIL_RGB).all(axis=1)
        nearest[extra] = len(self.rgb) + np.arange(extra.sum())
        palette = np.vstack((self.rgb, colors[extra]))
        ids = np.full(opaque.shape, -1, dtype=int)
        ids[opaque] = nearest[inverse]

        # One simultaneous pass. A strict majority in the eight neighbours
        # must be the median. Keep edges, connected strokes and high contrast
        # details. Measure the final change against the *original* pixel.
        windows = np.lib.stride_tricks.sliding_window_view(
            np.pad(ids, 1, constant_values=-1), (3, 3))
        neighbours = windows[opaque].reshape(-1, 9)
        center = ids[opaque]
        candidate = np.partition(neighbours, 4, axis=1)[:, 4]
        isolated = ((neighbours == center[:, None]).sum(axis=1) == 1)
        majority = ((neighbours == candidate[:, None]).sum(axis=1) >= 5)
        delta = np.hstack((distances, cdist(values, values[extra])))
        # Never turn a consolidated black outline pixel back into tinted ink.
        replace = (isolated & majority & palette[center].any(axis=1)
                   & (palette[center] != PUPIL_RGB).any(axis=1)
                   & (palette[candidate] != PUPIL_RGB).any(axis=1)
                   & (neighbours.min(axis=1) >= 0)
                   & (delta[inverse, candidate] <= SPECK_DE))
        out = frame.copy()
        out[opaque, :3] = palette[center]
        proposed = out.copy()
        proposed[opaque, :3] = palette[np.where(replace, candidate, center)]

        # Pin both outputs after neighbour voting so the accents cannot
        # change nearby skin or outlines. Rows 81–83 separate the brightest
        # bangs from the eye/ear highlights in all 43 winter poses.
        y, x = np.nonzero(opaque)
        white = np.linalg.norm(values - lab([HAIR_WHITE]), axis=1) <= MERGE_DE
        hair = (y < 82) & white[inverse]
        # Only this mid-blue has a different alias in the review palette.
        # Keep the higher contrast fold shadows from the Lab pass.
        mid_blue = (colors == (0x85, 0xA7, 0xCE)).all(axis=1)
        scarf = (y >= 95) & (y < 132) & mid_blue[inverse]
        for result in (out, proposed):
            result[y[hair], x[hair], :3] = HAIR_WHITE
            result[y[scarf], x[scarf], :3] = SCARF_BLUE
        return out, proposed

    def clean_frames(self, frames):
        """A stationary pixel must never flicker when a neighbour moves."""
        original = np.stack(list(frames.values()))
        merged, proposed = map(np.stack, zip(*(self._propose(f) for f in original)))
        apply_consensus(original, merged, proposed)
        return dict(zip(frames, merged))


def apply_consensus(original, merged, proposed):
    """Update merged only where every occurrence of the source ink agrees."""
    i, y, x = np.nonzero(np.any(merged != proposed, axis=-1))
    same = (original[:, y, x] == original[i, y, x]).all(axis=-1)
    differs = (proposed[:, y, x] != proposed[i, y, x]).any(axis=-1)
    ok = ~(same & differs).any(axis=0)
    merged[i[ok], y[ok], x[ok]] = proposed[i[ok], y[ok], x[ok]]
