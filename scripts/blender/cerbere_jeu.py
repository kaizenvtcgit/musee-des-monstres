"""Cerbère : images du jeu (Cycles, isométrique 2:1, fond transparent, 2x la taille du jeu).
blender -b -P cerbere_jeu.py -- <cerbere-anime.glb> <sortie> [rapide] [clips séparés par des virgules]
Bandes 8 directions "cerbere-<clip>-d<k>-NN.png" (images de 256 px, centre du corps au sol à (128, GY)) :
walk (Marche), idle (Attente), et la sieste : secouche, couche (en boucle), sereleve.
d0 regarde +ty (bas-gauche de l'écran), chaque direction suivante tourne de 45°.
Les images sont ensuite assemblées en bandes par cerbere_planches.py."""
import bpy, math, sys, os

argv = sys.argv[sys.argv.index('--') + 1:]
GLB, OUT = argv[:2]
FAST = len(argv) > 2 and argv[2] == 'rapide'
ONLY = set(argv[3].split(',')) if len(argv) > 3 else None
os.makedirs(f'{OUT}/tmp', exist_ok=True)

PX = 68   # pixels par unité du modèle (2x le jeu)
GY = 206  # plus haut que les autres monstres (216) : couché, les pattes avant vont loin devant
           # (même valeur que DIRECTIONAL_ORIGIN.cerbere dans src/render/sprites.js)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 12 if FAST else 40; sc.cycles.use_denoising = True
sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
w = bpy.data.worlds.new('ciel'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.62, 0.72, 0.9, 1); bg.inputs['Strength'].default_value = 0.9
sun = bpy.data.lights.new('soleil', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(3)
so = bpy.data.objects.new('soleil', sun); so.rotation_euler = (math.radians(32), 0, math.radians(-150)); sc.collection.objects.link(so)

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=GLB)
objs = [o for o in bpy.data.objects if o not in before]
root = bpy.data.objects.new('racine', None); sc.collection.objects.link(root)
for o in objs:
    if o.parent is None: o.parent = root
arm = next(o for o in objs if o.type == 'ARMATURE')
arm.animation_data_create()
for tr in arm.animation_data.nla_tracks: tr.mute = True
ACTS = {a.name.split('_')[0]: a for a in bpy.data.actions}
print('actions', sorted(ACTS), flush=True)

from mathutils import Vector
cd = bpy.data.cameras.new('iso'); cd.type = 'ORTHO'; cd.sensor_fit = 'HORIZONTAL'; cd.ortho_scale = 256 / PX
cam = bpy.data.objects.new('iso', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.rotation_euler = (math.radians(60), 0, math.radians(135)); bpy.context.view_layer.update()
q = cam.matrix_world.to_quaternion()
fwd, up = q @ Vector((0, 0, -1)), q @ Vector((0, 1, 0))
cam.location = -fwd * 40 + up * ((GY - 128) / PX)
sc.render.resolution_x = sc.render.resolution_y = 256

# (nom de la bande, action, images, boucle)
CLIPS = [('walk', 'Marche', 10, True), ('idle', 'Attente', 18, True),
         ('secouche', 'SeCouche', 28, False), ('couche', 'Couche', 18, True), ('sereleve', 'SeReleve', 25, False)]
for name, act, n, loop in CLIPS:
    if ONLY and name not in ONLY: continue
    a = ACTS[act]; arm.animation_data.action = a
    f0, f1 = a.frame_range; L = f1 - f0
    for d in range(8):
        # le modèle regarde -y (Blender) ; d0 regarde +x (= +ty du jeu), puis +45° par direction
        root.rotation_euler = (0, 0, math.radians(90 + 45 * d))
        for i in range(n):
            sc.frame_set(int(round(f0 + (i * L / n if loop else i * L / (n - 1)))))
            sc.render.filepath = f'{OUT}/tmp/cerbere-{name}-d{d}-{i:02d}.png'
            bpy.ops.render.render(write_still=True)
