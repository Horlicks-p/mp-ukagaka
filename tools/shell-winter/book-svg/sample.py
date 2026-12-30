"""Sample the Gemini book-turn frames onto the 208x328 shell grid.

The video is pixel art on its own grid (about 6.03 x 5.68 px a cell); every
shell cell takes one video art cell, by a fixed row/column map (grid.npz)
that skips/repeats only flat rows and columns, never a thin line."""
import sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
WINTER = HERE.parent
REPO = WINTER.parent.parent
sys.path.insert(0, str(REPO / "tools" / "frieren-svg")); sys.path.insert(0, str(WINTER)); sys.path.insert(0, str(HERE))
import numpy as np
from PIL import Image
from scipy import ndimage
_g = np.load(HERE / "grid.npz")
s, sy, ox, oy = _g["fit"]
ROWS, COLS = _g["rows"], _g["cols"]
SHELL = REPO / "ghost/Frieren/shell/Frieren-winter"
# Sample from the approved full-colour pose, never the reduced runtime palette.
with Image.open(HERE / "frames/winter-book-01.png") as first:
    idle = np.asarray(first.convert("RGBA"))
H, W = idle.shape[:2]
def art_grid(v):
    """Pitch and cell-centre phase of the video's own pixel-art grid, per axis."""
    g = v.mean(-1)
    out = []
    for axis, (a, b) in ((1, (150, 950)), (0, (200, 1800))):
        prof = np.abs(np.diff(g, axis=axis)).sum(axis=1-axis)[a:b]; prof = prof - prof.mean()
        best = max(((abs((prof*np.exp(2j*np.pi*np.arange(len(prof))/p)).sum()), p) for p in np.arange(5.5, 6.8, 0.005)))
        p = best[1]; ph = np.angle((prof*np.exp(2j*np.pi*np.arange(len(prof))/p)).sum())
        edge = a + 0.5 + ((ph/(2*np.pi))*p) % p      # a column boundary (diff i lies between i and i+1)
        out.append((p, edge + p/2))                     # centre of an art cell
    return out
def snap(x, p, c0):
    return c0 + np.round((x - c0)/p)*p
def native_background(v, tol=14):
    """Video pixels flooded from the border through the flat page colour; the
    dark outline stops the flood, so near-white coat and hair stay solid."""
    page = np.median(np.r_[v[:20, :20].reshape(-1, 3), v[-20:, -20:].reshape(-1, 3)], axis=0)
    near = np.abs(v - page).sum(-1) <= tol
    lab, _ = ndimage.label(near)
    edge = np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    return np.isin(lab, edge[edge > 0])
def grid(path, k=3, with_bg=False):
    v = np.array(Image.open(path).convert("RGB")).astype(float)
    (px, cx), (py, cy) = art_grid(v)
    bgm = native_background(v)
    v = ndimage.median_filter(v, (k,k,1)) if k > 1 else v
    c = np.clip(np.round(snap(ox + (np.arange(W)+0.5)*s, px, cx)).astype(int), 0, v.shape[1]-1)
    r = np.clip(np.round(snap(oy + (np.arange(H)+0.5)*sy, py, cy)).astype(int), 0, v.shape[0]-1)
    out = v[r[:,None], c[None,:]]
    if with_bg:
        # a cell is background only if most of its art cell is flooded page
        cnt = ndimage.uniform_filter(bgm.astype(float), 3)
        return out, cnt[r[:,None], c[None,:]] > 0.5
    return out
