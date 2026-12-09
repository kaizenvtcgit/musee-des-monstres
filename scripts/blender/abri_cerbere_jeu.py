"""Niche du cerbère : image du jeu (Cycles, isométrique 2:1, fond transparent avec ombre au sol, 2x la taille du jeu).
blender -b -P abri_cerbere_jeu.py -- <abri-cerbere.glb> <cerbere-anime.glb|-> <sortie> [rapide]
La niche est à l'échelle du cerbère (mêmes pixels par unité que cerbere_jeu.py) : son entrée laisse
passer le chien. Empreinte d'environ 2x2 cases, entrée tournée vers +ty (vers l'intérieur de l'enclos).
- <sortie>/niche.png ; affiche CENTRE_PX : le pixel du centre de l'empreinte au sol ;
- avec le cerbère : <sortie>/tmp/niche-<clip>-NNN.png et niche.json, le cerbère qui entre dans la
  niche, y dort et ressort, rendu avec la niche entière comme masque (on ne voit de lui que ce que
  laisse voir l'entrée). Assemblés par cerbere_planches.py."""
import bpy, math, sys, os, json
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:]
GLB, DOG, OUT = argv[:3]
FAST = len(argv) > 3 and argv[3] == 'rapide'
ONLY = os.environ.get('ONLY')
PX = 68          # pixels par unité du cerbère (comme cerbere_jeu.py)
K = 1.45         # taille de la niche par rapport au modèle reçu : l'entrée fait ~1,4 unité de haut
RES_X, RES_Y, GX, GY = 400, 380, 200, 270

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=GLB)
objs = [o for o in bpy.data.objects if o not in before]
root = bpy.data.objects.new('niche', None); sc.collection.objects.link(root)
for o in objs:
    if o.parent is None: o.parent = root
bpy.context.view_layer.update()
lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
for o in objs:
    if o.type != 'MESH': continue
    for c in o.bound_box:
        p = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
c = (lo + hi) / 2
root.scale = (K,) * 3
# l'entrée (-y Blender) tourne vers +x = +ty du jeu ; le sol de la niche à z = 0, son centre à l'origine
root.rotation_euler = (0, 0, math.radians(90))
cx, cy = c.x * K, c.y * K
root.location = (cy, -cx, -lo.z * K)
bpy.context.view_layer.update()

sc.render.engine = 'CYCLES'; sc.cycles.samples = 24 if FAST else 128; sc.cycles.use_denoising = True
sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
w = bpy.data.worlds.new('ciel'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.62, 0.72, 0.9, 1); bg.inputs['Strength'].default_value = 0.9
sun = bpy.data.lights.new('soleil', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(3)
so = bpy.data.objects.new('soleil', sun); so.rotation_euler = (math.radians(32), 0, math.radians(-150)); sc.collection.objects.link(so)
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
bpy.context.object.is_shadow_catcher = True

cd = bpy.data.cameras.new('iso'); cd.type = 'ORTHO'; cd.sensor_fit = 'HORIZONTAL'; cd.ortho_scale = RES_X / PX
cam = bpy.data.objects.new('iso', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.rotation_euler = (math.radians(60), 0, math.radians(135)); bpy.context.view_layer.update()
q = cam.matrix_world.to_quaternion()
fwd, up, right = q @ Vector((0, 0, -1)), q @ Vector((0, 1, 0)), q @ Vector((1, 0, 0))
cam.location = -fwd * 40 + up * ((GY - RES_Y / 2) / PX) - right * ((GX - RES_X / 2) / PX)
sc.render.resolution_x, sc.render.resolution_y = RES_X, RES_Y
bpy.context.view_layer.update()
g = world_to_camera_view(sc, cam, Vector((0, 0, 0)))
print('CENTRE_PX', round(g.x * RES_X, 1), round((1 - g.y) * RES_Y, 1), 'EMPREINTE', round((hi.x - lo.x) * K, 2), round((hi.y - lo.y) * K, 2), flush=True)
os.makedirs(f'{OUT}/tmp', exist_ok=True)
sc.render.filepath = f'{OUT}/niche.png'
if not ONLY: bpy.ops.render.render(write_still=True)
if DOG == '-': sys.exit(0)

# ---------------------------------------------------------------- le cerbère dans la niche
for o in objs:
    if o.type == 'MESH': o.is_holdout = True
for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.is_shadow_catcher]: bpy.data.objects.remove(o, do_unlink=True)
sc.cycles.samples = 12 if FAST else 40
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=DOG)
dobjs = [o for o in bpy.data.objects if o not in before]
dog = bpy.data.objects.new('cerbere', None); sc.collection.objects.link(dog)
for o in dobjs:
    if o.parent is None: o.parent = dog
arm = next(o for o in dobjs if o.type == 'ARMATURE')
arm.animation_data_create()
for tr in arm.animation_data.nla_tracks: tr.mute = True
ACTS = {a.name.split('_')[0]: a for a in bpy.data.actions}

TILE = 128 / (math.sqrt(2) * PX)   # unités par case
DOOR = 1.7 * TILE                  # devant l'entrée (kennelDoor dans src/render/cerbere.js), le long de +x
IN_X = 0.2                         # au fond, en entrant
LIE_X = 0.4                        # couché, têtes vers l'entrée
SPEED = 0.75                       # vitesse de la marche (unités par seconde)
FPS = 8

def walk_path(x0, x1, heading):
    n = max(2, int(round(abs(x1 - x0) / SPEED * FPS)))
    return [('Marche', i / FPS, (x0 + (x1 - x0) * i / (n - 1), 0, heading)) for i in range(n)]
def turn(x0, x1, n):
    # demi-tour sur place, les pattes au pas, vers le fond (-y, côté caché)
    return [('Marche', i / FPS, (x0 + (x1 - x0) * i / (n - 1), 0, 180 - 180 * i / (n - 1))) for i in range(n)]
def clip(act, n, x, loop):
    L = ACTS[act].frame_range[1] - ACTS[act].frame_range[0]
    return [(act, (i * L / n if loop else i * L / (n - 1)) / 30, (x, 0, 0)) for i in range(n)]
# cap : 0 = regarde +x (vers l'enclos), 180 = vers le fond
CLIPS = {
    'entre': walk_path(DOOR, IN_X, 180),
    'demitour': turn(IN_X, LIE_X, 20),
    'secouche': clip('SeCouche', 28, LIE_X, False),
    'couche': clip('Couche', 18, LIE_X, True),
    'sereleve': clip('SeReleve', 25, LIE_X, False),
    'sort': walk_path(LIE_X, DOOR, 0),
}
FPS_OF = {'couche': 3}
meta = {'size': [RES_X, RES_Y], 'ground': [GX, GY], 'fps': {}, 'frames': {}}
for name, frames in CLIPS.items():
    meta['fps'][name] = FPS_OF.get(name, FPS); meta['frames'][name] = len(frames)
    if ONLY and name not in ONLY.split(','): continue
    for i, (act, t, (x, y, hd)) in enumerate(frames):
        a = ACTS[act]; arm.animation_data.action = a
        L = a.frame_range[1] - a.frame_range[0]
        sc.frame_set(int(round(a.frame_range[0] + (t * 30) % (L if L else 1))))
        # le modèle regarde -y (Blender) : cap 0 (vers +x) = rotation de 90°
        dog.rotation_euler = (0, 0, math.radians(90 + hd))
        dog.location = (x, y, 0)
        sc.render.filepath = f'{OUT}/tmp/niche-{name}-{i:03d}.png'
        bpy.ops.render.render(write_still=True)
json.dump(meta, open(f'{OUT}/niche.json', 'w'))
