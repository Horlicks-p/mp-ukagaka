"""Regression checks for the built frames (out/book-svg/frames.npy) against the approved baselines:
what was fixed once must stay fixed."""
import json
from importlib import import_module
import sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
WINTER = HERE.parent
REPO = WINTER.parent.parent
sys.path.insert(0, str(REPO / "tools" / "frieren-svg")); sys.path.insert(0, str(WINTER)); sys.path.insert(0, str(HERE))
import numpy as np
from PIL import Image
from sample import idle as _idle, SHELL
from build import align_upper_body
import pix
from winter_palette import lab
idle = _idle.astype(int)
_b = np.load(HERE / 'baseline.npz')
P = _b['before_slit_work'].astype(int)      # before the slit/chest work (hair, sleeves approved)
# Keep the original sampler checks independent of the subsequent hand edits.
B = np.load(WINTER / 'out/book-svg/draft.npy').astype(int)
ok = True
MANUAL = np.zeros((14,) + idle.shape[:2], bool)
MANUAL[5, 142:150, 153:155] = True; MANUAL[6, 139:142, 151:152] = True; MANUAL[6, 142:150, 152:155] = True; MANUAL[6, 150:161, 153:155] = True
def check(name, cond, detail=''):
    global ok
    ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, detail)
lum = lambda a: a[..., :3] @ np.array([.3, .6, .1])
# The moving eyes, ears and scarf are from the original turn. Check them
# against the untouched reference before mapping its outer contour.
check('original face and scarf motion', np.array_equal(
    B[1:11, 65:118, 66:145], P[1:11, 65:118, 66:145]))
for x, dx in ((50, 1), (146, -1)):
    check(f'ear motion at x={x}', np.array_equal(
        B[1:11, 66:90, x+dx:x+dx+15], P[1:11, 66:90, x:x+15]))
for n in range(1, 15):
    align_upper_body(P[n - 1], n)
# 1. frame 6 vs the approved prototype: only chest cells may differ
A6 = _b['approved_06'].astype(int)
align_upper_body(A6, 6)
d = np.argwhere((A6 != B[5]).any(2))
chestish = [(y, x) for y, x in d if y >= 140 and B[5][y, x, 3] and (B[5][y, x] == idle[y, x]).all() or (y >= 140 and B[5][y, x, 3] and B[5][y, x, 0] - B[5][y, x, 2] >= 45)]
d = [q for q in d if not MANUAL[5][tuple(q)]]
chestish = [q for q in chestish if not MANUAL[5][tuple(q)]]
check('frame 6 = approved except chest fill and hand-picked clears', len(d) == len(chestish), f'{len(d)} diffs, {len(d)-len(chestish)} non-chest')
# 2. The projected ear span changes as she turns. Match the scale of
# the winter shell without forcing every frame into the frontal pose.
def head_width(f):
    cols = np.flatnonzero(f[:115, :, 3].any(axis=0))
    return cols[-1] - cols[0] + 1

for seq in ('idle', 'sleep', 'wake'):
    refs = sorted((SHELL / seq).glob('*.svg'))
    check(f'{seq} matches idle head width', refs and all(
        head_width(pix.svg_to_rgba(str(path))) == head_width(idle) for path in refs))
check('ear span within two cells of idle', all(abs(head_width(f) - head_width(idle)) <= 2 for f in B))
area = np.count_nonzero(idle[:115, :, 3])
check('head area within 1.5% of idle', all(
    abs(np.count_nonzero(f[:115, :, 3]) - area) <= 0.015 * area for f in B))
check('lower body fixed to idle', (B[:, 205:] == idle[205:]).all())
# Only the repaired shoulder seam and deliberate elbow clears depart
# from the sampled reference in the upper body.
repairs = MANUAL.copy()
repairs[8:13, 118:139, 142:157] = True
for i, frame in enumerate(B):
    top = np.flatnonzero(frame[..., 3].any(axis=1))[0]
    check(f'frame {i+1} crown within one cell of idle', abs(top - 30) <= 1)
    arm = frame[118:158, 139:170, 3] > 0
    width = arm.sum(axis=1)
    step = np.diff(width)
    check(f'frame {i+1} continuous right sleeve',
          (arm == (np.arange(arm.shape[1]) < width[:, None])).all()
          and width.min() >= 3 and (step[2:] >= 0).all() and (step <= 4).all())
check('sampled turn intact outside shoulder and elbow repairs',
      not ((P[:, :140] != B[:, :140]).any(3) & ~repairs[:, :140]).any())
# 3. Only the outer shoulder and the hand-picked clears may lose opacity.
for i in range(14):
    new_clear = int(((P[i][..., 3] > 0) & (B[i][..., 3] == 0) & ~repairs[i]).sum())
    if i in (5, 6): check(f'frame {i+1} hand-picked cells clear', (B[i][MANUAL[i]][:, 3] == 0).all())
    check(f'frame {i+1} no new holes', new_clear == 0, f'{new_clear}')
