# Draws the seaweed hanging on the kraken's sea cave (src/render3d/seacave.js): a few wavy brown-green fronds on
# transparency, src/assets/3d/tex/seacave-kelp.webp. Usage: python3 scripts/3d/kelp-texture.py (numpy, Pillow)
import numpy as np
from PIL import Image

W, H = 128, 256
img = np.zeros((H, W, 4), np.float32)
rng = np.random.default_rng(5)
ys = np.arange(H)
for f in range(7):
    x0 = rng.uniform(16, W - 16)
    width = rng.uniform(5, 11)
    length = rng.uniform(0.6, 1.0) * H
    phase, amp, freq = rng.uniform(0, 6.3), rng.uniform(3, 9), rng.uniform(0.02, 0.04)
    base = np.array([0.16, 0.2, 0.06]) * rng.uniform(0.7, 1.3)
    for y in range(int(length)):
        t = y / length
        cx = x0 + amp * np.sin(phase + y * freq) * t
        w = width * (0.35 + 0.65 * np.sin(np.pi * min(1, t * 1.15 + 0.1)))  # narrow at the top, wider, a tip
        xs = np.arange(W)
        d = np.abs(xs - cx) / max(w, 0.5)
        m = d < 1
        shade = (0.75 + 0.35 * (1 - d)) * (1 - 0.35 * t)
        rib = np.exp(-(d / 0.18) ** 2) * 0.15
        for c in range(3):
            img[y, m, c] = (base[c] * (shade + rib))[m]
        img[y, m, 3] = np.clip(1.6 * (1 - d[m] ** 4), 0, 1)
rgb = np.clip(img[..., :3], 0, 1) ** (1 / 2.2)
Image.fromarray(np.concatenate([rgb * 255, img[..., 3:] * 255], -1).astype(np.uint8), 'RGBA').save('src/assets/3d/tex/seacave-kelp.webp', quality=90)
print('kelp done')
