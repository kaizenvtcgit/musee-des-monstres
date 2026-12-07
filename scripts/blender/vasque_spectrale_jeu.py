"""Vasque spectrale : bandes d'images isométriques pour le jeu.
blender -b -P vasque.py -- <dossier spectre> <ciel.hdr> <sortie> [rapide]
Sorties : vasque-vide.png, vasque-idle.png, vasque-activation.png, vasque-absorption.png
(bandes horizontales d'images FW x FH, fond transparent, 2x la taille du jeu)."""
import bpy, math, sys, os
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, HDR, OUT = argv[0], argv[1], argv[2]
FAST = len(argv) > 3 and argv[3] == 'rapide'
FW, FH = 192, 224          # taille d'une image de la bande
PX = 100                   # pixels par mètre dans l'image (2x le jeu)
STRIPS = {'idle': ('Idle', 12), 'activation': ('Activation', 8), 'absorption': ('Absorption', 9)}
if os.environ.get('ONLY'): STRIPS = {k: (v[0], 1) for k, v in STRIPS.items() if k == os.environ['ONLY']}
if os.environ.get('ZOOM'): FW, FH, PX = FW * 3, FH * 3, PX * 3

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 16 if FAST else 96; sc.cycles.use_denoising = True
sc.render.film_transparent = not os.environ.get('ZOOM'); sc.render.fps = 30
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.resolution_x, sc.render.resolution_y = FW, FH
sc.render.image_settings.color_mode = 'RGBA'

w = bpy.data.worlds.new('ciel'); sc.world = w; w.use_nodes = True
env = w.node_tree.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(HDR)
w.node_tree.links.new(env.outputs['Color'], w.node_tree.nodes['Background'].inputs['Color'])
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
sun = bpy.data.lights.new('soleil', 'SUN'); sun.energy = 3.0; sun.angle = math.radians(3)
so = bpy.data.objects.new('soleil', sun); so.rotation_euler = (math.radians(32), 0, math.radians(-150)); sc.collection.objects.link(so)

def imp(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]

vasque = imp(f'{SRC}/vasque.glb')
bpy.ops.mesh.primitive_plane_add(size=6); bpy.context.object.is_shadow_catcher = True

# caméra isométrique 2:1 (élévation 30°, azimut 45°)
cd = bpy.data.cameras.new('iso'); cd.type = 'ORTHO'; cd.sensor_fit = 'HORIZONTAL'; cd.ortho_scale = FW / PX
cam = bpy.data.objects.new('iso', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.rotation_euler = (math.radians(60), 0, math.radians(135)); bpy.context.view_layer.update()
fwd = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1)); up = cam.matrix_world.to_quaternion() @ Vector((0, 1, 0))
GROUND_Y = 196 * (3 if os.environ.get('ZOOM') else 1)             # le centre de la vasque au sol tombe à cette ligne de l'image
cam.location = -fwd * 30 + up * ((GROUND_Y - FH / 2) / PX)
bpy.context.view_layer.update()
g = world_to_camera_view(sc, cam, Vector((0, 0, 0)))
print('SOL_PX', g.x * FW, (1 - g.y) * FH, flush=True)

def essence_materials(objs):
    for o in objs:
        if o.type != 'MESH': continue
        for i, m in enumerate(o.data.materials):
            if m is None: continue
            nm = bpy.data.materials.new('essence_' + o.name); nm.use_nodes = True; nm.blend_method = 'BLEND'
            nt = nm.node_tree; N = nt.nodes; N.remove(N['Principled BSDF'])
            em = N.new('ShaderNodeEmission'); tr = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader')
            spark = o.name.startswith('Etincelles'); halo = o.name.startswith('Halo')
            em.inputs['Color'].default_value = (0.55, 0.85, 1.0, 1) if spark else (0.12, 0.45, 1.0, 1)
            em.inputs['Strength'].default_value = float(os.environ.get('ESS_SPARK', 2.5)) if spark else float(os.environ.get('ESS_VOL', 0.9))
            # reprise de la texture d'origine (dégradés des volutes et halos) comme masque
            src_tex = next((n for n in (m.node_tree.nodes if m.use_nodes else []) if n.type == 'TEX_IMAGE'), None)
            if src_tex:
                t = N.new('ShaderNodeTexImage'); t.image = src_tex.image
                uv = N.new('ShaderNodeUVMap'); nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
                bw = N.new('ShaderNodeRGBToBW'); nt.links.new(t.outputs['Color'], bw.inputs['Color'])
                mul = N.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = float(os.environ.get('ESS_OPA', 0.45))
                nt.links.new(bw.outputs['Val'], mul.inputs[0]); nt.links.new(mul.outputs[0], mx.inputs['Fac'])
            else:
                mx.inputs['Fac'].default_value = 1.0 if spark else 0.35
            if halo:
                for l in list(mx.inputs['Fac'].links): nt.links.remove(l)
                mx.inputs['Fac'].default_value = float(os.environ.get('ESS_HALO', 0.06))
            nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
            nt.links.new(mx.outputs[0], N['Material Output'].inputs['Surface'])
            o.data.materials[i] = nm

def render_to(path):
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)

os.makedirs(f'{OUT}/frames', exist_ok=True)
render_to(f'{OUT}/frames/vide.png')
for key, (clip, n) in STRIPS.items():
    objs = imp(f'{SRC}/ess-{clip}.glb')
    root = bpy.data.objects.new('essence_racine', None); sc.collection.objects.link(root)
    for o in objs:
        if o.parent is None: o.parent = root
    root.scale = (0.01, 0.01, 0.01); root.location = (0, 0, 0.55)
    essence_materials(objs)
    glow = bpy.data.lights.new('lueur', 'POINT'); glow.color = (0.35, 0.65, 1.0); glow.shadow_soft_size = 0.2
    glow.energy = float(os.environ.get('ESS_GLOW', 60))
    gl = bpy.data.objects.new('lueur', glow); gl.parent = objs[0] if objs else None; sc.collection.objects.link(gl)
    ess_root = next((o for o in objs if o.name.startswith('Essence_Spectrale')), None)
    if ess_root:
        gl.parent = ess_root; gl.location = (0, 0, 0)
        dr = glow.driver_add('energy').driver; dr.type = 'SCRIPTED'
        v = dr.variables.new(); v.name = 's'; v.type = 'TRANSFORMS'
        v.targets[0].id = ess_root; v.targets[0].transform_type = 'SCALE_X'; v.targets[0].transform_space = 'LOCAL_SPACE'
        dr.expression = f"{glow.energy} * min(1, max(0, s))"
    else: gl.location = (0, 0, 0.6)
    objs = objs + [gl]
    acts = {o.animation_data.action.frame_range[1] for o in objs if o.animation_data and o.animation_data.action}
    end = max(acts) if acts else 1
    for k in range(n):
        f = 1 + (end - 1) * (k / n if key == 'idle' else k / max(1, n - 1))   # idle : boucle sans doublon
        sc.frame_set(int(f), subframe=f - int(f))
        render_to(f'{OUT}/frames/{key}-{k:02d}.png')
    print('BANDE', key, n, 'fin', end, flush=True)
    for o in objs + [root]: bpy.data.objects.remove(o, do_unlink=True)
print('OK', flush=True)
