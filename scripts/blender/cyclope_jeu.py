"""Cyclope, son abri et ses moutons : images du jeu (Cycles, isométrique 2:1, fond transparent, 2x la taille du jeu).
blender -b -P cyclope_jeu.py -- <cyclope.glb> <abri.glb> <mouton.glb> <sortie> <cyclope|mouton|abri> [rapide]
- cyclope / mouton : bandes 8 directions "<id>-walk-d<k>.png", "<id>-idle-d<k>.png" (images de 256 px,
  centre des pieds à (128, 216)) et images fixes "<id>-d<k>.png". d0 regarde +ty (bas-gauche de l'écran),
  chaque direction suivante tourne de 45°.
- abri : l'abri (abri.png) et le cyclope dans le lit (abri-<clip>-NN.png) : l'abri entier sert de
  masque, on ne voit du cyclope que ce que laisse voir l'ouverture (le toit et les murs restent).
Les images sont ensuite assemblées en bandes par cyclope_planches.py."""
import bpy, math, sys, os, json
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:]
CYC, ABRI, MOUTON, OUT, MODE = argv[:5]
FAST = len(argv) > 5 and argv[5] == 'rapide'
os.makedirs(f'{OUT}/tmp', exist_ok=True)

PX_MONSTRE = 70        # pixels par unité du modèle pour le cyclope et les moutons (2x le jeu)
PX_ABRI = 53           # pour l'abri (empreinte d'environ 4x4 cases)
K_ABRI = 3.8           # échelle de l'abri par rapport au cyclope (comme dans le visualiseur)
FLOOR = -0.51          # sol de l'abri, dans ses unités

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 12 if FAST else 40; sc.cycles.use_denoising = True
sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
w = bpy.data.worlds.new('ciel'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.62, 0.72, 0.9, 1); bg.inputs['Strength'].default_value = 0.9
sun = bpy.data.lights.new('soleil', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(3)
so = bpy.data.objects.new('soleil', sun); so.rotation_euler = (math.radians(32), 0, math.radians(-150)); sc.collection.objects.link(so)

def imp(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before]
    for o in objs:
        if o.name.startswith('Icosphere'): o.hide_render = True
    root = bpy.data.objects.new('racine', None); sc.collection.objects.link(root)
    for o in objs:
        if o.parent is None: o.parent = root
    return root, objs

def camera(px, fw, fh, gx, gy, centre=Vector((0, 0, 0))):
    """Caméra isométrique 2:1 (élévation 30°, azimut 45°) : le point centre tombe au pixel (gx, gy)."""
    cd = bpy.data.cameras.new('iso'); cd.type = 'ORTHO'; cd.sensor_fit = 'HORIZONTAL'; cd.ortho_scale = fw / px
    cam = bpy.data.objects.new('iso', cd); sc.collection.objects.link(cam); sc.camera = cam
    cam.rotation_euler = (math.radians(60), 0, math.radians(135)); bpy.context.view_layer.update()
    q = cam.matrix_world.to_quaternion()
    fwd, up, right = q @ Vector((0, 0, -1)), q @ Vector((0, 1, 0)), q @ Vector((1, 0, 0))
    cam.location = centre - fwd * 40 + up * ((gy - fh / 2) / px) - right * ((gx - fw / 2) / px)
    sc.render.resolution_x, sc.render.resolution_y = fw, fh
    bpy.context.view_layer.update()
    return cam

def render(path):
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)

def set_action(arm, name):
    arm.animation_data_create(); act = bpy.data.actions[name]; arm.animation_data.action = act
    return act.frame_range[1] - act.frame_range[0]

def hips_of(arm):
    # cyclope : le bassin ; mouton : l'os racine (au sol sous le corps)
    return arm.matrix_world @ next(b for b in arm.pose.bones if b.name.endswith('Hips') or b.name == 'Root').head

# ------------------------------------------------------------------ monstres en 8 directions
# (clip, nombre d'images, sur combien de la durée du clip)
STRIPS = {
    'cyclope': {'file': CYC, 'walk': ('Mutant_Walking_Armature', 8), 'idle': ('Orc_Idle_Armature', 8), 'face': -90},
    'mouton': {'file': MOUTON, 'walk': ('Marche_MoutonRig', 8), 'idle': ('Broute_MoutonRig', 21), 'face': -90},
}
if MODE in STRIPS:
    S = STRIPS[MODE]
    root, objs = imp(S['file'])
    arm = next(o for o in objs if o.type == 'ARMATURE')
    camera(PX_MONSTRE, 256, 256, 128, 216)
    for kind in ('walk', 'idle'):
        clip, n = S[kind]
        length = set_action(arm, clip)
        for d in range(8):
            # le modèle regarde -y (Blender) ; d0 regarde +x (= +ty du jeu), puis +45° par direction
            root.rotation_euler = (0, 0, math.radians(90 + 45 * d))
            for i in range(n):
                sc.frame_set(int(round(i * length / n)))
                root.location = (0, 0, 0); bpy.context.view_layer.update()
                h = hips_of(arm); root.location = (-h.x, -h.y, 0)       # sur place
                render(f'{OUT}/tmp/{MODE}-{kind}-d{d}-{i:02d}.png')
    sys.exit(0)

