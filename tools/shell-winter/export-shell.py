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
import shutil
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
head_mod = import_module("head-frames")
sleep_mod = import_module("sleep-frames")
face_mod = import_module("warm-face")
eyes_mod = import_module("regular-eyes")
EYES = eyes_mod.RegularEyes(pix.svg_to_rgba, face_mod.warm_face)


# The book's first frame is also the resting pose. Keep the top-left
# corner of the chest identical when the player switches sequences.
BOOK_SOURCE = HERE / "book-svg" / "frames"
with Image.open(BOOK_SOURCE / "winter-book-01.png") as first:
    CHEST_CORNER = np.asarray(first.crop((37, 163, 49, 180)).convert("RGBA"))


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


def copy_svg(src, dst, title):
    """Copy one finished frame with the regular eyes and face skin."""
    frame = pix.svg_to_rgba(src)
    asleep = dst.parent.name in ("sleep", "wake")
    frame, (state, dx, dy) = EYES.apply(face_mod.warm_face(frame), frame, asleep)
    frame[163:180, 37:49] = CHEST_CORNER
    print(f"  {dst.name}: {state}{' (asleep)' if asleep and state == 'closed' else ''} eyes, offset ({dx}, {dy})")
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(winter_svg(frame, title), encoding="utf-8", newline="\n")


def export_book():
    """Encode the hand-finished PNGs without a second eye or palette pass."""
    folder = WINTER_SHELL / "book"
    folder.mkdir(parents=True, exist_ok=True)
    entries = []
    for idx in range(1, 15):
        source = BOOK_SOURCE / f"winter-book-{idx:02d}.png"
        with Image.open(source) as im:
            if im.size != (pix.W, pix.H):
                raise ValueError(f"Unexpected frame size: {source}")
            frame = np.asarray(im.convert("RGBA"))
        name = f"frieren-winter-book-{idx:02d}.svg"
        svg = winter_svg(frame, f"Frieren winter book {idx:02d}")
        (folder / name).write_text(svg, encoding="utf-8", newline="\n")
        entries.append({"src": f"book/{name}", "duration_ms": 150})
    return entries


def export(book_only=False):
    if book_only:
        path = WINTER_SHELL / "assets.json"
        manifest = json.loads(path.read_text(encoding="utf-8"))
        manifest["sequences"]["book_flip"]["frames"] = export_book()
        path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
        return

    regular = json.loads((REGULAR_SHELL / "assets.json").read_text(encoding="utf-8"))

    if WINTER_SHELL.exists():
        shutil.rmtree(WINTER_SHELL)
    WINTER_SHELL.mkdir(parents=True)

    # 1. idle (12 frames, matching regular shell durations)
    regular_idle = regular["sequences"]["idle"]["frames"]
    assert len(regular_idle) == 12
    idle_frames = []
    for idx, entry in enumerate(regular_idle):
        name = f"frieren-winter-idle-{idx:02d}.svg"
        copy_svg(HERE / "idle" / f"winter-idle-{idx:02d}.svg", WINTER_SHELL / "idle" / name, f"Frieren winter idle {idx:02d}")
        idle_frames.append({"src": f"idle/{name}", "duration_ms": entry["duration_ms"]})

    # 2. sleep (4 unique SVGs, played per SLEEP_PLAY)
    for idx in range(1, 5):
        name = f"frieren-winter-sleep-{idx:02d}.svg"
        copy_svg(HERE / "sleep" / f"winter-sleep-{idx:02d}.svg", WINTER_SHELL / "sleep" / name, f"Frieren winter sleep {idx:02d}")
    sleep_frames = [
        {"src": f"sleep/frieren-winter-sleep-{idx:02d}.svg", "duration_ms": ms}
        for idx, ms in sleep_mod.SLEEP_PLAY
    ]

    # 3. book_flip
    book_frames = export_book()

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
        copy_svg(src, WINTER_SHELL / "wake" / name, f"Frieren winter wake {idx:02d}")
        wake_frames.append({"src": f"wake/{name}", "duration_ms": head_mod.WAKE_MS})

    # 5. read (winter-only head sway: drop only the leading 2.4 s idle pause, keep the mid-sway 300 ms neutral frame)
    assert head_mod.READ_PLAY[0] == (0, 2400), f"unexpected leading READ_PLAY entry: {head_mod.READ_PLAY[0]}"
    read_play = head_mod.READ_PLAY[1:]
    copy_svg(HERE / "idle" / "winter-idle-00.svg", WINTER_SHELL / "read" / "frieren-winter-read-00.svg", "Frieren winter read 00")
    for idx in range(1, 8):
        name = f"frieren-winter-read-{idx:02d}.svg"
        copy_svg(HERE / "read" / f"winter-read-{idx:02d}.svg", WINTER_SHELL / "read" / name, f"Frieren winter read {idx:02d}")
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
    (WINTER_SHELL / "assets.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Exported winter shell to {WINTER_SHELL.relative_to(ROOT)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--book-only", action="store_true", help="Update only the book SVGs and their playlist")
    export(parser.parse_args().book_only)
