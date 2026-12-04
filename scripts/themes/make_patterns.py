# Draw the design themes' background tiles (assets/patterns/<key>.png, @2x, @3x).
# Transparent PNGs, tiled by components/ScreenWrapper at the theme's opacity.
# Supersampled 4x then downscaled, so edges stay smooth at every density.
# Usage: python scripts/themes/make_patterns.py
import math
import os

from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'patterns')
SS = 4  # supersampling


def canvas(w, h, scale):
    return Image.new('RGBA', (w * scale * SS, h * scale * SS), (0, 0, 0, 0))


def save(img, key, scale):
    w, h = img.size
    img = img.resize((w // SS, h // SS), Image.LANCZOS)
    name = f'{key}.png' if scale == 1 else f'{key}@{scale}x.png'
    img.save(os.path.join(OUT, name), optimize=True)


def u(scale):
    """Logical px -> canvas px."""
    return scale * SS


def pixels(scale):
    # 8-bit: faint CRT scanlines + sparse pixel stars (hard-edged on purpose).
    W = H = 48
    im = canvas(W, H, scale)
    d = ImageDraw.Draw(im)
    k = u(scale)
    for y in range(0, H, 3):
        d.rectangle([0, y * k, W * k, y * k + k * 0.6], fill=(255, 255, 255, 14))
    stars = [(6, 8, (255, 210, 63)), (30, 4, (255, 255, 255)), (40, 26, (255, 79, 154)),
             (14, 34, (120, 220, 255)), (26, 42, (255, 255, 255))]
    for x, y, c in stars:
        p = 2  # one "pixel" = 2pt
        d.rectangle([x * k, y * k, (x + p) * k, (y + p) * k], fill=c + (150,))
        for dx, dy in ((-p, 0), (p, 0), (0, -p), (0, p)):  # plus-shaped twinkle
            d.rectangle([(x + dx) * k, (y + dy) * k, (x + dx + p) * k, (y + dy + p) * k], fill=c + (60,))
    return im


def heart(d, cx, cy, r, fill):
    # Two circles + a triangle.
    d.ellipse([cx - r, cy - r * 0.6, cx, cy + r * 0.4], fill=fill)
    d.ellipse([cx, cy - r * 0.6, cx + r, cy + r * 0.4], fill=fill)
    d.polygon([(cx - r * 0.98, cy), (cx + r * 0.98, cy), (cx, cy + r * 1.1)], fill=fill)


def sparkle(d, cx, cy, r, fill):
    pts = []
    for i in range(8):
        a = math.pi / 4 * i - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.28
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=fill)


def hearts(scale):
    W = H = 72
    im = canvas(W, H, scale)
    d = ImageDraw.Draw(im)
    k = u(scale)
    pink = (240, 107, 171, 90)
    heart(d, 18 * k, 18 * k, 7 * k, pink)
    heart(d, 54 * k, 54 * k, 7 * k, pink)
    sparkle(d, 54 * k, 16 * k, 5 * k, (255, 255, 255, 200))
    sparkle(d, 18 * k, 54 * k, 4 * k, (255, 255, 255, 170))
    d.ellipse([35 * k, 35 * k, 38 * k, 38 * k], fill=(240, 107, 171, 70))
    return im


def halftone(scale):
    # Diagonal dot grid, comic print style.
    W = H = 14
    im = canvas(W, H, scale)
    d = ImageDraw.Draw(im)
    k = u(scale)
    r = 2.2 * k
    ink = (17, 17, 17, 34)
    for cx, cy in ((0, 0), (W, 0), (0, H), (W, H), (W / 2, H / 2)):
        d.ellipse([cx * k - r, cy * k - r, cx * k + r, cy * k + r], fill=ink)
    return im


def benday(scale):
    # Comic-print Ben-Day dots: red on the yellow page reads as orange dots.
    W = H = 12
    im = canvas(W, H, scale)
    d = ImageDraw.Draw(im)
    k = u(scale)
    r = 2.7 * k
    dot = (227, 18, 27, 64)
    for cx, cy in ((0, 0), (W, 0), (0, H), (W, H), (W / 2, H / 2)):
        d.ellipse([cx * k - r, cy * k - r, cx * k + r, cy * k + r], fill=dot)
    return im


def sparkles(scale):
    W = H = 80
    im = canvas(W, H, scale)
    d = ImageDraw.Draw(im)
    k = u(scale)
    sparkle(d, 16 * k, 18 * k, 7 * k, (255, 255, 255, 230))
    sparkle(d, 58 * k, 52 * k, 9 * k, (255, 255, 255, 240))
    sparkle(d, 60 * k, 14 * k, 4 * k, (120, 160, 255, 170))
    sparkle(d, 22 * k, 62 * k, 4 * k, (190, 130, 255, 170))
    for x, y in ((40, 34), (8, 44), (74, 76)):
        d.ellipse([x * k - 1.5 * k, y * k - 1.5 * k, x * k + 1.5 * k, y * k + 1.5 * k], fill=(255, 255, 255, 200))
    return im


def ruled(scale):
    # Exercise-book ruling: one pale-blue line every 28pt.
    W, H = 8, 28
    im = canvas(W, H, scale)
    d = ImageDraw.Draw(im)
    k = u(scale)
    d.rectangle([0, (H - 1) * k, W * k, H * k], fill=(120, 160, 220, 110))
    return im


def deco(scale):
    # Art deco fans: stacked half-rings, offset every other row.
    W, H = 48, 24
    im = canvas(W, H, scale)
    d = ImageDraw.Draw(im)
    k = u(scale)
    gold = (212, 175, 55, 120)
    lw = max(1, int(0.8 * k))
    for cx, cy in ((0, H), (W / 2, H), (W, H), (W / 4, H / 2 + 0.01), (3 * W / 4, H / 2 + 0.01)):
        for r in (12, 8, 4):
            box = [cx * k - r * k, cy * k - r * k, cx * k + r * k, cy * k + r * k]
            d.arc(box, 180, 360, fill=gold, width=lw)
    return im


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for key, fn in (('pixels', pixels), ('hearts', hearts), ('halftone', halftone), ('benday', benday),
                    ('sparkles', sparkles), ('ruled', ruled), ('deco', deco)):
        for scale in (1, 2, 3):  # 1x is the base file Metro and Jest resolve
            save(fn(scale), key, scale)
        print('wrote', key)