# ------------------------------------------------------------------ abri
three = lambda v: Vector((v[0], -v[2], v[1]))       # glTF (y en haut) -> Blender (z en haut)
def roty(v, a): return Vector((v.x * math.cos(a) + v.z * math.sin(a), v.y, -v.x * math.sin(a) + v.z * math.cos(a)))
# placement du visualiseur : edge = assis au bord du lit, long = allongé en diagonale, tête sur l'oreiller
BED = {'edge': ((-0.09, 0.14), (0, 0, -0.25)), 'long': ((-0.09, -0.07), (-0.36, 0, 0))}
CLIPS = [  # (nom de la bande, action, placement, images par seconde, décalage du modèle)
    ('assoit', 'Sitting_Armature', 'edge', 8, None),
    ('assis', 'Lit_Assis_Armature', 'edge', 6, None),
    ('versallonge', 'Lit_VersAllonge_Armature', 'edge', 8, None),
    ('allonge', 'Lit_Allonge_Armature', 'long', 8, None),
    ('dort', 'Lit_Dort_Armature', 'long', 6, (0, -0.366, -0.49)),
]
if os.environ.get('ONLY'): CLIPS = [c for c in CLIPS if c[0] in os.environ['ONLY'].split(',')]

ab_root, ab = imp(ABRI)
ab_root.scale = (K_ABRI,) * 3
ab_root.location = (0, 0, -FLOOR * K_ABRI)          # sol de l'abri à z = 0, centre de l'abri à l'origine
# l'ouverture de l'abri (-y Blender) tourne vers +x = +ty du jeu (vers l'intérieur de l'enclos)
TURN = math.radians(90)
ab_root.rotation_euler = (0, 0, TURN)
lamp = bpy.data.lights.new('feu', 'POINT'); lamp.color = (1, 0.77, 0.53); lamp.energy = 400; lamp.shadow_soft_size = 0.5
lo = bpy.data.objects.new('feu', lamp); sc.collection.objects.link(lo); lo.location = (1.5, 0.3, 2.3)

FW, FH, GX, GY = 480, 440, 240, 300
cam = camera(PX_ABRI, FW, FH, GX, GY)
render(f'{OUT}/abri.png')

# le cyclope dans le lit : l'abri ne fait plus que masquer
for o in ab:
    if o.type == 'MESH': o.is_holdout = True
cy_root, cy = imp(CYC)
arm = next(o for o in cy if o.type == 'ARMATURE')
def place(kind, shift):
    (bx, bz), wrap = BED[kind]
    # dans le visualiseur : point de l'abri u -> k*u + (-b*k) + wrap ; on veut l'abri centré : on retire (-b*k + wrap)
    off = Vector((-bx * K_ABRI + wrap[0], 0, -bz * K_ABRI + wrap[2]))
    sh = Vector(shift or (0, 0, 0))
    if kind == 'long':
        th = math.radians(-20); rot = math.pi / 2 + th; H = Vector((-0.22, 0, 0))
        pos = roty(sh, rot) + H - roty(H, th) + Vector((0, 0, -0.12))
    else:
        rot = 0; pos = sh
    p = three(pos - off)
    # même rotation que l'abri autour de l'origine
    c, s = math.cos(TURN), math.sin(TURN)
    cy_root.location = (p.x * c - p.y * s, p.x * s + p.y * c, p.z)
    cy_root.rotation_euler = (0, 0, rot + TURN)
meta = {'size': [FW, FH], 'ground': [GX, GY], 'fps': {}, 'frames': {}}
for name, action, kind, fps, shift in CLIPS:
    length = set_action(arm, action)
    n = max(1, int(round(length / 30 * fps)))
    place(kind, shift)
    for i in range(n):
        sc.frame_set(int(round(i * length / n)) if name in ('assis', 'dort') else int(round(i * length / max(1, n - 1))))
        render(f'{OUT}/tmp/abri-{name}-{i:03d}.png')
    meta['fps'][name] = fps; meta['frames'][name] = n
json.dump(meta, open(f'{OUT}/abri.json', 'w'))
