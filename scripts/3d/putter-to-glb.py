# The mini-golf putter (models/minigolf/mini-golf-putter.fbx) as a .glb for the golfers' hands: its grip, where the
# hand closes, at the origin, the shaft down (-y in three.js), the face of the head looking along x (the way the
# ball goes), the head's length along z; textures brought down to 512 px, as WebP.
# Usage: blender -b --factory-startup --python scripts/3d/putter-to-glb.py
#        then node scripts/3d/glb-to-json.mjs src/assets/3d/putter.glb
import bpy, os, math
from mathutils import Matrix, Vector
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'models', 'minigolf', 'mini-golf-putter.fbx')
OUT = os.path.join(ROOT, 'src', 'assets', '3d', 'putter.glb')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=SRC)
for o in list(bpy.data.objects):
    if o.type != 'MESH':
        bpy.data.objects.remove(o)
meshes = [o for o in bpy.data.objects]
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
if len(meshes) > 1:
    bpy.ops.object.join()
p = bpy.context.view_layer.objects.active
p.name = 'Putter'

# the file lays it along x: head at -x, grip end at +x. The hand closes 7 cm below the grip's end.
xs = [v.co.x for v in p.data.vertices]
top = max(xs)
grip = top - 0.07
p.data.transform(Matrix.Translation(Vector((-grip, 0, 0))))
# +x (the grip's end) up: a quarter turn about y (Blender z up; the exporter turns z into three's y)
p.data.transform(Matrix.Rotation(math.radians(-90), 4, 'Y'))
p.data.update()

for img in bpy.data.images:
    if img.size[0] > 512:
        img.scale(512, 512)

fmt = [i.identifier for i in bpy.ops.export_scene.gltf.get_rna_type().properties['export_image_format'].enum_items]
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', export_animations=False,
    export_image_format='WEBP' if 'WEBP' in fmt else 'JPEG', export_apply=True, export_yup=True,
)
bb = [p.matrix_world @ Vector(c) for c in p.bound_box]
print('BOUNDS', [round(min(c[i] for c in bb), 3) for i in range(3)], [round(max(c[i] for c in bb), 3) for i in range(3)])
print('WROTE', OUT, os.path.getsize(OUT))
