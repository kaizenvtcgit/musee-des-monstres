"""Assemble les images rendues par cerbere_jeu.py en fichiers du jeu.
python3 cerbere_planches.py <dossier de rendu> <racine du jeu>
- src/assets/anims/cerbere-<clip>-d<k>.png : bandes horizontales d'images de 256 px
  (walk, idle, secouche, couche, sereleve) ;
- src/assets/sprites/cerbere-d<k>.png : première image d'attente."""
import sys, glob
from PIL import Image

SRC, GAME = sys.argv[1:3]
A = f'{GAME}/src/assets'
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
