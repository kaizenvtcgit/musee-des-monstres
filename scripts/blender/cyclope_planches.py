"""Assemble les images rendues par cyclope_jeu.py en fichiers du jeu.
python3 cyclope_planches.py <dossier de rendu cyclope> <dossier mouton> <dossier abri> <racine du jeu>
- src/assets/anims/<id>-<walk|idle>-d<k>.png : bandes horizontales d'images de 256 px ;
- src/assets/sprites/<id>-d<k>.png : première image d'attente ;
- src/assets/buildings/prop-shelterCyclope.png ;
- src/assets/abri-cyclope/<clip>.png : le cyclope dans le lit, grilles d'images découpées
  autour de ce qui bouge (même découpe pour tous les clips) ; met à jour src/render/cyclope.js."""
import sys, os, re, json, glob, shutil
from PIL import Image

CY, MO, AB, GAME = sys.argv[1:5]
A = f'{GAME}/src/assets'
os.makedirs(f'{A}/abri-cyclope', exist_ok=True)

for src, ident in ((CY, 'cyclope'), (MO, 'mouton')):
    for kind in ('walk', 'idle'):
        for d in range(8):
            frames = sorted(glob.glob(f'{src}/tmp/{ident}-{kind}-d{d}-*.png'))
            if not frames: continue
            strip = Image.new('RGBA', (256 * len(frames), 256))
            for i, f in enumerate(frames): strip.paste(Image.open(f), (256 * i, 0))
            strip.save(f'{A}/anims/{ident}-{kind}-d{d}.png', optimize=True)
            if kind == 'idle' and ident == 'cyclope':
                Image.open(frames[0]).save(f'{A}/sprites/{ident}-d{d}.png', optimize=True)

shutil.copy(f'{AB}/abri.png', f'{A}/buildings/prop-shelterCyclope.png')

meta = json.load(open(f'{AB}/abri.json'))
clips = {}
box = None
for name, n in meta['frames'].items():
    files = [f'{AB}/tmp/abri-{name}-{i:03d}.png' for i in range(n)]
    clips[name] = files
    for f in files:
        b = Image.open(f).getbbox()
        if b: box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
box = box or (0, 0, 2, 2)  # rien de visible
x0, y0, x1, y1 = box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1
fw, fh = x1 - x0, y1 - y0
COLS = max(1, min(8, 4096 // fw))
for name, files in clips.items():
    rows = (len(files) + COLS - 1) // COLS
    sheet = Image.new('RGBA', (fw * min(COLS, len(files)), fh * rows))
    for i, f in enumerate(files):
        sheet.paste(Image.open(f).crop((x0, y0, x1, y1)), (fw * (i % COLS), fh * (i // COLS)))
    sheet.save(f'{A}/abri-cyclope/{name}.png', optimize=True)

js = f'{GAME}/src/render/cyclope.js'
s = open(js).read()
s = re.sub(r"frame: \{ w: \d+, h: \d+ \}", f"frame: {{ w: {fw}, h: {fh} }}", s)
s = re.sub(r"crop: \{ x: \d+, y: \d+ \}", f"crop: {{ x: {x0}, y: {y0} }}", s)
cl = ', '.join(f"{n}: {{ frames: {meta['frames'][n]}, fps: {meta['fps'][n]} }}" for n in meta['frames'])
s = re.sub(r"clips: \{.*\},\n", f"clips: {{ {cl} }},\n", s, count=1)
open(js, 'w').write(s)
print('découpe', (x0, y0, fw, fh), {n: len(f) for n, f in clips.items()})
