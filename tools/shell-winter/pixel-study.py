"""Compare experimental pixel cleanup against v2.46.5 and the Lab export.

Run from the repository root. Only writes under tools/shell-winter/out/.
"""
from importlib import import_module
import json
from pathlib import Path
import re
import subprocess

import numpy as np

from winter_palette import PUPIL_RGB, apply_consensus, lab

exporter = import_module("export-shell")
pix = exporter.pix
OUT = exporter.HERE / "out" / "pixel-study"
TAG = "v2.46.5"
MAX_DELTA = 11.0


def propose(source, frame):
    """Vote on tiny colour islands and one-cell bumps in internal shading."""
    # A zero ID marks transparency. The centre and all neighbours must be opaque.
    opaque = frame[..., 3] == 255
    colors, inverse = np.unique(frame[opaque, :3], axis=0, return_inverse=True)
    palette = np.vstack((np.zeros((1, 3), dtype=np.uint8), colors))
    ids = np.zeros(opaque.shape, dtype=int)
    ids[opaque] = inverse.reshape(-1) + 1
    window = np.lib.stride_tricks.sliding_window_view(np.pad(ids, 1), (3, 3))
    neighbours = window[opaque].reshape(-1, 9)[:, [0, 1, 2, 5, 8, 7, 6, 3]]
    center = ids[opaque]
    # Five or more votes guarantee a unique majority, regardless of ID ordering.
    target = np.partition(neighbours, 4, axis=1)[:, 4]
    same = neighbours == center[:, None]
    vote = neighbours == target[:, None]
    # Protect thin strokes. A small protrusion must have a single connected
    # base, with three of the four axial neighbours voting to smooth it.
    island = same.sum(axis=1) <= 1
    groups = (same & ~np.roll(same, 1, axis=1)).sum(axis=1)
    bump = (groups == 1) & (same[:, 1::2].sum(axis=1) == 1) & (vote[:, 1::2].sum(axis=1) == 3)
    allowed = (island | bump) & (vote.sum(axis=1) >= 5) & (neighbours.min(axis=1) > 0)

    # Leave the face, the corrected chest corner, deep outlines and the pupil
    # backing untouched. Account for both palette reduction and this pass.
    y, x = np.where(opaque)
    allowed &= ~((y >= 68) & (y <= 112) & (x >= 68) & (x <= 141))
    allowed &= ~((y >= 163) & (y < 180) & (x >= 37) & (x < 49))
    values = lab(palette)
    protected = (values[:, 0] < 20) | (palette == PUPIL_RGB).all(axis=1)
    allowed &= ~(protected[center] | protected[target])
    allowed &= np.linalg.norm(values[center] - values[target], axis=1) <= MAX_DELTA
    allowed &= np.linalg.norm(lab(source[opaque, :3]) - values[target], axis=1) <= MAX_DELTA
    result = frame.copy()
    result[y[allowed], x[allowed], :3] = palette[target[allowed]]
    return result


def experiment(sources, cleaned):
    original = np.stack(list(sources.values()))
    base = np.stack([cleaned[name] for name in sources])
    proposed = np.stack([propose(a, b) for a, b in zip(original, base)])
    apply_consensus(original, base, proposed)
    return dict(zip(sources, base))

def compare():
    import io
    import tarfile

    sources, _ = exporter.prepare()
    cleaned = exporter.PALETTE.clean_frames(sources)
    candidates = experiment(sources, cleaned)
    tree = exporter.WINTER_SHELL.relative_to(exporter.ROOT).as_posix()
    archive = subprocess.check_output(
        ["git", "archive", "--format=tar", f"{TAG}:{tree}"], cwd=exporter.ROOT)
    rows = []
    backing = r'<path fill="#34191d" d="M11[56] (?:89|90)h1v6h-1z"/>'
    with tarfile.open(fileobj=io.BytesIO(archive)) as baseline:
        for name, candidate in candidates.items():
            original = sources[name]
            base = cleaned[name]
            before = OUT / TAG / name
            after = OUT / "candidate" / name
            for folder in (before.parent, after.parent):
                folder.mkdir(parents=True, exist_ok=True)
            source_svg = baseline.extractfile(name).read().decode().replace("\r\n", "\n")
            before.write_text(source_svg, encoding="utf-8", newline="\n")
            runtime = exporter.WINTER_SHELL / name
            expected = pix.svg_to_rgba(before)
            if name == "book/frieren-winter-book-12.svg":
                # The tagged artwork predates the return-pose coat seam fix.
                expected[134:146, 122] = sources["book/frieren-winter-book-13.svg"][134:146, 122]
            if not np.array_equal(expected, original):
                raise ValueError(f"{name}: source differs from {TAG}")
            if not np.array_equal(pix.svg_to_rgba(runtime), base):
                raise ValueError(f"{name}: rerun export-shell.py first")
            title = after.stem.replace("-", " ").capitalize()
            svg = exporter.winter_svg(candidate, title)
            if re.findall(backing, source_svg) != re.findall(backing, svg):
                raise ValueError(f"{name}: pupil backing changed")
            after.write_text(svg, encoding="utf-8", newline="\n")
            if not np.array_equal(pix.svg_to_rgba(after), candidate):
                raise ValueError(f"{name}: SVG round trip failed")
            assert np.array_equal(original[..., 3], candidate[..., 3])
            assert np.array_equal(base[68:113, 68:142], candidate[68:113, 68:142])
            y, x = np.where((candidate != base).any(axis=2))
            delta = lab(original[y, x, :3]) - lab(candidate[y, x, :3])
            assert np.all(np.linalg.norm(delta, axis=1) <= MAX_DELTA)
            rows.append(dict(name=name, sizes=[p.stat().st_size for p in (before, runtime, after)],
                             cells=np.column_stack([x, y]).tolist()))

    # Verify that unchanged cells stay fixed, including non-adjacent poses.
    for i, a in enumerate(sources):
        for b in list(sources)[:i]:
            same = (sources[a] == sources[b]).all(axis=2)
            if np.any(same & (candidates[a] != candidates[b]).any(axis=2)):
                raise ValueError(f"new flicker between {a} and {b}")
    template = (exporter.HERE / "pixel-study.html").read_text(encoding="utf-8")
    (OUT / "index.html").write_text(template.replace("/*FRAMES*/", json.dumps(rows)), encoding="utf-8")
    print(len(rows), "frames, bytes by variant:", np.sum([r["sizes"] for r in rows], axis=0))
    print(sum(len(r["cells"]) for r in rows), "additional pixel edits")
    print(OUT / "index.html")


if __name__ == "__main__":
    compare()