# 4. no pale (page-white) cell touching the outside in the elbow/chest band, rows 140-205, cols 140-175 / 30-70
for i in range(14):
    f = B[i]; s = f[..., 3] > 0; L = lum(f)
    out = ~s; edge = s & (np.roll(out, 1, 0) | np.roll(out, -1, 0) | np.roll(out, 1, 1) | np.roll(out, -1, 1))
    band = np.zeros_like(s); band[140:205, 140:175] = True; band[140:205, 30:70] = True
    w = np.argwhere(edge & band & (L > 235))
    check(f'frame {i+1} no white on outline at elbows', len(w) == 0, str(w[:6].tolist()))
# 5. frame 7 elbow slit gone
f = B[6]
check('frame 7 elbow slit cells now chest/opaque', all(f[y, x, 3] and lum(f)[y, x] < 200 for y in range(163, 173) for x in range(155, 158)))
# 6. chest: wherever idle has chest (rows>=140) the frame is not transparent
ii = idle; ch = (ii[..., 3] > 0) & (((ii[..., 0] - ii[..., 1]) >= 50) | (lum(ii) < 35)); ch[:140] = False
for i in range(14):
    n = int((ch & (B[i][..., 3] == 0)).sum())
    check(f'frame {i+1} chest not cut', n == 0, f'{n}')
# 7. frames 1 and 14 are exactly idle
check('frame 1 = idle', (B[0] == idle).all()); check('frame 14 = idle', (B[13] == idle).all())
# 8. the idle chest is never repainted: where prev matched idle on the chest, so must now
bad = []
for i in range(14):
    keep = ch & (P[i] == idle).all(2)
    n = int((keep & (B[i] != idle).any(2)).sum())
    if n: bad.append((i + 1, n))
check('idle chest untouched', not bad, str(bad))
# 9. Only the approved cuff pixels can change beyond the shoulder and elbow gaps.
cuffs = np.asarray(Image.open(HERE / 'cuffs.png').convert('RGBA')).reshape(4, 44, 36, 4)
ink = cuffs[..., 3] == 255
check('four opaque cuff patches', ink.any(axis=(1, 2)).all() and np.isin(cuffs[..., 3], [0, 255]).all())
check('wrist details match cuff patches', np.array_equal(B[8:12, 154:198, 124:160][ink], cuffs[ink]))
allowed = repairs.copy()
allowed[8:12, 154:198, 124:160] |= ink
zone = np.zeros(idle.shape[:2], bool); zone[140:176, 150:170] = True; zone[140:176, 40:60] = True
bad = [(i + 1, int(((P[i] != B[i]).any(2) & ~zone & ~allowed[i]).sum())) for i in range(14)]
bad = [b for b in bad if b[1]]
check('changes only in sleeve, cuff and elbow repairs', not bad, str(bad))

# Check the original hand edits independently of the runtime palette.
final = np.load(WINTER / 'out/book-svg/frames.npy')
check('14 finished frames', final.shape == (14, 328, 208, 4))
check('finished turn starts and ends at idle', all(np.array_equal(final[i], idle) for i in (0, -1)))
check('fixed book cover and spine', (final[:, 197:205, 60:142] == idle[197:205, 60:142]).all())
check('fixed lower body', (final[:, 205:] == idle[205:]).all())
# Static wood should keep a continuous stair-step outline throughout every pose.
corner = idle[163:180, 37:49]
edge = np.argmax(idle[163:180, :, 3] > 0, axis=1)
check('chest corner step positions', np.array_equal(edge, [45]*3 + [42]*6 + [40]*5 + [37]*3))
# The returning cuff overlaps the last two columns of wood, then just one.
cuff_start = {12: 47, 13: 48}
check('fixed visible left chest corner in finished turn', all(
    np.array_equal(frame[163:180, 37:cuff_start.get(n, 49)], corner[:, :cuff_start.get(n, 49)-37])
    for n, frame in enumerate(final, 1)))
check('frame 12 chest below highlight', np.array_equal(final[11, 180:182, 45:47], final[10, 180:182, 45:47]))

def brown_outline(rgba):
    return ((rgba[..., 3] == 255) & (rgba[..., 0] > rgba[..., 1])
            & (rgba[..., 0] < 140) & (rgba[..., 1] < 100)).all()

for n, x in cuff_start.items():
    check(f'frame {n} continuous left cuff over chest', brown_outline(final[n-1, 161:187, x:x+3]))
for n in (6, 7):
    check(f'frame {n} continuous left sleeve over chest',
          brown_outline(final[n-1, 158:187, 49:51]) and (final[n-1, 161:163, 47:49, 3] == 0).all())
for n in range(2, 6):
    rows = final[n-1, 119:160]
    right = rows.shape[1] - 1 - np.argmax(rows[:, ::-1, 3] > 0, axis=1)
    outline = rows[np.arange(len(rows))[:, None], right[:, None] - np.arange(3)]
    steps = np.diff(right)
    check(f'frame {n} clean right sleeve steps', brown_outline(outline)
          and np.isin(steps, [0, 3, 4]).all() and np.count_nonzero(steps) == 5)
check('frame 5 continuous lower right sleeve',
      brown_outline(final[4, 160:170, 161:164]) and brown_outline(final[4, 170:174, 160:163]))
