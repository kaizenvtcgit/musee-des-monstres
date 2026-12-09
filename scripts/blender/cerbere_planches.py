"""Assemble les images rendues par cerbere_jeu.py et abri_cerbere_jeu.py en fichiers du jeu.
python3 cerbere_planches.py <dossier de rendu du cerbère|-> <dossier de rendu de la niche|-> <racine du jeu>
- src/assets/anims/cerbere-<clip>-d<k>.png : bandes horizontales d'images de 256 px
  (walk, idle, secouche, couche, sereleve) ;
- src/assets/sprites/cerbere-d<k>.png : première image d'attente ;
- src/assets/buildings/prop-shelterCerbere.png : la niche ;
- src/assets/niche-cerbere/<clip>.png : le cerbère dans la niche, grilles d'images découpées
  autour de ce qui bouge (même découpe pour tous les clips) ; met à jour src/render/cerbere.js."""
import sys, os, re, json, glob, shutil
from PIL import Image

SRC, NICHE, GAME = sys.argv[1:4]
A = f'{GAME}/src/assets'
if SRC != '-':
    for clip in ('walk', 'idle', 'secouche', 'couche', 'sereleve'):
        for d in range(8):
            frames = sorted(glob.glob(f'{SRC}/tmp/cerbere-{clip}-d{d}-*.png'))
            if not frames: continue
            strip = Image.new('RGBA', (256 * len(frames), 256))
            for i, f in enumerate(frames): strip.paste(Image.open(f), (256 * i, 0))
            strip.save(f'{A}/anims/cerbere-{clip}-d{d}.png', optimize=True)
            if clip == 'idle':
                Image.open(frames[0]).save(f'{A}/sprites/cerbere-d{d}.png', optimize=True)
            print(clip, d, len(frames))

if NICHE != '-':
    os.makedirs(f'{A}/niche-cerbere', exist_ok=True)
    Image.open(f'{NICHE}/niche.png').save(f'{A}/buildings/prop-shelterCerbere.png', optimize=True)
    meta = json.load(open(f'{NICHE}/niche.json'))
    clips, box = {}, None
    for name, n in meta['frames'].items():
        files = [f'{NICHE}/tmp/niche-{name}-{i:03d}.png' for i in range(n)]
        clips[name] = files
        for f in files:
            b = Image.open(f).getbbox()
            if b: box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    x0, y0, x1, y1 = box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1
    fw, fh = x1 - x0, y1 - y0
    COLS = max(1, min(8, 4096 // fw))
    for name, files in clips.items():
        rows = (len(files) + COLS - 1) // COLS
        sheet = Image.new('RGBA', (fw * min(COLS, len(files)), fh * rows))
        for i, f in enumerate(files):
            sheet.paste(Image.open(f).crop((x0, y0, x1, y1)), (fw * (i % COLS), fh * (i // COLS)))
        sheet.save(f'{A}/niche-cerbere/{name}.png', optimize=True)
    js = f'{GAME}/src/render/cerbere.js'
    s = open(js).read()
    s = re.sub(r"frame: \{ w: \d+, h: \d+ \}", f"frame: {{ w: {fw}, h: {fh} }}", s)
    s = re.sub(r"crop: \{ x: \d+, y: \d+ \}", f"crop: {{ x: {x0}, y: {y0} }}", s)
    cl = ', '.join(f"{n}: {{ frames: {meta['frames'][n]}, fps: {meta['fps'][n]} }}" for n in meta['frames'])
    s = re.sub(r"clips: \{.*\},\n", f"clips: {{ {cl} }},\n", s, count=1)
    open(js, 'w').write(s)
    print('découpe', (x0, y0, fw, fh), {n: len(f) for n, f in clips.items()})
