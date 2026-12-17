"""One book-turn frame on the shell grid: the idle (#84) with the moved parts from the video,
colour-matched to the idle palette, then the outline tidied and the chest kept behind the elbow."""
import sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
WINTER = HERE.parent
REPO = WINTER.parent.parent
sys.path.insert(0, str(REPO / "tools" / "frieren-svg")); sys.path.insert(0, str(WINTER)); sys.path.insert(0, str(HERE))
from importlib import import_module
import pix, numpy as np
from PIL import Image
from scipy import ndimage
bf = import_module("book-frames")
from sample import grid, grid2, idle, ROWS as PR, COLS as PC
from sample import P_DIR as P
names = import_module("book-gemini").PICK_NAMES
rest = grid2(P + names[0], PR, PC)[0]
match = bf.matcher(idle, rest)
PAGE = rest[2, 2]
HEAD_LIMIT = 120
CLOSE = 4
WHOLE = True
def slits(cells, near=40, dark=140, widest=2):
    """Background showing through 1-2 cell gaps between two outlines (e.g. under a raised elbow).
    The video's page is near-white, so such gaps read as white lines on a dark site."""
    lum = cells @ np.array([0.3, 0.6, 0.1])
    pale = np.abs(cells - PAGE).sum(-1) <= near
    dk = lum < dark
    out = np.zeros(pale.shape, bool)
    for axis in (0, 1):
        for w in range(1, widest + 1):
            run = pale.copy()
            for k in range(1, w): run &= np.roll(pale, -k, axis)
            before = np.roll(dk, 1, axis); after = np.roll(dk, -w, axis)
            hit = run & before & after
            for k in range(w): out |= np.roll(hit, k, axis)
    # only gaps that open from the outside (the elbow gap, the gap under the hair bun)
    outside = bf.background(cells, PAGE, 24)
    near_out = ndimage.distance_transform_cdt(~outside, metric="chessboard") <= 4
    lab, n = ndimage.label(out, np.ones((3, 3)))
    keep = np.unique(lab[out & near_out]); keep = keep[keep > 0]
    return np.isin(lab, keep)
def clear0(cells): return bf.background(cells, PAGE, 24) | slits(cells)
def build(n):
    cells, clear = grid2(P + names[n-1], PR, PC)
    clear = clear | slits(cells)
    moved_only = bf.moved(cells, rest)
    mask = ndimage.binary_fill_holes(ndimage.binary_closing(moved_only, np.ones((3, 3)), iterations=CLOSE, border_value=0))
    head_moved = int(moved_only[:120].sum())
    if WHOLE and head_moved > HEAD_LIMIT:   # head and body lean: take the whole upper body from the video, so outlines never double
        mask = (~clear) | (idle[..., 3] > 0)
    mask[205:] = False
    # the chest never moves: keep the idle's chest except where the arm really covers it
    chest = np.zeros_like(mask); chest[150:205, :56] = True; chest[150:205, 152:] = True
    coat = (idle[..., 3] > 0) & (idle[..., :3] @ np.array([0.3, 0.6, 0.1]) > 200) & ((idle[..., 0].astype(int) - idle[..., 2]) < 40)
    chest &= ~coat   # wood, its outline and the gaps stay idle; only coat cells there follow the video
    mask &= ~(chest & ~moved_only)
    frame = idle.copy()
    frame[mask, :3] = match(cells[mask])
    frame[mask, 3] = np.where(clear[mask], 0, 255)
    frame[frame[..., 3] == 0] = 0
    frame = bf.clean_edge(frame)
    frame = bf.defringe(frame, PAGE)
    print(f'frame {n}: head cells moved {head_moved}', 'whole' if (WHOLE and head_moved > HEAD_LIMIT) else 'moved-only')
    return chest_behind(tidy(drop_bright_corners(frame))), mask