check('frame 6 continuous right elbow and flush chest top',
      brown_outline(final[5, 147:150, 150:153]) and brown_outline(final[5, 160:172, 154:156])
      and (final[5, 160, 156:165, 3] == 255).all() and (final[5, 159, 155:165, 3] == 0).all())
check('frame 7 continuous right elbow and flush chest top',
      brown_outline(final[6, 148:150, 149:152]) and brown_outline(final[6, 150:156, 151:154])
      and brown_outline(final[6, 156:160, 150:153]) and brown_outline(final[6, 160:172, 151:154])
      and (final[6, 160, 154:165, 3] == 255).all() and (final[6, 159, 153:165, 3] == 0).all())
check('frames 6 and 7 share stationary right chest interior',
      np.array_equal(final[5, 160:179, 156:165], final[6, 160:179, 156:165]))
for n, y0, y1, x0 in ((9, 161, 175, 160), (10, 165, 178, 161), (11, 164, 180, 161)):
    check(f'frame {n} continuous lower right sleeve', brown_outline(final[n-1, y0:y1, x0:x0+3]))
check('frame 12 continuous lower right sleeve',
      brown_outline(final[11, 157:184, 157:160]) and (final[11, 149:157, 157:159, 3] == 0).all())

exporter = import_module('export-shell')
sources, _ = exporter.prepare()
cleaned = exporter.PALETTE.clean_frames(sources)
runtime = {name: pix.svg_to_rgba(SHELL / name) for name in sources}
check('all winter SVGs match the shared export', all(
    np.array_equal(frame, runtime[name]) for name, frame in cleaned.items()))
check('all winter silhouettes preserved', all(
    np.array_equal(frame[..., 3], runtime[name][..., 3]) for name, frame in sources.items()))
for name, frame in sources.items():
    visible = frame[..., 3] == 255
    delta = lab(frame[visible, :3]) - lab(runtime[name][visible, :3])
    if np.linalg.norm(delta, axis=1).max() > 8:
        check(f'{name} within CIE76 budget', False)
check('idle near-black inks consolidated', all(
    np.all(runtime[name][(frame[..., :3] <= 7).all(axis=-1) & (frame[..., 3] == 255), :3] == 0)
    for name, frame in sources.items() if name.startswith('idle/')))
for seq, sequence in json.loads((SHELL / 'assets.json').read_text())['sequences'].items():
    names = [entry['src'] for entry in sequence['frames']]
    if sequence['loop']:
        names.append(names[0])
    check(f'no new colour changes during {seq}', all(
        not np.any((sources[a] == sources[b]).all(axis=2) & (runtime[a] != runtime[b]).any(axis=2))
        for a, b in zip(names, names[1:])))
runtime_idle = cleaned['book/frieren-winter-book-01.svg']
check('runtime idle matches cleaned first book frame', np.array_equal(
    runtime['idle/frieren-winter-idle-00.svg'], runtime_idle))
for seq in ('idle', 'sleep', 'wake', 'read'):
    check(f'fixed left chest corner in {seq}', all(
        np.array_equal(pix.svg_to_rgba(str(path))[163:180, 37:49], runtime_idle[163:180, 37:49])
        for path in (SHELL / seq).glob('*.svg')))
# Frames 3-10 expose the entire horizontal highlight below the moving wrist.
rail = final[2:10, 192:198, 149:162]
check('level right chest trim', (rail == rail[0]).all()
      and (rail[..., 1] > 160).all() and (final[2:10, (191, 198), 149:162, 1] < 140).all())
check('finished head width', all(abs(head_width(f) - head_width(idle)) <= 2 for f in final))
check('finished head area', all(abs(np.count_nonzero(f[:115, :, 3]) - area) <= 0.015 * area for f in final))
check('frame 13 coat seam', np.array_equal(final[12, 134:147, 122:124], idle[134:147, 122:124]))
return_pose = final[11].copy()
return_pose[134:146, 122] = final[12, 134:146, 122]
check('frame 12 only restores the missing coat seam column',
      np.array_equal(sources['book/frieren-winter-book-12.svg'], return_pose))
check('two-cell coat seam beside the upper right button in frames 11-13', all(
    (lum(runtime[f'book/frieren-winter-book-{n:02d}.svg'][134:146, 122:124]) < 220).all()
    for n in (11, 12, 13)))
check('frame 13 finger highlight', np.array_equal(final[12, 180, 72:76], final[12, 181, 72:76]))
sequence = json.loads((SHELL / 'assets.json').read_text(encoding='utf-8'))['sequences']['book_flip']
expected = [{'src': f'book/frieren-winter-book-{n:02d}.svg', 'duration_ms': 150} for n in range(1, 15)]
check('winter book playback order and timing', sequence['frames'] == expected and not sequence['loop'])
for n, entry in enumerate(expected, 1):
    png = np.asarray(Image.open(HERE / 'frames' / f'winter-book-{n:02d}.png').convert('RGBA'))
    svg = runtime[entry['src']]
    check(f'frame {n} matches PNG and cleaned runtime SVG',
          np.array_equal(final[n-1], png) and np.array_equal(cleaned[entry['src']], svg))
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
