# Measure a decoration's centre hole so process.mjs can put it on the photo.
# Finds the background-coloured region connected to the image centre (the hole),
# fits a circle to the ring's inner edge (ignoring anything poking into the
# hole), and prints the manifest `fit`:
#   cx, cy  hole centre, as a fraction of the image
#   zoom    scale so the hole's inner edge sits just inside the photo's edge
#           (Avatar.tsx draws the photo at 1/1.3 of the decoration box)
# Usage: python scripts/decorations/measure_fit.py raw/<id>.png [more.png ...]
import json
import math
import sys
from collections import deque

from PIL import Image

OVERLAP = 0.97  # hole radius / photo radius: the ring's inner edge overlaps the photo slightly


def measure(path):
    im = Image.open(path).convert('RGB')
    im.thumbnail((512, 512))
    w, h = im.size
    px = im.load()
    bg = px[4, 4]
    black = sum(bg) < 60

    def is_bg(p):
        if black:
            return sum(p) < 90
        return sum(abs(a - b) for a, b in zip(p, bg)) < 120

    # Flood-fill the hole from the centre.
    start = (w // 2, h // 2)
    if not is_bg(px[start]):
        raise SystemExit(f'{path}: centre pixel is not background — art covers the middle')
    seen = {start}
    q = deque([start])
    xs = ys = 0
    while q:
        x, y = q.popleft()
        xs += x
        ys += y
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in seen and is_bg(px[nx, ny]):
                seen.add((nx, ny))
                q.append((nx, ny))
    n = len(seen)
    # An open ring (separate stars, beads…) lets the hole leak to the outside.
    # Then measure straight from the centre: rays stop at the first art pixel,
    # and the ones that escape through a gap are dropped.
    open_ring = n > 0.6 * w * h
    inside = (lambda x, y: is_bg(px[x, y])) if open_ring else (lambda x, y: (x, y) in seen)

    def rays(cx, cy):
        """Edge point of the hole along 360 rays from (cx, cy)."""
        pts = []
        for k in range(360):
            a = math.radians(k)
            r = 0.0
            while True:
                x = int(round(cx + r * math.cos(a)))
                y = int(round(cy + r * math.sin(a)))
                if not (0 <= x < w and 0 <= y < h):
                    r = -1  # escaped through a gap
                    break
                if not inside(x, y):
                    break
                r += 0.5
            if r >= 0:
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a), r))
        if len(pts) < 24:
            raise SystemExit(f'{path}: too few rays hit the ring — nothing frames the centre')
        return pts

    def fit_circle(pts):
        """Least-squares (Kasa) circle through the points."""
        sx = sy = sxx = syy = sxy = sxz = syz = sz = 0.0
        m = len(pts)
        for x, y, _ in pts:
            z = x * x + y * y
            sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y
            sxz += x * z; syz += y * z; sz += z
        # Solve [sxx sxy sx; sxy syy sy; sx sy m] [a b c]^T = [sxz syz sz]^T
        A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, m]]
        B = [sxz, syz, sz]
        for i in range(3):  # Gaussian elimination
            p = max(range(i, 3), key=lambda r: abs(A[r][i]))
            A[i], A[p] = A[p], A[i]
            B[i], B[p] = B[p], B[i]
            for r in range(i + 1, 3):
                f = A[r][i] / A[i][i]
                for c in range(i, 3):
                    A[r][c] -= f * A[i][c]
                B[r] -= f * B[i]
        sol = [0.0, 0.0, 0.0]
        for i in (2, 1, 0):
            sol[i] = (B[i] - sum(A[i][c] * sol[c] for c in range(i + 1, 3))) / A[i][i]
        a, b, c = sol
        fx, fy = a / 2, b / 2
        return fx, fy, math.sqrt(c + fx * fx + fy * fy)

    # The ring's inner edge is the hole's boundary — except where something
    # (a disco ball, a tail) pokes in and cuts rays short. Keep only the longer
    # half of the rays (the ring itself) and fit a circle to those, twice.
    cx, cy = (w / 2, h / 2) if open_ring else (xs / n, ys / n)
    for _ in range(2):
        pts = rays(cx, cy)
        cut = sorted(p[2] for p in pts)[len(pts) // 2]
        cx, cy, R = fit_circle([p for p in pts if p[2] >= cut])

    zoom = (1 / 1.3 / 2) * OVERLAP / (R / w)
    return {'cx': round(cx / w, 3), 'cy': round(cy / h, 3), 'zoom': round(zoom, 3)}


if __name__ == '__main__':
    out = {}
    for p in sys.argv[1:]:
        key = p.replace('\\', '/').split('/')[-1].rsplit('.', 1)[0]
        out[key] = measure(p)
    print(json.dumps(out, indent=1))
