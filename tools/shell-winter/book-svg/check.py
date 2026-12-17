"""Regression checks for the built frames (out/book-svg/frames.npy) against the approved baselines:
what was fixed once must stay fixed."""
import sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
WINTER = HERE.parent
REPO = WINTER.parent.parent
sys.path.insert(0, str(REPO / "tools" / "frieren-svg")); sys.path.insert(0, str(WINTER)); sys.path.insert(0, str(HERE))
import numpy as np
from sample import idle as _idle
idle = _idle.astype(int)
_b = np.load(HERE / 'baseline.npz')
P = _b['before_slit_work'].astype(int)      # before the slit/chest work (hair, sleeves approved)
B = np.load(WINTER / 'out/book-svg/frames.npy').astype(int)
ok = True
MANUAL = np.zeros((14,) + idle.shape[:2], bool)
MANUAL[5, 142:150, 153:155] = True; MANUAL[6, 139:142, 151:152] = True; MANUAL[6, 142:150, 152:155] = True; MANUAL[6, 150:161, 153:155] = True
def check(name, cond, detail=''):
    global ok
    ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, detail)
lum = lambda a: a[..., :3] @ np.array([.3, .6, .1])
# 1. frame 6 vs the approved prototype: only chest cells may differ
A6 = _b['approved_06'].astype(int)
d = np.argwhere((A6 != B[5]).any(2))
chestish = [(y, x) for y, x in d if y >= 140 and B[5][y, x, 3] and (B[5][y, x] == idle[y, x]).all() or (y >= 140 and B[5][y, x, 3] and B[5][y, x, 0] - B[5][y, x, 2] >= 45)]
d = [q for q in d if not MANUAL[5][tuple(q)]]
chestish = [q for q in chestish if not MANUAL[5][tuple(q)]]
check('frame 6 = approved except chest fill and hand-picked clears', len(d) == len(chestish), f'{len(d)} diffs, {len(d)-len(chestish)} non-chest')
# 2. nothing above row 140 changed vs prev (hair, buns, ears, sleeves top)
for i in range(14):
    n = int(((P[i][:140] != B[i][:140]).any(2) & ~MANUAL[i][:140]).sum())
    if n: check(f'frame {i+1} rows<140 unchanged', False, f'{n} cells')
check('rows <140 unchanged in all frames', all(not ((P[i][:140] != B[i][:140]).any(2) & ~MANUAL[i][:140]).any() for i in range(14)))
# 3. no new transparent cells anywhere except the hand-picked clears
for i in range(14):
    new_clear = int(((P[i][..., 3] > 0) & (B[i][..., 3] == 0) & ~MANUAL[i]).sum())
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
print('ALL PASS' if ok else 'SOME FAILED')
# 8. the idle chest is never repainted: where prev matched idle on the chest, so must now
bad = []
for i in range(14):
    keep = ch & (P[i] == idle).all(2)
    n = int((keep & (B[i] != idle).any(2)).sum())
    if n: bad.append((i + 1, n))
check('idle chest untouched', not bad, str(bad))
# 9. outside rows 140-175 / cols 150-170 & 40-60 (the elbow gaps) nothing changed vs prev
zone = np.zeros(idle.shape[:2], bool); zone[140:176, 150:170] = True; zone[140:176, 40:60] = True
bad = [(i + 1, int(((P[i] != B[i]).any(2) & ~zone & ~MANUAL[i]).sum())) for i in range(14)]
bad = [b for b in bad if b[1]]
check('changes only in the elbow gaps', not bad, str(bad))
print('ALL PASS' if ok else 'SOME FAILED')
