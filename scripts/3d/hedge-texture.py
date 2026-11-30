# Draws the clipped boxwood hedge of the minotaur's labyrinth (src/render3d/labyrinth3d.js): a seamless 1024 px
# texture of small overlapping leaves, its relief and its roughness, into src/assets/3d/tex/maze-hedge*.webp
# (colour, -n normal map, -r: R ambient occlusion, G roughness). No photo of a hedge is free to use, so it is made here.
# Usage: python3 scripts/3d/hedge-texture.py   (needs numpy and Pillow)
import numpy as np
from PIL import Image

N = 1024
rng = np.random.default_rng(7)
height = np.zeros((N, N), np.float32)
col = np.zeros((N, N, 3), np.float32)
col[:] = (0.05, 0.075, 0.035)  # the dark inside of the hedge, between the leaves

leaves = 14000
depth = np.sort(rng.random(leaves))  # drawn from the deepest to the outermost
for d in depth:
    cx, cy = rng.random(2) * N
    length = rng.uniform(18, 30) * (0.8 + 0.3 * d)
    a, b = length / 2, length * rng.uniform(0.2, 0.27)
    ang = rng.uniform(0, np.pi)
    r = int(a) + 2
    ys, xs = np.mgrid[-r:r + 1, -r:r + 1].astype(np.float32)
    ox, oy = cx - int(cx), cy - int(cy)
    xs -= ox; ys -= oy
    u = xs * np.cos(ang) + ys * np.sin(ang)
    v = -xs * np.sin(ang) + ys * np.cos(ang)
    # a leaf a little pointed at its tip
    w = b * np.sqrt(np.clip(1 - (u / a) ** 2, 0, 1)) * (1 - 0.25 * np.clip(u / a, 0, 1))
    inside = np.abs(v) < w
    if not inside.any():
        continue
    dome = np.sqrt(np.clip(1 - (u / a) ** 2 - (v / (b + 1e-3)) ** 2, 0, 1))
    h = d * 0.75 + 0.25 * dome
    iy = (np.arange(-r, r + 1) + int(cy)) % N
    ix = (np.arange(-r, r + 1) + int(cx)) % N
    region = np.ix_(iy, ix)
    cur = height[region]
    put = inside & (h > cur)
    if not put.any():
        continue
    cur[put] = h[put]
    height[region] = cur
    # boxwood greens: deeper leaves darker, a few yellower or bluer, the midrib a little lighter
    base = np.array([0.085, 0.2, 0.05]) * rng.uniform(0.75, 1.2)
    base += np.array([0.03, 0.02, -0.01]) * rng.uniform(-1, 1)
    shade = 0.45 + 0.65 * d
    leafc = base * shade
    rib = np.exp(-(v / (0.18 * b + 0.5)) ** 2) * 0.12
    c = col[region]
    for k in range(3):
        ck = c[..., k]
        ck[put] = (leafc[k] * (1 + rib + 0.15 * (dome - 0.5)))[put]
        c[..., k] = ck
    col[region] = c

# relief: a normal map from the heights (seamless differences), ambient occlusion from the depth
hx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5
hy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.5
s = 6.0
nx, ny, nz = -hx * s, hy * s, np.ones_like(height)
ln = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
normal = np.stack([nx / ln, ny / ln, nz / ln], -1) * 0.5 + 0.5
ao = np.clip(0.35 + 0.75 * height, 0, 1)
rough = np.where(height > 0.05, 0.7, 0.95)

# clumps: some patches of the hedge a little lighter or darker (seamless: sums of whole waves across the tile)
yy, xx = np.mgrid[0:N, 0:N] / N * 2 * np.pi
clump = np.zeros((N, N))
for _ in range(6):
    kx, ky = rng.integers(1, 4, 2)
    clump += np.sin(kx * xx + ky * yy + rng.uniform(0, 6.3))
col *= (1 + 0.08 * clump / 3)[..., None]
srgb = np.clip(col, 0, 1) ** (1 / 2.2)
out = 'src/assets/3d/tex/maze-hedge'
Image.fromarray((srgb * 255).astype(np.uint8)).save(f'{out}.webp', quality=85)
Image.fromarray((normal * 255).astype(np.uint8)).save(f'{out}-n.webp', quality=88)
Image.fromarray(np.stack([ao * 255, rough * 255, np.zeros_like(ao)], -1).astype(np.uint8)).save(f'{out}-r.webp', quality=88)
print('done')

# A sprig of boxwood (src/assets/3d/tex/maze-sprig.webp, with transparency): a tuft of leaves the game scatters
# over the hedge, sticking out of it, so that its surface is not flat.
S = 256
spr = np.zeros((S, S, 4), np.float32)
sh = np.full((S, S), -1.0, np.float32)
rng2 = np.random.default_rng(11)
for k in range(90):
    # leaves along a few twigs from the bottom middle, smaller at their tips
    t = rng2.random()
    twig = rng2.uniform(-0.9, 0.9)
    cx = S / 2 + np.sin(twig) * t * S * 0.42 + rng2.normal(0, 6)
    cy = S * 0.95 - np.cos(twig) * t * S * 0.8 + rng2.normal(0, 6)
    length = (30 - 12 * t) * rng2.uniform(0.85, 1.15)
    a, b = length / 2, length * 0.28
    ang = twig + rng2.uniform(-1.2, 1.2) + np.pi / 2
    r = int(a) + 2
    ys, xs = np.mgrid[-r:r + 1, -r:r + 1].astype(np.float32)
    u = xs * np.cos(ang) + ys * np.sin(ang)
    v = -xs * np.sin(ang) + ys * np.cos(ang)
    w = b * np.sqrt(np.clip(1 - (u / a) ** 2, 0, 1)) * (1 - 0.25 * np.clip(u / a, 0, 1))
    inside = np.abs(v) < w
    x0, y0 = int(cx) - r, int(cy) - r
    if x0 < 0 or y0 < 0 or x0 + 2 * r + 1 > S or y0 + 2 * r + 1 > S:
        continue
    reg = (slice(y0, y0 + 2 * r + 1), slice(x0, x0 + 2 * r + 1))
    d = k / 90
    put = inside & (d > sh[reg])
    cur = sh[reg]; cur[put] = d; sh[reg] = cur
    base = np.array([0.09, 0.21, 0.05]) * rng2.uniform(0.8, 1.25) * (0.7 + 0.5 * t)
    dome = np.sqrt(np.clip(1 - (u / a) ** 2 - (v / (b + 1e-3)) ** 2, 0, 1))
    c = spr[reg]
    for ch in range(3):
        cc = c[..., ch]; cc[put] = (base[ch] * (0.85 + 0.3 * dome))[put]; c[..., ch] = cc
    al = c[..., 3]; al[put] = 1; c[..., 3] = al
    spr[reg] = c
rgb = np.clip(spr[..., :3], 0, 1) ** (1 / 2.2)
Image.fromarray(np.concatenate([rgb * 255, spr[..., 3:] * 255], -1).astype(np.uint8), 'RGBA').save(f'{out}-sprig.webp', quality=90, lossless=False)
print('sprig done')
