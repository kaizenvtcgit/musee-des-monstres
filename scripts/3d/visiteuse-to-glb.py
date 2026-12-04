# The 40-animation visitor (models/visiteuse/visiteuse_40_animations_textures_originales.fbx, a Mixamo rig) as a .glb
# for the game: each action a clip, named without Mixamo's "Visiteuse_Rig|...|Layer0"; the walking and running cycles
# made in place (the game moves the visitor itself); the textures brought down to 1024 px, as WebP.
# Usage: blender -b --factory-startup --python scripts/3d/visiteuse-to-glb.py
#        then node scripts/3d/glb-to-json.mjs src/assets/3d/visiteuse.glb
import bpy, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'models', 'visiteuse', 'visiteuse_40_animations_textures_originales.fbx')
OUT = os.path.join(ROOT, 'src', 'assets', '3d', 'visiteuse.glb')

# the clips the game asks every visitor for (Idle, Walk, Run), the others keep their Mixamo name
RENAME = {'Standing Idle': 'Idle', 'Walking': 'Walk', 'Running': 'Run'}
# the cycles that walk or run forward in the file: their hips' drift across and forward taken out
IN_PLACE = {'Walk', 'Run', 'tired Walk', 'Run Look Back'}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=SRC)
rig = bpy.data.objects['Visiteuse_Rig']

for a in list(bpy.data.actions):
    parts = a.name.split('|')
    name = parts[1] if len(parts) >= 2 else a.name
    a.name = RENAME.get(name, name)
for a in bpy.data.actions:
    if a.name not in IN_PLACE:
        continue
    s, e = a.frame_range
    for i in (0, 2):  # across, forward (the hips' local axes; 1 is up)
        fc = a.fcurves.find('pose.bones["mixamorig:Hips"].location', index=i)
        if not fc:
            continue
        v0, v1 = fc.evaluate(s), fc.evaluate(e)
        for k in fc.keyframe_points:
            u = (k.co.x - s) / (e - s)
            d = v0 + (v1 - v0) * u - v0
            k.co.y -= d; k.handle_left.y -= d; k.handle_right.y -= d
        fc.update()

for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, 1024)

# every action as an NLA track of the rig, so the exporter writes each as a clip
rig.animation_data_create()
for a in bpy.data.actions:
    a.use_fake_user = True
rig.animation_data.action = None

fmt = [i.identifier for i in bpy.ops.export_scene.gltf.get_rna_type().properties['export_image_format'].enum_items]
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', export_animation_mode='ACTIONS', export_animations=True,
    export_image_format='WEBP' if 'WEBP' in fmt else 'JPEG', export_force_sampling=True,
    export_optimize_animation_size=True, export_apply=False, export_yup=True,
)
print('WROTE', OUT, os.path.getsize(OUT))

# The FBX marks the skin and the eyes as see-through: drawn so, three.js sorts them wrong (the eyes show through
# the eyelids). Skin and eyes opaque, one-sided skin; the ponytail cut out at its texture's alpha.
import json, struct
with open(OUT, 'rb') as f:
    data = f.read()
jlen = struct.unpack_from('<I', data, 12)[0]
gltf = json.loads(data[20:20 + jlen])
rest = data[20 + jlen:]
for m in gltf['materials']:
    if m['name'] in ('Human.body', 'Human.low-poly'):
        m.pop('alphaMode', None)
        if m['name'] == 'Human.body':
            m['doubleSided'] = False
    elif m['name'] == 'Human.ponytail01':
        m['alphaMode'] = 'MASK'
        m['alphaCutoff'] = 0.5
js = json.dumps(gltf, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + len(rest)) + struct.pack('<II', len(js), 0x4E4F534A) + js + rest
with open(OUT, 'wb') as f:
    f.write(out)
print('MATERIALS FIXED', os.path.getsize(OUT))
