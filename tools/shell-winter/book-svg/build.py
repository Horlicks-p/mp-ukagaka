"""Build the 14 winter book-turn frames on the shell grid from the picked Gemini frames.

    python build.py            # sample draft.npy and preview the finished PNGs
    python build.py --guides   # refresh 8x guides for the finished PNGs
    python check.py            # regression checks on that build
    python build.py --export   # seed frames/ from the draft (refuses to overwrite)

Preserve manual edits in frames/ before a forced export. The shell poses and
cuff patches are applied on every build.
Frames 1 and 14 are the #84 idle itself.
"""
import sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
WINTER = HERE.parent
sys.path.insert(0, str(HERE))
import numpy as np
from PIL import Image, ImageDraw
from sample import idle

OUT = WINTER / "out" / "book-svg"
FRAME_MS = 150
W, H = 208, 328

# Hand-picked by the owner (2026-12-17): the outline that juts out beside the elbow in frames 6-7.
CLEAR = {6: [((142, 150), (153, 155))],
         7: [((139, 142), (151, 152)), ((142, 150), (152, 155)), ((150, 161), (153, 155))]}


# The video grid adds about two cells in both dimensions relative to the
# shell. Use the same sample map for every turned head, including the return.
# Skip flat bands in the hair, leaving the eyes, face and scarf centre intact.
TURN = range(2, 12)
HEAD_ROWS = np.r_[0, 0, np.delete(np.arange(H), [50, 64])]
HEAD_COLS = np.r_[0, np.delete(np.arange(W), [65, 145]), W - 1]


def align_upper_body(frame, n):
    if n in TURN:
        # Rejoin the unshifted arm at a step in the coat, above the page.
        # In frame 7 the lifted shoulder already meets the hair at row 121.
        seam = 121 if n == 7 else 137
        frame[:seam] = frame[HEAD_ROWS[:seam, None], HEAD_COLS]
    # Set the draft wood base. Finished frames 12 and 13 overlay the cuff.
    frame[163:180, 37:49] = idle[163:180, 37:49]
    frame[205:] = idle[205:]


def build():
    import frames as g
    out = [idle.copy()]
    for n in range(2, 14):
        f, _ = g.build(n)
        align_upper_body(f, n)
        out.append(f)
    out.append(idle.copy())
    for n, boxes in CLEAR.items():
        for (y0, y1), (x0, x1) in boxes:
            out[n - 1][y0:y1, x0:x1] = 0
    # Four local, palette-matched cuff corrections. Transparent cells keep
    # the sampled sleeve, fingers and book. Never scale the pixel artwork.
    cuffs = np.asarray(Image.open(HERE / "cuffs.png").convert("RGBA"))
    for n, patch in enumerate(np.split(cuffs, 4), 9):
        wrist = out[n - 1][154:198, 124:160]
        ink = patch[..., 3] == 255
        wrist[ink] = patch[ink]
    return np.stack(out).astype(np.uint8)


def on(a, bg, scale):
    c = Image.new("RGBA", (W, H), bg + (255,))
    c.alpha_composite(Image.fromarray(a))
    return c.convert("RGB").resize((W * scale, H * scale), Image.NEAREST)


def previews(frames):
    OUT.mkdir(parents=True, exist_ok=True)
    for name, bg in (("white", (255, 255, 255)), ("green", (60, 150, 90)), ("dark", (24, 24, 28))):
        ims = [on(f, bg, 2) for f in frames]
        ims[0].save(OUT / f"book-{name}.gif", save_all=True, append_images=ims[1:],
                    duration=[FRAME_MS] * 13 + [1500], loop=0)
    sheet = Image.new("RGB", (7 * W * 2, 2 * (H * 2 + 16)), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(frames):
        x, y = (i % 7) * W * 2, (i // 7) * (H * 2 + 16)
        sheet.paste(on(f, (24, 24, 28), 2), (x, y + 16))
        d.text((x + 4, y + 2), f"#{i + 1}", fill=(255, 255, 120))
    sheet.save(OUT / "book-sheet.png")


def guide(f, z=8):
    """One frame at z x on a green ground with a 1-cell grid and a label every 10 cells."""
    im = on(f, (60, 150, 90), z)
    d = ImageDraw.Draw(im)
    for x in range(0, W * z, z):
        d.line([(x, 0), (x, H * z)], fill=(0, 0, 0) if (x // z) % 10 == 0 else (90, 110, 95))
    for y in range(0, H * z, z):
        d.line([(0, y), (W * z, y)], fill=(0, 0, 0) if (y // z) % 10 == 0 else (90, 110, 95))
    for x in range(0, W, 10):
        d.text((x * z + 2, 2), str(x), fill=(255, 255, 0))
    for y in range(10, H, 10):
        d.text((2, y * z + 2), str(y), fill=(255, 255, 0))
    return im


def export(frames, force):
    dst = HERE / "frames"
    if dst.exists() and any(dst.iterdir()) and not force:
        sys.exit(f"{dst} already has frames (they may be hand-edited); pass --force to overwrite")
    dst.mkdir(exist_ok=True)
    (HERE / "guide").mkdir(exist_ok=True)
    for i, f in enumerate(frames, 1):
        Image.fromarray(f, "RGBA").save(dst / f"winter-book-{i:02d}.png")
        guide(f).save(HERE / "guide" / f"winter-book-{i:02d}-8x.png")


if __name__ == "__main__":
    draft = build()
    OUT.mkdir(parents=True, exist_ok=True)
    np.save(OUT / "draft.npy", draft)
    if "--export" in sys.argv:
        export(draft, "--force" in sys.argv)

    # The finished turn includes pixel edits that the video sampler cannot recreate.
    frames = np.stack([np.asarray(Image.open(HERE / "frames" / f"winter-book-{n:02d}.png").convert("RGBA"))
                       for n in range(1, 15)])
    np.save(OUT / "frames.npy", frames)
    previews(frames)
    if "--guides" in sys.argv:
        (HERE / "guide").mkdir(exist_ok=True)
        for n, frame in enumerate(frames, 1):
            guide(frame).save(HERE / "guide" / f"winter-book-{n:02d}-8x.png")
    print("built", len(frames), "frames ->", OUT)
