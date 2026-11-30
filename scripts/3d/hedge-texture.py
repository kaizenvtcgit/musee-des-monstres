# Makes the clipped hedge of the minotaur's labyrinth (src/render3d/labyrinth3d.js) from photos of real leaves
# (ambientCG LeafSet022 and LeafSet024, CC0: oval laurel-like leaves and rounder beech-like ones, each with its colour,
# transparency and relief): thousands of them, turned and tilted every way, piled up in depth like the outside of a
# dense hedge, the gaps between them dark. Writes into src/assets/3d/tex/:
#   maze-hedge.webp (colour), maze-hedge-n.webp (relief, normal map), maze-hedge-r.webp (R ambient occlusion,
#   G roughness), all seamless, 1024 px; and maze-hedge-sprig.webp, a twig of the same leaves (with transparency)
#   that the game scatters over the hedge.
# Usage: python3 scripts/3d/hedge-texture.py   (needs numpy and Pillow; the leaf sets downloaded once into
# models/textures/, see LEAFSETS below)
import os
import urllib.request
import zipfile
import numpy as np
from PIL import Image

TEX = 'models/textures'
OUT = 'src/assets/3d/tex/maze-hedge'
LEAFSETS = {'LeafSet022': (3, 2), 'LeafSet024': (3, 3)}  # atlas: columns x rows of leaves

# ---- the leaves: each cut out of its atlas, colour + opacity + normal, the leaf pointing up (+y in the picture)
def download(lid):
    d = f'{TEX}/{lid}'
    if os.path.exists(f'{d}/{lid}_1K-PNG_Color.png'):
        return
    os.makedirs(d, exist_ok=True)
    z = f'{d}/{lid}.zip'
    urllib.request.urlretrieve(f'https://ambientcg.com/get?file={lid}_1K-PNG.zip', z)
    zipfile.ZipFile(z).extractall(d)

