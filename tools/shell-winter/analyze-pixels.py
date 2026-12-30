"""Generate local measurements and a static, interactive pixel inspector."""
import argparse
from base64 import b64encode
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image

from pixel_metrics import measure
from winter_palette import lab

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "frieren-svg"))
import pix

SHELL = Path(pix.SHELL)
WINTER = SHELL.with_name("Frieren-winter")
STUDY = HERE / "out/pixel-study"
OUT = HERE / "out/pixel-analysis"


def sample_data(frame):
    """Embed indexed cells for one local example per group; zero means transparent."""
    visible = frame[..., 3] == 255
    rgb, indices = np.unique(frame[visible, :3], axis=0, return_inverse=True)
    grid = np.zeros(visible.shape, dtype="<u2")
    grid[visible] = indices.reshape(-1) + 1
    y, x = np.where(visible)
    return dict(width=frame.shape[1], height=frame.shape[0],
                box=[int(x.min()), int(y.min()), int(x.max()+1), int(y.max()+1)],
                cells=b64encode(grid.tobytes()).decode(),
                colors=[None] + [pix.hexc(c) for c in rgb],
                lab=[None] + lab(rgb).round(4).tolist())


def group(label, frames, sample, scale=1):
    # Weight unique poses equally. Repeated holds and shared RO poses would
    # otherwise skew the distribution toward the same few drawings.
    seen = set()
    rows = []
    for name, frame in frames.items():
        key = (frame.shape, frame.tobytes())
        if key in seen:
            continue
        seen.add(key)
        if scale != 1:
            frame = frame.repeat(scale, axis=0).repeat(scale, axis=1)
        rows.append(dict(file=name, **measure(frame)))
    med = {k: np.median([row[k] for row in rows], axis=0).round(3).tolist()
           for k in rows[0] if k != "file"}
    data = dict(label=label, count=len(frames), unique=len(rows), median=med, rows=rows)
    if sample:
        data.update(sample=sample, grid=sample_data(frames[sample]))
    return data


def read_ro(folder):
    frames = {}
    for prefix, indices in [("waitFrames", [0, 1, 2, 3, 4, 5, 6, 8, 9]),
                            ("waitFrames2", range(12)), ("waitFrames3", range(15))]:
        for i in indices:
            name = f"{prefix}[{i}].png"
            with Image.open(folder / name) as image:
                frame = np.array(image.convert("RGBA"))
            frame[frame[..., 3] == 0] = 0
            frames[name] = frame
    return frames


def main(ro_dir):
    if not (STUDY / "candidate").exists():
        sys.exit("Run tools/shell-winter/pixel-study.py first.")
    ro = read_ro(ro_dir)
    results = [group("RO", ro, "waitFrames[0].png"), group("RO ×3", ro, None, 3)]
    regular = {p.name: pix.svg_to_rgba(p) for p in sorted((SHELL / "idle").glob("*.svg"))}
    results.append(group("常服", regular, "frieren-idle-01.svg"))
    files = sorted({f["src"] for seq in json.loads((WINTER / "assets.json").read_text())["sequences"].values()
                    for f in seq["frames"]})
    all_poses = []
    originals = None
    for label, folder in [("冬服原稿", STUDY / "v2.46.5"), ("Lab 減色", WINTER),
                          ("色塊修整", STUDY / "candidate")]:
        frames = {name: pix.svg_to_rgba(folder / name) for name in files}
        if originals is None:
            originals = frames
        for name in files:
            if not np.array_equal(frames[name][..., 3], originals[name][..., 3]):
                raise ValueError(f"{label}: silhouette changed in {name}")
        flat = frames["idle/frieren-winter-idle-00.svg"]
        dipped = frames["idle/frieren-winter-idle-03.svg"]
        if not (np.array_equal(flat[70:110, 84:127], dipped[71:111, 84:127])
                and np.array_equal(flat[160:315, 30:178], dipped[160:315, 30:178])):
            raise ValueError(f"{label}: source no longer matches the scale probe regions")
        idle = {n: f for n, f in frames.items() if n.startswith("idle/")}
        results.append(group(label, idle, "idle/frieren-winter-idle-01.svg"))
        all_poses.append(group(label, frames, None))

    report = dict(idle=results, winter=all_poses)
    OUT.mkdir(parents=True, exist_ok=True)
    scale = OUT / "scale.json"
    if scale.exists():
        report["scale"] = json.loads(scale.read_text(encoding="utf-8"))
    encoded = json.dumps(report, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    (OUT / "metrics.json").write_text(encoded, encoding="utf-8")
    template = (HERE / "pixel-analysis.html").read_text(encoding="utf-8")
    (OUT / "index.html").write_text(template.replace("/*REPORT*/", encoded), encoding="utf-8")
    print(OUT / "index.html")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ro", type=Path, required=True, help="Directory containing the RO waitFrames PNGs")
    main(parser.parse_args().ro)
