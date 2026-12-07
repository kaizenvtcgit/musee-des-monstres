"""Version jeu de l'abri du minotaure, à partir de abri-minotaure.blend.
blender -b abri-minotaure.blend -P game.py -- <sortie png> <sortie glb> [rapide]
- retire le minotaure, le sol, les rochers et les gravats éloignés ;
- rendu isométrique 2:1 sur fond transparent avec ombre au sol (comme l'abri de la licorne :
  empreinte de 2x2 cases, cases de 64x32, image à 2x la taille du jeu) ;
- export GLB avec UV et textures (pour assets/sources)."""
import bpy, math, sys, os
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:]
OUT_PNG, OUT_GLB = argv[0], argv[1]
FAST = len(argv) > 2 and argv[2] == 'rapide'
sc = bpy.context.scene

def kill(o):
    for c in list(o.children_recursive): bpy.data.objects.remove(c, do_unlink=True)
    bpy.data.objects.remove(o, do_unlink=True)

# minotaure
for n in ('minotaure',):
    o = bpy.data.objects.get(n)
    if o: kill(o)
for n in [o.name for o in bpy.data.objects if o.name.startswith(('Minotaure', 'Armature', 'mixamorig', 'Icosphere'))]:
    o = bpy.data.objects.get(n)
    if o: bpy.data.objects.remove(o, do_unlink=True)
# caméras de présentation
for o in list(bpy.data.objects):
    if o.type == 'CAMERA': bpy.data.objects.remove(o, do_unlink=True)
# sol (plan à l'herbe), rochers Poly Haven, gravats et blocs trop loin de l'empreinte
HALF_X, Y_MIN, Y_MAX = 3.4, -2.8, 3.5
for n in [o.name for o in bpy.data.objects]:
    o = bpy.data.objects.get(n)
    if o is None: continue
    if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name.startswith('herbe'):
        bpy.data.objects.remove(o, do_unlink=True); continue
    if o.name.startswith('rock_moss'):
        bpy.data.objects.remove(o, do_unlink=True); continue
    if o.name.split('.')[0] in ('gravat', 'bloc_tombe', 'chute', 'dalle_tombee', 'fut_tombe', 'abaque_tombe'):
        p = o.matrix_world.translation
        if abs(p.x) > HALF_X or not (Y_MIN < p.y < Y_MAX):
            bpy.data.objects.remove(o, do_unlink=True)
for o in [o for o in bpy.data.objects if o.type == 'EMPTY' and o.name.startswith('groupe') and not o.children]:
    bpy.data.objects.remove(o, do_unlink=True)

# attrape-ombre au sol
sun = bpy.data.objects.get('soleil')
if sun: sun.rotation_euler = (math.radians(32), 0, math.radians(-150))
bpy.ops.mesh.primitive_plane_add(size=11, location=(0, 0.2, 0))
catcher = bpy.context.object; catcher.is_shadow_catcher = True; catcher.name = 'ombre'

# caméra isométrique 2:1 : élévation 30°, azimut 45° (on voit l'avant et le côté droit)
cam_d = bpy.data.cameras.new('iso'); cam_d.type = 'ORTHO'
cam = bpy.data.objects.new('iso', cam_d); sc.collection.objects.link(cam); sc.camera = cam
cam.rotation_euler = (math.radians(60), 0, math.radians(135))
bpy.context.view_layer.update()
fwd = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1))
CENTER = Vector((0, -0.1, 0))           # centre de l'empreinte au sol
cam.location = CENTER - fwd * 40

# échelle : l'empreinte (6.4 m de côté, 2 cases) fait 256 px de large dans l'image (2x le jeu)
T = 3.2                                  # mètres par case
diamond_w = 2 * T * math.sqrt(2)         # largeur écran de l'empreinte 2x2, en mètres
PX = 256 / diamond_w                     # pixels par mètre
RES_X, RES_Y = 560, 440
cam_d.ortho_scale = RES_X / PX
sc.render.resolution_x, sc.render.resolution_y = RES_X, RES_Y
sc.render.resolution_percentage = 100
# décaler la caméra pour que le centre de l'empreinte tombe aux 3/4 bas de l'image
bpy.context.view_layer.update()
up = cam.matrix_world.to_quaternion() @ Vector((0, 1, 0))
cam.location += up * (0.22 * RES_Y / PX)
bpy.context.view_layer.update()

sc.render.film_transparent = True
sc.render.engine = 'CYCLES'; sc.cycles.samples = 32 if FAST else 256
sc.cycles.use_denoising = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.render.filepath = OUT_PNG + '.brut.png'
bpy.ops.render.render(write_still=True)
g = world_to_camera_view(sc, cam, CENTER)
print('CENTRE_PX', g.x * RES_X, (1 - g.y) * RES_Y, flush=True)

# ---------------------------------------------------------------- export GLB
if OUT_GLB != '-':
    bpy.data.objects.remove(catcher, do_unlink=True)
    for o in [o for o in bpy.data.objects if o.type == 'LIGHT' and o.name.startswith('feu')]:
        pass
    # courbes -> maillages
    for o in list(bpy.data.objects):
        if o.type == 'CURVE':
            bpy.context.view_layer.objects.active = o; o.select_set(True)
            bpy.ops.object.convert(target='MESH'); o.select_set(False)
    # UV : projection boîte (taille = échelle du matériau) puis matériaux UV simples
    scale_of = {}
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        mp = next((n for n in m.node_tree.nodes if n.type == 'MAPPING'), None)
        if mp: scale_of[m.name] = 1 / mp.inputs['Scale'].default_value[0]
    for o in bpy.data.objects:
        if o.type != 'MESH' or not o.data.materials or o.data.materials[0] is None: continue
        m = o.data.materials[0]
        if m.name not in scale_of: continue
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.cube_project(cube_size=scale_of[m.name] * max(o.scale), correct_aspect=False, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode='OBJECT')
    for m in bpy.data.materials:
        if m.name not in scale_of: continue
        nt = m.node_tree
        for n in nt.nodes:
            if n.type == 'TEX_IMAGE':
                n.projection = 'FLAT'
                for l in list(n.inputs['Vector'].links): nt.links.remove(l)
        for n in [n for n in nt.nodes if n.type in ('MAPPING', 'TEX_COORD')]: nt.nodes.remove(n)
    for im in bpy.data.images:
        if im.size[0] > 1024: im.scale(1024, 1024)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', export_image_format='JPEG',
                              export_jpeg_quality=85, export_apply=True, export_lights=False, export_cameras=False)
    print('GLB', os.path.getsize(OUT_GLB), flush=True)