_ii = idle.astype(int)
CHEST = (_ii[..., 3] > 0) & (((_ii[..., 0] - _ii[..., 1]) >= 50) | (_ii[..., :3] @ np.array([0.3, 0.6, 0.1]) < 35))
CHEST[:140] = False
BODY = _ii[..., 3] > 0; BODY[:140] = False
def chest_behind(frame):
    """Wherever a cell has been cleared but the idle has the chest there, the chest shows through.
    Chest = wood and its red-brown inside (R-G >= 50) or its near-black outline; the coat and its
    purple-grey outline (R-G <= 42) are not chest, so a vacated sleeve outline stays clear."""
    i = idle.astype(int)
    lum = i[..., :3] @ np.array([0.3, 0.6, 0.1])
    chest = CHEST
    hole = (frame[..., 3] == 0) & chest
    out = frame.copy(); out[hole] = idle[hole]
    # a clear gap wedged between the body and the chest in one row: the chest goes on behind the arm,
    # so fill it with the chest's inside colour from that row
    inside = chest & (lum >= 35)
    for y in range(140, out.shape[0]):
        solid = out[y, :, 3] > 0
        x = 0
        while x < out.shape[1]:
            if solid[x]: x += 1; continue
            x1 = x
            while x1 < out.shape[1] and not solid[x1]: x1 += 1
            if 0 < x and x1 < out.shape[1] and x1 - x <= 3:
                for side, step in ((x1, 1), (x - 1, -1)):
                    k = side; n = 0
                    while 0 <= k < out.shape[1] and n < 3 and not inside[y, k]: k += step; n += 1
                    if 0 <= k < out.shape[1] and inside[y, k]:
                        out[y, x:x1] = idle[y, k]; break
                else:   # no chest inside near: the chest's dark rim runs on behind the arm
                    for side in (x1, x - 1):
                        if CHEST[y, side] or (lum[y, side] < 100 and (out[y, side, :3] @ np.array([0.3, 0.6, 0.1])) < 100 and CHEST[y, max(side - 3, 0):side + 4].any()):
                            out[y, x:x1] = out[y, side]; break
            x = x1
    # a tiny clear pocket shut in on every side (below the hair) is a gap in front of the chest, not air
    lab, n = ndimage.label(out[..., 3] == 0)
    edge_labels = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]]).tolist())
    for k in range(1, n + 1):
        if k in edge_labels: continue
        cells = np.argwhere(lab == k)
        if len(cells) > 6 or cells[:, 0].min() < 140: continue
        for _ in range(len(cells)):   # fill from the neighbours: chest colour first, else the darkest
            for y, x in cells:
                if out[y, x, 3]: continue
                nb = [out[q] for q in ((y + 1, x), (y - 1, x), (y, x - 1), (y, x + 1)) if out[q][3]]
                if not nb: continue
                chestc = [c for c in nb if int(c[0]) - int(c[1]) >= 50]
                out[y, x] = min(chestc or nb, key=lambda c: int(c[:3] @ np.array([3, 6, 1])))
    # a leftover page-pale cell sitting inside the dark chest gap takes the chest colour around it
    o = out.astype(int); L = o[..., :3] @ np.array([0.3, 0.6, 0.1])
    filled = (frame[..., 3] == 0) & (out[..., 3] > 0)
    dark_chest = (o[..., 3] > 0) & ((o[..., 0] - o[..., 1]) >= 50) & (L < 120)
    near = ndimage.binary_dilation(filled) & ~filled & ~CHEST
    for y, x in np.argwhere(near & (L > 120) & ~dark_chest):
        nb = [(y + 1, x), (y - 1, x), (y, x - 1), (y, x + 1)]
        dk = [q for q in nb if o[q][3] and L[q] < 100]
        if len(dk) >= 3:
            ch = [q for q in dk if dark_chest[q]] or dk
            out[y, x] = out[min(ch, key=lambda q: L[q])]
    return out
def tidy(frame):
    """Page-white cells the samplers leave on the outline:
    a white cap whose inner neighbour is clearly darker, and short white runs
    wedged between two dark outlines that open onto the outside."""
    out = frame.copy()
    for _ in range(2):
        solid = out[..., 3] > 0
        lum = out[..., :3] @ np.array([0.3, 0.6, 0.1])
        drop = np.zeros_like(solid)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            outside = ~np.roll(solid, (dy, dx), (0, 1))
            inner = np.roll(lum, (-dy, -dx), (0, 1)); inner_solid = np.roll(solid, (-dy, -dx), (0, 1))
            drop |= solid & outside & inner_solid & (lum > 235) & (lum - inner > 30)
        pale = solid & (lum > 225); dark = solid & (lum < 120)
        for axis in (0, 1):
            for w in (1, 2, 3):
                run = pale.copy()
                for k in range(1, w): run &= np.roll(pale, -k, axis)
                hit = run & np.roll(dark, 1, axis) & np.roll(dark, -w, axis)
                if w == 3: hit &= BODY   # wide slits: only over the idle body below the hair (the chest then shows through)
                cells = np.zeros_like(hit)
                for k in range(w): cells |= np.roll(hit, k, axis)
                lab, n = ndimage.label(cells | (pale & ndimage.binary_dilation(cells)))
                opens = ndimage.binary_dilation(~solid, iterations=3) & (lab > 0)
                keep = np.unique(lab[opens]); keep = keep[keep > 0]
                drop |= np.isin(lab, keep) & pale
        out[drop] = 0
    # a lone pale cell left at the mouth of a cleared slit: only clear space and dark outline around it
    solid = out[..., 3] > 0; lum = out[..., :3] @ np.array([0.3, 0.6, 0.1])
    nb = [(np.roll(solid, k, a), np.roll(lum, k, a)) for a in (0, 1) for k in (1, -1)]
    lone = solid & (lum > 200) & ~np.roll(solid, 1, 0)
    for ns, nl in nb: lone &= ~ns | (nl < 120)
    lone[:140] = False
    out[lone] = 0
    return out
def drop_bright_corners(frame):
    """A lone near-white cell on the outline, brighter than every solid neighbour (page left over at a corner)."""
    solid = frame[..., 3] > 0
    lum = frame[..., :3] @ np.array([0.3, 0.6, 0.1])
    out = frame.copy()
    for y, x in np.argwhere(solid):
        if y < 1 or x < 1 or y >= frame.shape[0]-1 or x >= frame.shape[1]-1: continue
        nb = [(y-1, x), (y+1, x), (y, x-1), (y, x+1)]
        sol = [q for q in nb if solid[q]]
        if len(sol) <= 2 and len(sol) < 4 and lum[y, x] > 225 and all(lum[y, x] - lum[q] > 15 for q in sol):
            out[y, x] = 0
    return out
