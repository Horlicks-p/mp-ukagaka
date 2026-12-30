"""Export the finished winter Frieren frames to ghost/Frieren/shell/Frieren-winter/.

Leaves the regular shell (ghost/Frieren/shell/Frieren/) untouched and builds a
parallel runtime shell folder in the same layout and manifest format (the
book frames already contain the approved skin and eyes):
  idle/   12 frames (frieren-winter-idle-00..11.svg), durations from regular assets.json
  sleep/   4 unique frames (frieren-winter-sleep-01..04.svg), sequence from SLEEP_PLAY
  book/   14 frames (frieren-winter-book-01..14.svg), 150 ms each
  wake/    5 frames (frieren-winter-wake-01..05.svg), 80 ms each (self-contained copies)
  read/    8 unique frames (frieren-winter-read-00..07.svg), sequence from READ_PLAY[1:]

Usage (repo root): python tools/shell-winter/export-shell.py
Book only: python tools/shell-winter/export-shell.py --book-only
"""

import argparse
from importlib import import_module
import json
from pathlib import Path
import re
import sys

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REGULAR_SHELL = ROOT / "ghost" / "Frieren" / "shell" / "Frieren"
WINTER_SHELL = ROOT / "ghost" / "Frieren" / "shell" / "Frieren-winter"

sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "frieren-svg"))
import pix
from winter_palette import WinterPalette
head_mod = import_module("head-frames")
sleep_mod = import_module("sleep-frames")
face_mod = import_module("warm-face")
eyes_mod = import_module("regular-eyes")
EYES = eyes_mod.RegularEyes(pix.svg_to_rgba, face_mod.warm_face)


# The book's first frame is also the resting pose. Keep the top-left
# corner of the chest identical when the player switches sequences.
BOOK_SOURCE = HERE / "book-svg" / "frames"
with Image.open(BOOK_SOURCE / "winter-book-01.png") as first:
    rest = np.asarray(first.convert("RGBA"))
    CHEST_CORNER = rest[163:180, 37:49]
    PALETTE = WinterPalette(rest)


def winter_svg(frame, title):
    """Keep the screen-right pupil opaque when Chrome scales the shadow group."""
    svg = pix.rgba_to_svg(frame, title)
    # At display width Chrome can round the grouped path's left edge one
    # pixel inward. Paint the same 1x6 strip underneath as a separate path.
    # The head dips one row in idle and moves right one column in read-07.
    pupil = re.search(r'<path fill="#34191d" d="[^"]*(M11[56] (?:89|90)h1v6h-1z)"/>', svg)
    if pupil:
        backing = f'<path fill="#34191d" d="{pupil[1]}"/>\n'
        svg = svg.replace("<path ", backing + "<path ", 1)
    return svg


def source_svg(src, asleep=False):
    """Prepare one full-colour frame with the regular eyes and face skin."""
    frame = pix.svg_to_rgba(src)
    frame, _ = EYES.apply(face_mod.warm_face(frame), frame, asleep)
    frame[163:180, 37:49] = CHEST_CORNER
    return frame


def prepare_book(frames):
    """Assemble the page turn before applying the shared palette."""
    entries = []
    for idx in range(1, 15):
        source = BOOK_SOURCE / f"winter-book-{idx:02d}.png"
        with Image.open(source) as im:
            if im.size != (pix.W, pix.H):
                raise ValueError(f"Unexpected frame size: {source}")
            frame = np.asarray(im.convert("RGBA"))
        if idx == 12:
            # The coat has settled back into the resting pose here. Restore
            # the missing inner column beside the top-right button only.
            frame = frame.copy()
            frame[134:146, 122] = rest[134:146, 122]
        name = f"frieren-winter-book-{idx:02d}.svg"
        frames[f"book/{name}"] = frame
        entries.append({"src": f"book/{name}", "duration_ms": 150})
    return entries