# ---- art-grid sampling with chosen skips -------------------------------------------
P_DIR = str(WINTER / "reference/gemini-book-picked") + "/"
_GRID = {}
def art_image(path, k=3):
    """The video frame on its own pixel-art grid (one sample per art cell) and its page mask.
    The grid is measured once, on the first picked frame, and shared by all frames."""
    v = np.array(Image.open(path).convert("RGB")).astype(float)
    if "g" not in _GRID:
        _GRID["g"] = art_grid(np.array(Image.open(P_DIR + "01_frame-0001.png").convert("RGB")).astype(float))
    (px, cx), (py, cy) = _GRID["g"]
    bgm = ndimage.uniform_filter(native_background(v).astype(float), 3) > 0.5
    vm = ndimage.median_filter(v, (k, k, 1))
    cols = cx + np.arange(int((v.shape[1] - cx) // px)) * px
    rows = cy + np.arange(int((v.shape[0] - cy) // py)) * py
    cols = np.r_[cx - np.arange(int(cx // px), 0, -1) * px, cols]
    rows = np.r_[cy - np.arange(int(cy // py), 0, -1) * py, rows]
    ci, ri = np.round(cols).astype(int), np.round(rows).astype(int)
    return vm[ri[:, None], ci[None, :]], bgm[ri[:, None], ci[None, :]], (px, cols[0]), (py, rows[0])

def plan_axis(n_out, ideal, cost_skip, cost_dup, n_art, wdev=4.0):
    """Monotone map out-index -> art-index, steps 0 (dup), 1, 2 (skip), staying near ideal."""
    INF = 1e18
    lo = np.floor(ideal).astype(int) - 2
    width = 6
    D = np.full((n_out, width), INF); B = np.zeros((n_out, width), int)
    cs = lambda a: cost_skip[min(max(a, 0), n_art - 1)] if 0 <= a < n_art else 0.0   # outside the art: page, free
    cdp = lambda a: cost_dup[min(max(a, 0), n_art - 1)] if 0 <= a < n_art else 0.0
    for w in range(width):
        a = lo[0] + w
        D[0, w] = wdev * (a - ideal[0]) ** 2
    for t in range(1, n_out):
        for w in range(width):
            a = lo[t] + w
            best, arg = INF, 0
            for step, extra in ((1, 0.0), (2, cs(a - 1)), (0, cdp(a))):
                pa = a - step; pw = pa - lo[t - 1]
                if 0 <= pw < width and D[t - 1, pw] < INF:
                    c = D[t - 1, pw] + extra
                    if c < best: best, arg = c, pw
            if best < INF:
                D[t, w] = best + wdev * (a - ideal[t]) ** 2; B[t, w] = arg
    w = int(np.argmin(D[-1])); out = [lo[-1] + w]
    for t in range(n_out - 1, 0, -1):
        w = B[t, w]; out.append(lo[t - 1] + w)
    return np.array(out[::-1])

def plan(paths):
    """One row map and one column map for all frames, so still parts stay identical."""
    arts = [art_image(p) for p in paths]
    A0, _, (px, c0), (py, r0) = arts[0]
    ny, nx = A0.shape[:2]
    lum = lambda A: A @ np.array([0.3, 0.6, 0.1])
    def lineness(L, axis):
        """Per art row/column: how much it is a thin line (differs from BOTH neighbours), summed."""
        prev = np.abs(L - np.roll(L, 1, axis)); nxt = np.abs(L - np.roll(L, -1, axis))
        return np.minimum(prev, nxt).sum(1 - axis)
    def edge(L, axis):
        return np.abs(np.diff(L, axis=axis)).sum(1 - axis)
    lr = sum(lineness(lum(A[0]), 0) for A in arts); lc = sum(lineness(lum(A[0]), 1) for A in arts)
    er = sum(edge(lum(A[0]), 0) for A in arts); ec = sum(edge(lum(A[0]), 1) for A in arts)
    # skipping a row/column loses it: costly when it is a thin line or carries an edge on both sides;
    # repeating one doubles it: costly when it is a thin line (an outline would become two cells wide)
    sk_r = 2 * lr + np.r_[er, 0] + np.r_[0, er]; dp_r = 4 * lr + np.r_[er, 0]
    sk_c = 2 * lc + np.r_[ec, 0] + np.r_[0, ec]; dp_c = 4 * lc + np.r_[ec, 0]
    ideal_r = ((oy + (np.arange(H) + 0.5) * sy) - r0) / py
    ideal_c = ((ox + (np.arange(W) + 0.5) * s) - c0) / px
    R = plan_axis(H, ideal_r, sk_r, dp_r, ny)
    C = plan_axis(W, ideal_c, sk_c, dp_c, nx)
    return R, C

def grid2(path, R, C):
    A, bg, _, _ = art_image(path)
    R = np.clip(R, 0, A.shape[0] - 1); C = np.clip(C, 0, A.shape[1] - 1)
    return A[R[:, None], C[None, :]], bg[R[:, None], C[None, :]]
