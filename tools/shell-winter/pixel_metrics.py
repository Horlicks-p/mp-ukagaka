"""Measure native sprite grids. No interpolation, palette edits or SVG filters."""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

from winter_palette import lab


def distance(a, b):
    return np.linalg.norm(a - b, axis=-1)


def components(ids):
    """Areas of exact-colour, four-connected components. Zero is background."""
    cells = np.arange(ids.size).reshape(ids.shape)
    edges = []
    for c, i in ((cells, ids), (cells.T, ids.T)):
        same = (i[:, :-1] == i[:, 1:]) & (i[:, :-1] != 0)
        edges.append((c[:, :-1][same], c[:, 1:][same]))
    row, col = (np.concatenate(pair) for pair in zip(*edges))
    graph = coo_matrix((np.ones(len(row), dtype=bool), (row, col)), shape=(ids.size, ids.size))
    _, labels = connected_components(graph, directed=False)
    sizes = np.bincount(labels[ids.ravel() != 0])
    return sizes[sizes > 0]


def runs(mask, delta, threshold):
    """Measure spans bounded by two strong colour edges, never crossing alpha."""
    valid = mask[:, :-1] & mask[:, 1:]
    row, x = np.where(valid & (delta >= threshold))
    # Requiring a constant cumulative hole count excludes gaps between limbs.
    holes = np.cumsum(~mask, axis=1)[row, x]
    return np.diff(x)[(np.diff(row) == 0) & (np.diff(holes) == 0)]


def staircase(mask):
    """Flat run lengths of first/last opaque cell profiles in both directions."""
    lengths = []
    for view in (mask, mask[:, ::-1], mask.T, mask.T[:, ::-1]):
        pos = np.where(view.any(axis=1), view.argmax(axis=1), -1)
        cuts = np.r_[0, np.flatnonzero(np.diff(pos)) + 1, len(pos)]
        lengths.extend(np.diff(cuts)[pos[cuts[:-1]] >= 0])
    return np.asarray(lengths)


def transitions(mask, values):
    """Scan a row both ways, then use the same function on columns."""
    valid = mask[:, :-1] & mask[:, 1:]
    delta = distance(values[:, :-1], values[:, 1:])
    changed = delta[valid & (delta > 0)]
    # A possible intermediate shade B in A-B-C. Reject off-axis hues and
    # tiny differences. Intent (anti-alias, shading, texture) is unknown.
    span = distance(values[:, :-2], values[:, 2:])
    left, right = delta[:, :-1], delta[:, 1:]
    strong = valid[:, :-1] & valid[:, 1:] & (span >= 20)
    middle = strong & (np.minimum(left, right) >= 0.15 * span) & (left + right <= 1.15 * span)
    return changed, int(middle.sum()), int(strong.sum()), delta


def edge_darkness(mask, lightness, depth):
    """L* gain from the outermost visible cell to an inward sample."""
    result = []
    for m, lum in ((mask, lightness), (mask.T, lightness.T)):
        for v, l in ((m, lum), (m[:, ::-1], lum[:, ::-1])):
            x = v.argmax(axis=1)
            rows = np.where(v.any(axis=1) & (x + depth < v.shape[1]))[0]
            rows = rows[v[rows[:, None], x[rows, None] + np.arange(depth + 1)].all(axis=1)]
            result.extend(l[rows, x[rows] + depth] - l[rows, x[rows]])
    return np.asarray(result)


def percentage(n, d):
    return round(float(n) * 100 / d, 3) if d else None


def measure(frame):
    mask = frame[..., 3] == 255
    if not mask.any() or np.any((frame[..., 3] != 0) & ~mask):
        raise ValueError("Expected nonempty, binary-alpha pixel art")
    # Index RGB once. Every cell with the same RGB then has identical Lab.
    rgb, inv, counts = np.unique(frame[mask, :3], axis=0, return_inverse=True, return_counts=True)
    ids = np.zeros(mask.shape, dtype=np.int32)
    ids[mask] = inv.reshape(-1) + 1
    values = lab(np.vstack(([0, 0, 0], rgb)))[ids]
    areas = components(ids)
    steps = staircase(mask)
    total = int(mask.sum())
    info = {
        "pixels": total,
        "colors": len(rgb),
        "cover95": int(np.searchsorted(np.cumsum(np.sort(counts)[::-1]), total * .95)) + 1,
        "small": percentage(areas[areas <= 3].sum(), total),
        "single": percentage((areas == 1).sum(), total),
        "step1": percentage((steps == 1).sum(), len(steps)),
        "step3": percentage((steps == 3).sum(), len(steps)),
    }
    for depth in (1, 3):
        gains = edge_darkness(mask, values[..., 0], depth)
        info[f"dark{depth}"] = percentage((gains >= 10).sum(), len(gains))
    rows = transitions(mask, values)
    cols = transitions(mask.T, values.transpose(1, 0, 2))
    d = np.concatenate([rows[0], cols[0]])
    info["near"] = percentage((d <= 6).sum(), len(d))
    info["bridge"] = percentage(rows[1] + cols[1], rows[2] + cols[2])
    for threshold in (15, 20, 25):
        widths = np.concatenate([runs(mask, rows[3], threshold), runs(mask.T, cols[3], threshold)])
        info[f"gap{threshold}"] = [percentage((widths == i).sum(), len(widths)) for i in range(1, 10)]
    return info