def prepare():
    """Collect all poses before making any neighbour-dependent edits."""
    frames = {}
    regular = json.loads((REGULAR_SHELL / "assets.json").read_text(encoding="utf-8"))

    # 1. idle (12 frames, matching regular shell durations)
    regular_idle = regular["sequences"]["idle"]["frames"]
    assert len(regular_idle) == 12
    idle_frames = []
    for idx, entry in enumerate(regular_idle):
        name = f"frieren-winter-idle-{idx:02d}.svg"
        frames[f"idle/{name}"] = source_svg(HERE / "idle" / f"winter-idle-{idx:02d}.svg")
        idle_frames.append({"src": f"idle/{name}", "duration_ms": entry["duration_ms"]})

    # 2. sleep (4 unique SVGs, played per SLEEP_PLAY)
    for idx in range(1, 5):
        name = f"frieren-winter-sleep-{idx:02d}.svg"
        frames[f"sleep/{name}"] = source_svg(HERE / "sleep" / f"winter-sleep-{idx:02d}.svg", asleep=True)
    sleep_frames = [
        {"src": f"sleep/frieren-winter-sleep-{idx:02d}.svg", "duration_ms": ms}
        for idx, ms in sleep_mod.SLEEP_PLAY
    ]

    # 3. book_flip
    book_frames = prepare_book(frames)

    # 4. wake (5 self-contained copies, 80 ms each: sleep-04 -> sleep-03 -> wake-01 -> idle-half -> idle-00)
    wake_sources = [
        HERE / "sleep" / "winter-sleep-04.svg",
        HERE / "sleep" / "winter-sleep-03.svg",
        HERE / "wake" / "winter-wake-01.svg",
        HERE / "idle-half.svg",
        HERE / "idle" / "winter-idle-00.svg",
    ]
    wake_frames = []
    for idx, src in enumerate(wake_sources, 1):
        name = f"frieren-winter-wake-{idx:02d}.svg"
        frames[f"wake/{name}"] = source_svg(src, asleep=True)
        wake_frames.append({"src": f"wake/{name}", "duration_ms": head_mod.WAKE_MS})

    # 5. read (winter-only head sway: drop only the leading 2.4 s idle pause, keep the mid-sway 300 ms neutral frame)
    assert head_mod.READ_PLAY[0] == (0, 2400), f"unexpected leading READ_PLAY entry: {head_mod.READ_PLAY[0]}"
    read_play = head_mod.READ_PLAY[1:]
    frames["read/frieren-winter-read-00.svg"] = frames["idle/frieren-winter-idle-00.svg"]
    for idx in range(1, 8):
        name = f"frieren-winter-read-{idx:02d}.svg"
        frames[f"read/{name}"] = source_svg(HERE / "read" / f"winter-read-{idx:02d}.svg")
    read_frames = [
        {"src": f"read/frieren-winter-read-{idx:02d}.svg", "duration_ms": ms}
        for idx, ms in read_play
    ]

    manifest = {
        "format_version": regular["format_version"],
        "view_box": regular["view_box"],
        "layout": regular["layout"],
        "sequences": {
            "idle": {"loop": True, "frames": idle_frames},
            "sleep": {"loop": True, "frames": sleep_frames},
            "book_flip": {"loop": False, "frames": book_frames},
            "wake": {"loop": False, "frames": wake_frames},
            "read": {"loop": False, "frames": read_frames},
        },
    }
    return frames, manifest


def export(book_only=False):
    frames, manifest = prepare()
    path = WINTER_SHELL / "assets.json"
    if book_only:
        existing = json.loads(path.read_text(encoding="utf-8"))
        existing["sequences"]["book_flip"] = manifest["sequences"]["book_flip"]
        manifest = existing
    for name, frame in PALETTE.clean_frames(frames).items():
        if book_only and not name.startswith("book/"):
            continue
        dst = WINTER_SHELL / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        title = dst.stem.replace("-", " ").capitalize()
        dst.write_text(winter_svg(frame, title), encoding="utf-8", newline="\n")
    path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Exported winter shell to {WINTER_SHELL.relative_to(ROOT)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--book-only", action="store_true", help="Update only the book SVGs and their playlist")
    export(parser.parse_args().book_only)
