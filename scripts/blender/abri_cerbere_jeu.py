"""Niche du cerbère : image du jeu (Cycles, isométrique 2:1, fond transparent avec ombre au sol, 2x la taille du jeu).
blender -b -P abri_cerbere_jeu.py -- <abri-cerbere.glb> <sortie png> [rapide]
La niche est à l'échelle du cerbère (mêmes pixels par unité que cerbere_jeu.py) : son entrée laisse
passer le chien. Empreinte d'environ 2x2 cases, entrée tournée vers +ty (vers l'intérieur de l'enclos).
Affiche CENTRE_PX : le pixel du centre de l'empreinte au sol (originY dans src/render/cerbere.js)."""
import bpy, math, sys
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:]
GLB, OUT = argv[:2]
FAST = len(argv) > 2 and argv[2] == 'rapide'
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
sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