leaves = []
for lid, (cols, rows) in LEAFSETS.items():
    download(lid)
    base = f'{TEX}/{lid}/{lid}_1K-PNG_'
    col = np.asarray(Image.open(base + 'Color.png').convert('RGB'), np.float32) / 255
    alpha = np.asarray(Image.open(base + 'Opacity.png').convert('L'), np.float32) / 255
    nor = np.asarray(Image.open(base + 'NormalGL.png').convert('RGB'), np.float32) / 255 * 2 - 1
    H, W = alpha.shape
    for r in range(rows):
        for c in range(cols):
            ys, xs = slice(r * H // rows, (r + 1) * H // rows), slice(c * W // cols, (c + 1) * W // cols)
            a = alpha[ys, xs]
            yy, xx = np.nonzero(a > 0.5)
            if len(yy) < 100:
                continue
            y0, y1, x0, x1 = yy.min(), yy.max() + 1, xx.min(), xx.max() + 1
            leaves.append({
                'col': col[ys, xs][y0:y1, x0:x1], 'a': a[y0:y1, x0:x1], 'n': nor[ys, xs][y0:y1, x0:x1],
                'round': lid == 'LeafSet024',
            })
print(len(leaves), 'leaves')

# which leaf: two in three the rounder ones (the oval ones are often a little yellowed)
def pick(r):
    group = [l for l in leaves if l['round'] == (r.random() < 0.67)]
    return group[r.integers(len(group))]

def place_leaf(leaf, size, angle):
    """The leaf `size` px long, turned by `angle` (degrees): its colour, opacity and normal (turned with it)."""
    h, w = leaf['a'].shape
    k = size / max(h, w)
    sz = (max(2, int(w * k)), max(2, int(h * k)))
    def img(arr, mode):
        return Image.fromarray(arr, mode).resize(sz, Image.BILINEAR).rotate(angle, Image.BILINEAR, expand=True)
    c = (np.asarray(img((leaf['col'] * 255).astype(np.uint8), 'RGB'), np.float32) / 255) ** 2.2  # (linear)
    a = np.asarray(img((leaf['a'] * 255).astype(np.uint8), 'L'), np.float32) / 255
    n = np.asarray(img(((leaf['n'] * 0.5 + 0.5) * 255).astype(np.uint8), 'RGB'), np.float32) / 255 * 2 - 1
    # turn the normals' x, y as the picture was turned (counter-clockwise on screen, y down in the picture)
    t = np.radians(angle)
    nx, ny = n[..., 0], n[..., 1]
    n = np.stack([nx * np.cos(t) - ny * np.sin(t), nx * np.sin(t) + ny * np.cos(t), n[..., 2]], -1)
    return c, a, n

# ---- the hedge: leaves piled from the inside out, each where it is above the ones already there
N = 1024
rng = np.random.default_rng(7)
height = np.full((N, N), -1.0, np.float32)
colour = np.zeros((N, N, 3), np.float32)
colour[:] = (0.018, 0.03, 0.012)  # the dark inside of the hedge
normal = np.zeros((N, N, 3), np.float32)
normal[..., 2] = 1
count = 6500
for i, d in enumerate(np.sort(rng.random(count))):
    leaf = pick(rng)
    size = rng.uniform(46, 70) * (0.85 + 0.25 * d) * (0.85 if leaf['round'] else 1)
    c, a, n = place_leaf(leaf, size, rng.uniform(0, 360))
    h, w = a.shape
    cx, cy = rng.integers(N, size=2)
    iy = (np.arange(h) + cy) % N
    ix = (np.arange(w) + cx) % N
    region = np.ix_(iy, ix)
    # a leaf tilted toward its tip a little: higher at one end (its relief shows it)
    tilt = np.linspace(-1, 1, h)[:, None] * rng.uniform(-0.04, 0.04)
    hh = d + np.broadcast_to(tilt, a.shape)
    put = (a > 0.5) & (hh > height[region])
    if not put.any():
        continue
    cur = height[region]; cur[put] = hh[put]; height[region] = cur
    # its colour: the photo, darker deeper in the hedge, each leaf a little lighter, darker, yellower or bluer
    shade = (0.2 + 0.9 * d ** 1.5) * rng.uniform(0.8, 1.2)
    tint = np.array([rng.uniform(0.85, 1.08), 1.0, rng.uniform(0.75, 1.0)])
    leafc = c * shade * tint * np.array([0.72, 0.9, 0.62])  # (toward the darker green of a clipped hedge)
    cc = colour[region]; cc[put] = leafc[put]; colour[region] = cc
    nn = normal[region]; nn[put] = n[put]; normal[region] = nn

# the gaps' depth: darker toward the inside (ambient occlusion), from how far the nearest leaf is above
depth = np.clip(height, 0, 1)
ao = np.clip(0.25 + 0.85 * depth, 0, 1)
ao[height < 0] = 0.15
# clumps: some patches of the hedge a little lighter or darker (seamless: whole waves across the tile)
yy, xx = np.mgrid[0:N, 0:N] / N * 2 * np.pi
clump = np.zeros((N, N))
for _ in range(6):
    kx, ky = rng.integers(1, 4, 2)
    clump += np.sin(kx * xx + ky * yy + rng.uniform(0, 6.3))
colour *= (1 + 0.1 * clump / 3)[..., None]
# the relief: each leaf's own (from its photo) and the steps between leaves (from the heights, seamless)
hgt = np.where(height < 0, -0.3, height).astype(np.float32)
hx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
hy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
s = 5.0
nmap = normal.copy()
nmap[..., 0] += -hx * s
nmap[..., 1] += hy * s
nmap /= np.linalg.norm(nmap, axis=-1, keepdims=True)
rough = np.where(height < 0, 0.95, 0.72)  # (leaves a little glossy, not mirrors)

srgb = np.clip(colour, 0, 1) ** (1 / 2.2)
Image.fromarray((srgb * 255).astype(np.uint8)).save(f'{OUT}.webp', quality=88)
Image.fromarray(((nmap * 0.5 + 0.5) * 255).astype(np.uint8)).save(f'{OUT}-n.webp', quality=90)
Image.fromarray(np.stack([ao * 255, rough * 255, np.zeros_like(ao)], -1).astype(np.uint8)).save(f'{OUT}-r.webp', quality=90)
print('hedge done')

# ---- a sprig: leaves along a few twigs, on transparency, for the tufts sticking out of the hedge
S = 256
spr = np.zeros((S, S, 4), np.float32)
sh = np.full((S, S), -1.0, np.float32)
rng2 = np.random.default_rng(11)
for k in range(40):
    t = rng2.random()
    twig = rng2.uniform(-0.8, 0.8)
    cx = S / 2 + np.sin(twig) * t * S * 0.4
    cy = S * 0.92 - np.cos(twig) * t * S * 0.75
    leaf = pick(rng2)
    c, a, n = place_leaf(leaf, (42 - 14 * t) * rng2.uniform(0.85, 1.15), np.degrees(-twig) + rng2.uniform(-70, 70))
    h, w = a.shape
    x0, y0 = int(cx - w / 2), int(cy - h / 2)
    if x0 < 0 or y0 < 0 or x0 + w > S or y0 + h > S:
        continue
    reg = (slice(y0, y0 + h), slice(x0, x0 + w))
    d = k / 40
    put = (a > 0.5) & (d > sh[reg])
    cur = sh[reg]; cur[put] = d; sh[reg] = cur
    leafc = c * (0.6 + 0.5 * t) * np.array([0.72, 0.9, 0.62])
    cc = spr[reg]
    for ch in range(3):
        x = cc[..., ch]; x[put] = leafc[..., ch][put]; cc[..., ch] = x
    al = cc[..., 3]; al[put] = 1; cc[..., 3] = al
    spr[reg] = cc
rgb = np.clip(spr[..., :3], 0, 1) ** (1 / 2.2)
Image.fromarray(np.concatenate([rgb * 255, spr[..., 3:] * 255], -1).astype(np.uint8), 'RGBA').save(f'{OUT}-sprig.webp', quality=90)
print('sprig done')
