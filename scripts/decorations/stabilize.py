# Lock an animated decoration's ring in place. AI video sometimes zooms or
# drifts the whole frame mid-loop even when told the camera is locked — the
# photo then pokes out of the ring (the "not centred" bug). This measures the
# ring's inner circle in every frame and moves/scales that frame back onto
# frame 0's circle, so only the art's own motion (a frog's bounce) remains.
# Usage: python stabilize.py out/decorations/<id>.webp   (rewrites in place)
import math
import sys

from PIL import Image, ImageSequence


def ring(frame):
    """Inner circle of the ring: fit to where rays from the centre first hit art."""
    a = frame.getchannel('A')
    w, h = a.size
    px = a.load()
    cx, cy = w / 2, h / 2
    pts = []
    for k in range(180):
        ang = 2 * math.pi * k / 180
        r = 0.0
        hit = False
        while r < w:
            x = int(round(cx + r * math.cos(ang)))
            y = int(round(cy + r * math.sin(ang)))
            if not (0 <= x < w and 0 <= y < h):
                break
            if px[x, y] > 128:
                hit = True
                break
            r += 0.5
        if hit:
            pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang), r))
    if len(pts) < 30:
        return None
    pts.sort(key=lambda p: p[2])
    pts = pts[len(pts) // 3:]  # ignore the shortest rays (things poking into the hole)
    # Least-squares circle (Kasa).
    n = len(pts)
    sx = sum(p[0] for p in pts); sy = sum(p[1] for p in pts)
    sxx = sum(p[0] ** 2 for p in pts); syy = sum(p[1] ** 2 for p in pts); sxy = sum(p[0] * p[1] for p in pts)
    sz = [p[0] ** 2 + p[1] ** 2 for p in pts]
    sxz = sum(p[0] * z for p, z in zip(pts, sz)); syz = sum(p[1] * z for p, z in zip(pts, sz)); szz = sum(sz)
    A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]]
    B = [sxz, syz, szz]
    for i in range(3):
        piv = max(range(i, 3), key=lambda r_: abs(A[r_][i]))
        A[i], A[piv] = A[piv], A[i]
        B[i], B[piv] = B[piv], B[i]
        for r_ in range(i + 1, 3):
            f = A[r_][i] / A[i][i]
            for c in range(i, 3):
                A[r_][c] -= f * A[i][c]
            B[r_] -= f * B[i]
    sol = [0.0, 0.0, 0.0]
    for i in (2, 1, 0):
        sol[i] = (B[i] - sum(A[i][c] * sol[c] for c in range(i + 1, 3))) / A[i][i]
    fx, fy = sol[0] / 2, sol[1] / 2
    return fx, fy, math.sqrt(sol[2] + fx * fx + fy * fy)


def main(path):
    im = Image.open(path)
    durations, frames = [], []
    for f in ImageSequence.Iterator(im):
        durations.append(f.info.get('duration', 66))
        frames.append(f.convert('RGBA').copy())
    ref = ring(frames[0])
    if not ref:
        print(f'{path}: could not find the ring — left as is')
        return
    x0, y0, r0 = ref
    w = frames[0].size[0]
    fixed = []
    moved = 0
    for f in frames:
        m = ring(f)
        if not m:
            fixed.append(f)
            continue
        xk, yk, rk = m
        s = r0 / rk
        if math.hypot(xk - x0, yk - y0) / w < 0.004 and abs(s - 1) < 0.01:
            fixed.append(f)  # already in place — don't resample
            continue
        # Output pixel p comes from source (p - ref_centre) / s + this frame's centre.
        coeffs = (1 / s, 0, xk - x0 / s, 0, 1 / s, yk - y0 / s)
        fixed.append(f.transform(f.size, Image.AFFINE, coeffs, resample=Image.BICUBIC))
        moved += 1
    fixed[0].save(path, save_all=True, append_images=fixed[1:], duration=durations, loop=0,
                  lossless=False, quality=70, method=4)
    print(f'{path}: re-centred {moved}/{len(frames)} frames')


if __name__ == '__main__':
    main(sys.argv[1])
