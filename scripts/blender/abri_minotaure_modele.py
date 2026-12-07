"""Abri du minotaure : modélisation procédurale + rendu Cycles.
blender -b -P abri.py -- <dossier textures> <minotaure.glb> <sortie> [rapide]"""
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
PH, MINO, OUT = argv[0], argv[1], argv[2]
FAST = len(argv) > 3 and argv[3] == 'rapide'
random.seed(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# ---------------------------------------------------------------- matériaux
def img(path, srgb=True):
    im = bpy.data.images.load(path, check_existing=True)
    if not srgb:
        im.colorspace_settings.name = 'Non-Color'
    return im

def pbr(name, tex, scale=1.0, tint=None, metal=0.0, rough_mul=1.0, bump=1.0, sat=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    bsdf = N['Principled BSDF']
    tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / scale,) * 3
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    def t(kind, srgb):
        n = N.new('ShaderNodeTexImage'); n.image = img(f'{PH}/{tex}_{kind}.jpg', srgb)
        n.projection = 'BOX'; n.projection_blend = 0.25
        L.new(mp.outputs['Vector'], n.inputs['Vector']); return n
    d = t('diff', True); ao = t('ao', False); r = t('rough', False); nm = t('nor', False)
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 0.6
    L.new(d.outputs['Color'], mix.inputs[6]); L.new(ao.outputs['Color'], mix.inputs[7])
    col = mix.outputs[2]
    if sat != 1.0:
        hs = N.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = sat
        L.new(col, hs.inputs['Color']); col = hs.outputs['Color']
    if tint:
        tm = N.new('ShaderNodeMix'); tm.data_type = 'RGBA'; tm.blend_type = 'MULTIPLY'; tm.inputs['Factor'].default_value = 1
        tm.inputs[7].default_value = (*tint, 1); L.new(col, tm.inputs[6]); col = tm.outputs[2]
    L.new(col, bsdf.inputs['Base Color'])
    rm = N.new('ShaderNodeMath'); rm.operation = 'MULTIPLY'; rm.inputs[1].default_value = rough_mul
    L.new(r.outputs['Color'], rm.inputs[0]); L.new(rm.outputs[0], bsdf.inputs['Roughness'])
    nmap = N.new('ShaderNodeNormalMap'); nmap.inputs['Strength'].default_value = bump
    L.new(nm.outputs['Color'], nmap.inputs['Color']); L.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Metallic'].default_value = metal
    return m

M = {
    'stone': pbr('pierre', 'large_sandstone_blocks_01', 2.2, bump=1.2),
    'block': pbr('bloc', 'white_sandstone_blocks_02', 1.4, tint=(0.95, 0.88, 0.76), bump=1.0),
    'floor': pbr('dallage', 'white_sandstone_blocks_02', 1.6, tint=(0.92, 0.88, 0.8)),
    'red': pbr('rouge', 'red_plaster_weathered', 1.2, tint=(0.75, 0.32, 0.24), sat=1.1),
    'black': pbr('noir', 'plastered_stone_wall', 1.2, tint=(0.07, 0.06, 0.055)),
    'plaster': pbr('platre', 'plastered_stone_wall', 1.5, tint=(1.45, 1.38, 1.25)),
    'ochre': pbr('ocre', 'plastered_stone_wall', 1.5, tint=(1.3, 0.85, 0.35)),
    'wood': pbr('bois', 'medieval_wood', 1.2, tint=(0.75, 0.62, 0.5)),
    'hay': pbr('paille', 'thatch_roof_angled', 0.8, tint=(1.0, 0.85, 0.55)),
    'bronze': pbr('bronze', 'green_metal_rust', 0.8, tint=(1.0, 0.85, 0.65), metal=0.75, rough_mul=0.8),
    'grass': pbr('herbe', 'sparse_grass', 3.0, tint=(0.7, 1.05, 0.55), sat=1.3),
    'dirt': pbr('terre', 'dry_ground_rocks', 2.5),
}
def emis(name, col, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree.nodes
    N.remove(N['Principled BSDF']); e = N.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*col, 1); e.inputs['Strength'].default_value = strength
    m.node_tree.links.new(e.outputs[0], N['Material Output'].inputs['Surface']); return m
M['fire'] = emis('feu', (1.0, 0.32, 0.04), 9)
M['fire2'] = emis('feu2', (1.0, 0.6, 0.15), 14)
M['dark'] = emis('noir_porte', (0, 0, 0), 0)
bonem = bpy.data.materials.new('os'); bonem.use_nodes = True
bonem.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.82, 0.77, 0.66, 1)
bonem.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.55
water = bpy.data.materials.new('eau'); water.use_nodes = True
wb = water.node_tree.nodes['Principled BSDF']; wb.inputs['Base Color'].default_value = (0.05, 0.09, 0.1, 1); wb.inputs['Roughness'].default_value = 0.03

# ---------------------------------------------------------------- outils géométrie
COL = bpy.data.collections.new('abri'); sc.collection.children.link(COL)
def link(o):
    COL.objects.link(o); return o
def bevel(o, w=0.02, seg=2):
    b = o.modifiers.new('bevel', 'BEVEL'); b.width = w; b.segments = seg; b.limit_method = 'ANGLE'
    return o
def cube(name, size, loc, mat, rot=(0, 0, 0), bev=0.02):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me)); o.scale = size; o.location = loc; o.rotation_euler = rot
    o.data.materials.append(mat)
    bpy.context.view_layer.objects.active = o
    o.select_set(True); bpy.ops.object.transform_apply(scale=True); o.select_set(False)
    if bev: bevel(o, bev)
    return o
def cyl(name, r1, r2, h, loc, mat, seg=32, rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot; o.data.materials.append(mat)
    return o

# ---------------------------------------------------------------- abri
Y0 = 0.46          # niveau du dallage
WALL_H = 2.8
# socle + dallage + marches
cube('socle', (6.3, 5.3, 0.42), (0, -0.1, 0.21), M['block'], bev=0.04)
cube('dallage', (6.0, 5.0, 0.05), (0, -0.1, Y0 - 0.02), M['floor'], bev=0.005)
cube('marche1', (2.7, 0.62, 0.2), (0, 2.82, 0.1), M['block'], bev=0.03)
cube('marche2', (2.3, 0.45, 0.2), (0, 2.68, 0.3), M['block'], bev=0.03)

# murs en blocs appareillés
FALLEN = []
def ashlar(x0, x1, y, z0, z1, thick, along='x', hole=None, course=0.36, top=None, fall=(0, 0)):
    z = z0; row = 0
    while z < z1 - 0.01:
        h = min(course * random.uniform(0.85, 1.15), z1 - z)
        s = x0 - (0.3 if row % 2 else 0)
        while s < x1 - 0.01:
            L = random.uniform(0.55, 0.95); a, b = max(s, x0), min(s + L, x1)
            mid = (a + b) / 2
            if hole and hole[0] < mid < hole[1] and z < hole[2]:
                s += L; continue
            if top and z + h * 0.5 > top(mid):
                if z + h * 0.5 < top(mid) + 0.8 and random.random() < 0.45:
                    FALLEN.append(((mid, y) if along == 'x' else (y, mid), fall))
                s += L; continue
            if b - a > 0.08:
                j = random.uniform(-0.012, 0.012)
                sz = (b - a - 0.012, thick + j, h - 0.012)
                if along == 'x':
                    loc = (mid, y + j, z + h / 2)
                    o = cube('bloc', sz, loc, M['block'], bev=0.025)
                else:
                    o = cube('bloc', (sz[1], sz[0], sz[2]), (y + j, mid, z + h / 2), M['block'], bev=0.025)
                o.rotation_euler = (random.uniform(-0.01, 0.01), random.uniform(-0.01, 0.01), random.uniform(-0.008, 0.008))
            s += L
        z += h; row += 1

DX, DW, DH = 0.9, 1.5, 2.1   # porte du labyrinthe (centre x, largeur, hauteur)
def jag(base, amp, seed):
    r = random.Random(seed); pts = [base + r.uniform(-amp, amp) for _ in range(40)]
    return lambda u: pts[int((u + 4) * 4) % 40]
TOP_BACK = lambda u: (Y0 + WALL_H if u < 1.3 else Y0 + WALL_H - (u - 1.3) * 0.75) + jag(0, 0.22, 1)(u) * (u > 1.0)
TOP_LEFT = lambda v: (Y0 + WALL_H if v < 0.3 else Y0 + WALL_H - (v - 0.3) * 0.55) + jag(0, 0.25, 2)(v) * (v > 0.0)
TOP_RIGHT = lambda v: Y0 + WALL_H * 0.42 + jag(0, 0.3, 3)(v)
ashlar(-3.0, 3.0, -2.37, Y0, Y0 + WALL_H, 0.5, 'x', hole=(DX - DW / 2 - 0.3, DX + DW / 2 + 0.3, Y0 + DH + 0.1), top=TOP_BACK, fall=(0, 1))
ashlar(-2.35, 1.9, -2.77, Y0, Y0 + WALL_H, 0.5, 'y', top=TOP_LEFT, fall=(-1, 0))
ashlar(-2.35, -0.6, 2.77, Y0, Y0 + WALL_H * 0.55, 0.5, 'y', top=TOP_RIGHT, fall=(1, 0))
for (fx, fy), (dx, dy) in FALLEN:
    d = random.uniform(0.4, 1.6)
    px, py = fx + dx * d + random.uniform(-0.4, 0.4), fy + dy * d + random.uniform(-0.4, 0.4)
    inside = -2.5 < px < 2.5 and -2.1 < py < 2.4
    z = (Y0 if inside else 0) + 0.16
    cube('bloc_tombe', (random.uniform(0.45, 0.8), 0.48, 0.33), (px, py, z), M['block'],
         rot=(random.uniform(-0.25, 0.25), random.uniform(-0.25, 0.25), random.uniform(0, 3.14)), bev=0.035)
# gravats
for _ in range(70):
    px, py = random.uniform(-3.4, 3.6), random.uniform(-2.6, 3.4)
    inside = -2.5 < px < 2.5 and -2.1 < py < 2.4
    cube('gravat', (random.uniform(0.06, 0.2),) * 3, (px, py, (Y0 if inside else 0) + 0.04), M['block'], rot=(random.random(), random.random(), random.random()), bev=0.02)
# pierres tombées
for p in [(2.95, 0.3, 0.12), (3.25, -0.4, 0.1), (-3.2, 1.8, 0.1)]:
    o = cube('chute', (0.5, 0.38, 0.28), p, M['block'], rot=(0.1, 0.2, random.uniform(0, 3)), bev=0.04)

# frise peinte (méandre) : image générée
import numpy as np
W_, H_ = 1024, 96
a = np.zeros((H_, W_, 4), np.float32); a[:] = (0.42, 0.12, 0.07, 1)
cream = (0.85, 0.78, 0.6, 1)
def seg(x0, y0, x1, y1, w=5):
    xa, xb = sorted((x0, x1)); ya, yb = sorted((y0, y1))
    a[max(0, ya - w):yb + w, max(0, xa - w):xb + w] = cream
for x in range(0, W_, 96):
    seg(x + 8, 16, x + 8, 80); seg(x + 8, 16, x + 80, 16); seg(x + 80, 16, x + 80, 60); seg(x + 80, 60, x + 36, 60)
    seg(x + 36, 60, x + 36, 38); seg(x + 36, 38, x + 58, 38); seg(x, 80, x + 96, 80)
fi = bpy.data.images.new('frise', W_, H_); fi.pixels = a[::-1].ravel()
fm = bpy.data.materials.new('frise'); fm.use_nodes = True; fn = fm.node_tree.nodes
ft = fn.new('ShaderNodeTexImage'); ft.image = fi
fm.node_tree.links.new(ft.outputs['Color'], fn['Principled BSDF'].inputs['Base Color'])
fn['Principled BSDF'].inputs['Roughness'].default_value = 0.85
def frieze(L, loc, rot, rep):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; bpy.context.collection.objects.unlink(o); link(o)
    o.scale = (L, 0.36, 1); o.data.materials.append(fm)
    for lp in o.data.uv_layers.active.data: lp.uv = (lp.uv[0] * rep, lp.uv[1])
frieze(6.0, (0, -2.1, Y0 + WALL_H - 0.4), (math.pi / 2, 0, 0), 6)
frieze(4.3, (-2.505, -0.2, Y0 + WALL_H - 0.4), (math.pi / 2, 0, math.pi / 2), 4.3)

# porte : fond noir, voussoirs, jambages, vantaux en bronze
bpy.ops.mesh.primitive_plane_add(size=1, location=(DX, -2.09, Y0 + DH / 2), rotation=(math.pi / 2, 0, 0))
o = bpy.context.object; bpy.context.collection.objects.unlink(o); link(o); o.scale = (DW + 0.1, DH + 0.1, 1); o.data.materials.append(M['dark'])
R0 = DW / 2 + 0.16; Zs = Y0 + DH - DW / 2
for i in range(9):
    t = math.pi * i / 8
    cube('voussoir', (0.34, 0.62, 0.27), (DX + math.cos(t) * R0, -2.06, Zs + math.sin(t) * R0), M['block'], rot=(0, -(t - math.pi / 2), 0), bev=0.02)
for k in (-1, 1):
    zz = Y0
    while zz < Zs - 0.05:
        h = min(0.4, Zs - zz)
        cube('jambage', (0.34, 0.62, h - 0.012), (DX + k * R0, -2.06, zz + h / 2), M['block'], bev=0.02); zz += h
def leaf(side, ang):
    piv = bpy.data.objects.new('vantail', None); link(piv)
    piv.location = (DX - side * (DW / 2 - 0.03), -1.93, Y0 + 0.01); piv.rotation_euler = (0, 0, side * ang)
    w = DW / 2 - 0.04; h = DH - DW / 2 + 0.3
    p = cube('panneau', (w, 0.07, h), (side * w / 2, 0, h / 2), M['bronze'], bev=0.01); p.parent = piv
    for k in range(3):
        b = cube('bande', (w, 0.1, 0.07), (side * w / 2, 0.01, 0.3 + k * 0.6), M['bronze'], bev=0.01); b.parent = piv
    for k in range(12):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.028, location=(side * (0.1 + (k % 3) * 0.21), 0.05, 0.3 + (k // 3) * 0.45))
        st = bpy.context.object; bpy.context.collection.objects.unlink(st); link(st); st.data.materials.append(M['bronze']); st.parent = piv
    bpy.ops.mesh.primitive_torus_add(major_radius=0.09, minor_radius=0.017, location=(side * (w - 0.18), 0.07, 0.95), rotation=(math.pi / 2, 0, 0))
    t = bpy.context.object; bpy.context.collection.objects.unlink(t); link(t); t.data.materials.append(M['bronze']); t.parent = piv
leaf(1, -0.8); leaf(-1, 0.55)

# colonnes minoennes
def column(x, y, h, broken=False):
    top = Y0 + h
    if broken:
        cyl('base', 0.29, 0.27, 0.09, (x, y, Y0 + 0.045), M['black'])
        cyl('fut_brise', 0.205, 0.245, 1.25, (x, y, Y0 + 0.09 + 0.625), M['red'], seg=40)
        cyl('fut_tombe', 0.165, 0.21, 1.1, (x + 0.9, y + 0.55, 0.2), M['red'], seg=40, rot=(math.pi / 2, 0, 1.1))
        cube('abaque_tombe', (0.74, 0.74, 0.14), (x - 0.5, y + 0.9, 0.08), M['black'], rot=(0.15, 0.1, 0.5), bev=0.015)
        return
    cyl('base', 0.29, 0.27, 0.09, (x, y, Y0 + 0.045), M['black'])
    c = cyl('fut', 0.165, 0.245, h - 0.43, (x, y, Y0 + 0.09 + (h - 0.43) / 2), M['red'], seg=40)
    cyl('collier', 0.28, 0.28, 0.06, (x, y, top - 0.32), M['black'])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.37, segments=40, ring_count=20, location=(x, y, top - 0.2))
    cu = bpy.context.object; bpy.context.collection.objects.unlink(cu); link(cu); cu.scale = (1, 1, 0.42)
    cu.data.materials.append(M['black']); bpy.ops.object.shade_smooth()
    cube('abaque', (0.74, 0.74, 0.14), (x, y, top - 0.07), M['black'], bev=0.015)
COLH = WALL_H
for x, y in [(-2.3, 2.05), (-0.35, 2.05), (2.6, 1.0)]:
    column(x, y, COLH)
column(1.6, 2.05, COLH, broken=True)

# toit : dalle au fond, poutres en pergola devant
RY = Y0 + WALL_H
cube('architrave', (3.9, 0.48, 0.28), (-1.2, 2.05, RY + 0.14), M['wood'], bev=0.02)
cube('architrave_tombee', (2.4, 0.46, 0.26), (1.75, 2.2, RY - 0.75), M['wood'], rot=(0, 0.62, 0.05), bev=0.02)
cube('architrave_g', (0.42, 4.9, 0.28), (-2.77, -0.1, RY + 0.14), M['wood'], bev=0.02)
cube('architrave_d', (0.42, 3.4, 0.28), (2.6, 0.55, RY + 0.14), M['wood'], bev=0.02)
cube('dalle', (4.3, 2.1, 0.3), (-1.07, -1.55, RY + 0.43), M['plaster'], bev=0.03)
cube('dalle_b', (0.9, 1.6, 0.3), (1.6, -1.8, RY + 0.33), M['plaster'], rot=(0.06, -0.12, 0.03), bev=0.03)
cube('bandeau', (4.35, 2.15, 0.13), (-1.07, -1.55, RY + 0.22), M['ochre'], bev=0.01)
cube('dalle_tombee', (1.4, 1.2, 0.28), (3.55, -1.4, 0.3), M['plaster'], rot=(0.25, -0.35, 0.4), bev=0.03)
x = -2.55
while x <= 2.6:
    if x < 0.9:
        cube('poutre', (0.17, 3.5, 0.17), (x, 0.45, RY + 0.36), M['wood'], rot=(random.uniform(-0.01, 0.01), 0, random.uniform(-0.015, 0.015)), bev=0.02)
    elif abs(x - 1.45) < 0.01:
        cube('poutre_penchee', (0.17, 3.4, 0.17), (x, 0.9, Y0 + 1.3), M['wood'], rot=(0.62, 0, 0.06), bev=0.02)
    elif abs(x - 2.45) < 0.01:
        cube('poutre_sol', (0.17, 3.2, 0.17), (x - 0.2, 0.2, Y0 + 0.09), M['wood'], rot=(0, 0, 0.35), bev=0.02)
    x += 0.5
x = -2.9
while x <= 0.8:
    cyl('bout', 0.085, 0.085, 0.3, (x, 2.36, RY + 0.14), M['wood'], seg=16, rot=(math.pi / 2, 0, 0)); x += 0.42

# cornes de consécration
def horns(x, y, s, broken=False, z0=None, rot=None):
    cube('socle_cornes', (1.1 * s, 0.42 * s, 0.3 * s), (x, y, RY + 0.58 + 0.15 * s), M['block'], bev=0.03 * s)
    for k in (-1, 1):
        cu = bpy.data.curves.new('corne', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.12 * s; cu.bevel_resolution = 4
        sp = cu.splines.new('NURBS'); pts = [(0.33, 0.26), (0.5, 0.6), (0.45, 1.0), (0.3, 1.22)]
        if broken and k == 1: pts = [(0.33, 0.26), (0.47, 0.5), (0.49, 0.62)]
        sp.points.add(len(pts) - 1)
        for p, (px, pz) in zip(sp.points, pts):
            p.co = (x + k * px * s, y, RY + 0.58 + pz * s, 1)
        sp.use_endpoint_u = True; sp.order_u = 3
        sp.points[-1].radius = 0.35 if not (broken and k == 1) else 0.9
        o = link(bpy.data.objects.new('corne', cu)); o.data.materials.append(M['block'])
horns(0.2, -1.55, 1.25, broken=True); horns(-2.3, -1.55, 0.75)

# litière de paille
bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=64, ring_count=32, location=(-1.45, -1.15, Y0))
h = bpy.context.object; bpy.context.collection.objects.unlink(h); link(h); h.scale = (1.2, 0.95, 0.36)
h.data.materials.append(M['hay']); bpy.ops.object.shade_smooth()
d = h.modifiers.new('bosses', 'DISPLACE'); tx = bpy.data.textures.new('bruit', 'CLOUDS'); tx.noise_scale = 0.35; d.texture = tx; d.strength = 0.18
for i in range(60):
    c = cyl('brin', 0.006, 0.006, random.uniform(0.2, 0.4), (-1.45 + random.uniform(-1.7, 1.7), -1.15 + random.uniform(-1.3, 1.5), Y0 + 0.012), M['hay'], seg=5,
            rot=(math.pi / 2, 0, random.uniform(0, math.pi)))

# auge + eau
cube('auge', (1.15, 0.55, 0.42), (1.75, 0.9, Y0 + 0.21), M['block'], bev=0.03)
cube('eau', (1.0, 0.4, 0.02), (1.75, 0.9, Y0 + 0.38), water, bev=0)

# anneau + chaîne au mur gauche
bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.035, location=(-2.5, -1.0, 1.65), rotation=(0, math.pi / 2, 0))
o = bpy.context.object; bpy.context.collection.objects.unlink(o); link(o); o.data.materials.append(M['bronze'])
for i in range(10):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.016, location=(-2.46 + i * 0.03, -1.0 + i * 0.05, 1.48 - i * 0.12),
                                     rotation=(0 if i % 2 else math.pi / 2, math.pi / 2, 0))
    o = bpy.context.object; bpy.context.collection.objects.unlink(o); link(o); o.data.materials.append(M['bronze'])

# os
def bone(x, y, rz, s=1.0):
    for k in (-1, 1):
        for j in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.055 * s, location=(x + math.cos(rz) * 0.25 * s * k + math.sin(rz) * 0.035 * j * s, y + math.sin(rz) * 0.25 * s * k - math.cos(rz) * 0.035 * j * s, Y0 + 0.055 * s))
            o = bpy.context.object; bpy.context.collection.objects.unlink(o); link(o); o.data.materials.append(bonem); bpy.ops.object.shade_smooth()
    c = cyl('os', 0.032 * s, 0.032 * s, 0.5 * s, (x, y, Y0 + 0.055 * s), bonem, seg=12, rot=(math.pi / 2, 0, rz + math.pi / 2))
bone(0.3, 0.9, 0.6); bone(0.6, 1.25, 2.1, 0.8); bone(-0.6, 1.35, 1.2, 1.1)

# ---------------------------------------------------------------- objets Poly Haven
def import_gltf(path, height, loc, rz=0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    root = bpy.data.objects.new('groupe', None); link(root)
    for o in new:
        if o.parent is None: o.parent = root
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in new if o.type == 'MESH' for c in o.bound_box]
    zmin = min(p.z for p in pts); zmax = max(p.z for p in pts)
    cx = sum(p.x for p in pts) / len(pts); cy = sum(p.y for p in pts) / len(pts)
    s = height / (zmax - zmin)
    for o in new:
        if o.parent is root: o.location = (o.location - Vector((cx, cy, zmin)))
    root.scale = (s, s, s); root.location = loc; root.rotation_euler = (0, 0, rz)
    return root
P = lambda n: f'{PH}/{n}/{n}.gltf'
import_gltf(P('bull_head'), 0.48, (DX, -1.85, Y0 + DH + 0.33), 0)
import_gltf(P('wooden_bucket_01'), 0.36, (2.25, 0.35, Y0))
import_gltf(P('antique_ceramic_vase_01'), 0.78, (-2.2, 1.25, Y0))
import_gltf(P('antique_ceramic_vase_01'), 0.6, (-2.25, 0.6, Y0), 1.3)
import_gltf(P('rock_moss_set_01'), 0.55, (3.6, 2.4, 0), 0.8)
import_gltf(P('rock_moss_set_01'), 0.45, (-3.7, 1.2, 0), 2.2)
# braseros : socle en pierre + foyer + flammes + lumière
for xx in (-1.3, 1.3):
    cube('socle_feu', (0.58, 0.58, 0.75), (xx, 3.1, 0.375), M['block'], bev=0.03)
    import_gltf(P('stone_fire_pit'), 0.28, (xx, 3.1, 0.75))
    for k in range(6):
        f = cyl('flamme', random.uniform(0.05, 0.1), 0.0, random.uniform(0.3, 0.55), (xx + random.uniform(-0.08, 0.08), 3.1 + random.uniform(-0.08, 0.08), 1.05 + random.uniform(0, 0.08)),
                M['fire'] if k % 2 else M['fire2'], seg=12)
    ld = bpy.data.lights.new('feu', 'POINT'); ld.energy = 260; ld.color = (1.0, 0.55, 0.2); ld.shadow_soft_size = 0.15
    lo = bpy.data.objects.new('feu', ld); lo.location = (xx, 3.1, 1.35); link(lo)

# ---------------------------------------------------------------- minotaure (échelle)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=MINO)
mino = [o for o in bpy.data.objects if o not in before]
arm = next((o for o in mino if o.type == 'ARMATURE'), None)
mroot = bpy.data.objects.new('minotaure', None); link(mroot)
for o in mino:
    if o.parent is None: o.parent = mroot
mroot.location = (-0.3, 0.7, Y0); mroot.rotation_euler = (0, 0, math.pi * 0.08)
if arm and arm.animation_data:
    act = bpy.data.actions.get('Mutant Idle') or next((a for a in bpy.data.actions if a.name.startswith('Mutant Idle')), None)
    if act:
        arm.animation_data.action = act
        sc.frame_set(int(2.4 * sc.render.fps))


# ---------------------------------------------------------------- lierre
IR = random.Random(11)
ivy_curve = bpy.data.curves.new('lierre_tiges', 'CURVE'); ivy_curve.dimensions = '3D'; ivy_curve.bevel_depth = 0.011; ivy_curve.bevel_resolution = 1
LEAVES = []  # (position, normale, direction haut, taille)
def vine(start, up, side, normal, length, valid, step=0.045, wig=0.5, leafy=1.0, branch=0.04, depth=0):
    p = Vector(start); d = Vector(up); pts = [p.copy()]
    ang = 0.0
    for i in range(int(length / step)):
        ang += IR.uniform(-wig, wig) * 0.35; ang *= 0.92
        dirv = (Vector(up) * math.cos(ang) + Vector(side) * math.sin(ang)).normalized()
        q = p + dirv * step
        if not valid(q):
            q2 = p + Vector(side) * step * (1 if IR.random() < 0.5 else -1)
            if not valid(q2): break
            q = q2
        p = q; pts.append(p.copy())
        if IR.random() < 0.85 * leafy:
            for _ in range(IR.choice((1, 1, 2))):
                off = Vector(side) * IR.uniform(-0.05, 0.05)
                LEAVES.append((p + off + Vector(normal) * IR.uniform(0.01, 0.05), Vector(normal), dirv, IR.uniform(0.07, 0.12)))
        if depth < 2 and IR.random() < branch:
            vine(p, (Vector(up) + Vector(side) * IR.uniform(-1, 1)).normalized(), side, normal, length * IR.uniform(0.2, 0.5), valid, step, wig, leafy, branch * 0.5, depth + 1)
    if len(pts) > 2:
        sp = ivy_curve.splines.new('POLY'); sp.points.add(len(pts) - 1)
        for pt, v in zip(sp.points, pts): pt.co = (v.x, v.y, v.z, 1)
def wall_ivy(origin, U, N, umin, umax, top, n, zmin=None, maxlen=3.0):
    O = Vector(origin); U = Vector(U); N = Vector(N); Z = Vector((0, 0, 1))
    base_z = O.z if zmin is None else zmin
    def valid(q):
        u = (q - O).dot(U)
        return umin <= u <= umax and base_z - 0.01 <= q.z <= top(u) - 0.03
    for _ in range(n):
        u = IR.uniform(umin, umax)
        st = O + U * u + N * 0.02; st.z = base_z
        vine(st, Z, U, N, IR.uniform(0.6, maxlen), valid)
def hang(points, N, n, maxlen):
    Z = Vector((0, 0, -1))
    for _ in range(n):
        a, b = IR.choice(points)
        st = Vector(a).lerp(Vector(b), IR.random())
        vine(st, Z, Vector(b) - Vector(a), N, IR.uniform(0.3, maxlen), lambda q: q.z > Y0 + 0.2, wig=0.25, leafy=1.1)
def column_ivy(x, y, r, h):
    pts = []
    for i in range(int(h / 0.03)):
        t = i * 0.03; a = t * 3.2 + 1.0
        pts.append(Vector((x + math.cos(a) * (r + 0.02), y + math.sin(a) * (r + 0.02), Y0 + t)))
        if IR.random() < 0.9:
            nrm = Vector((math.cos(a), math.sin(a), 0))
            LEAVES.append((pts[-1] + nrm * 0.03, nrm, Vector((0, 0, 1)), IR.uniform(0.07, 0.11)))
    sp = ivy_curve.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for pt, v in zip(sp.points, pts): pt.co = (v.x, v.y, v.z, 1)
# murs : face intérieure du fond (+y), face intérieure du mur gauche (+x), extérieur du mur droit (+x), devant du socle
wall_ivy((0, -2.12, Y0), (1, 0, 0), (0, 1, 0), -2.5, 0.0, TOP_BACK, 18)
wall_ivy((0, -2.12, Y0), (1, 0, 0), (0, 1, 0), 1.75, 2.5, TOP_BACK, 6)
wall_ivy((-2.52, 0, Y0), (0, 1, 0), (1, 0, 0), -2.1, 1.9, TOP_LEFT, 22)
wall_ivy((3.02, 0, 0), (0, 1, 0), (1, 0, 0), -2.35, -0.6, lambda v: TOP_RIGHT(v), 14, zmin=0.0)
wall_ivy((0, 2.55, 0), (1, 0, 0), (0, 1, 0), -3.1, -1.0, lambda u: Y0 - 0.02, 10, zmin=0.0, maxlen=1.2)
wall_ivy((3.15, 0, 0), (0, 1, 0), (1, 0, 0), 0.0, 2.5, lambda u: Y0 - 0.02, 8, zmin=0.0, maxlen=1.0)
# colonne de gauche enroulée
column_ivy(-2.3, 2.05, 0.23, COLH - 0.4)
# lierre qui retombe de l'architrave, des poutres et de la dalle
hang([((-3.1, 2.3, RY), (0.7, 2.3, RY))], (0, 1, 0), 16, 1.6)
hang([((-3.2, -0.5, RY + 0.25), (1.1, -0.5, RY + 0.25))], (0, 1, 0), 14, 1.2)
# tapis de lierre sur la dalle du toit
for _ in range(10):
    st = Vector((IR.uniform(-3.1, 0.9), -0.55, RY + 0.59))
    vine(st, Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1)), IR.uniform(0.5, 1.6), lambda q: -3.2 < q.x < 1.1 and -2.6 < q.y < -0.5, wig=0.8)
ivo = link(bpy.data.objects.new('lierre_tiges', ivy_curve))
tm = bpy.data.materials.new('tige'); tm.use_nodes = True; tm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.12, 0.08, 0.04, 1)
ivo.data.materials.append(tm)
# feuilles : un seul maillage
LEAF = [(0, 0), (0.42, 0.25), (0.5, 0.55), (0.28, 0.8), (0, 1.0), (-0.28, 0.8), (-0.5, 0.55), (-0.42, 0.25)]
bm = bmesh.new(); colL = bm.loops.layers.color.new('teinte')
for pos, nrm, upv, sz in LEAVES:
    n = (nrm + Vector((IR.uniform(-.4, .4), IR.uniform(-.4, .4), IR.uniform(-.2, .5)))).normalized()
    u = (upv - n * upv.dot(n)); u = u.normalized() if u.length > 1e-4 else Vector((0, 0, 1))
    u = (u + Vector((IR.uniform(-.6, .6), IR.uniform(-.6, .6), -0.3))).normalized(); u = (u - n * u.dot(n)).normalized()
    sv = n.cross(u)
    vs = [bm.verts.new(pos + sv * (x * sz) + u * (y * sz) + n * (0.012 * sz * (1 - abs(x) * 2))) for x, y in LEAF]
    f = bm.faces.new(vs)
    g = IR.uniform(0.0, 1.0); c = (0.015 + 0.03 * g, 0.06 + 0.09 * g, 0.01 + 0.02 * g, 1) if IR.random() > 0.08 else (0.16, 0.12, 0.03, 1)
    for lp in f.loops: lp[colL] = c
lm = bpy.data.meshes.new('lierre_feuilles'); bm.to_mesh(lm); bm.free()
lo = link(bpy.data.objects.new('lierre_feuilles', lm))
fm2 = bpy.data.materials.new('feuille'); fm2.use_nodes = True; nt = fm2.node_tree; b = nt.nodes['Principled BSDF']
at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'teinte'; nt.links.new(at.outputs['Color'], b.inputs['Base Color'])
b.inputs['Roughness'].default_value = 0.55; b.inputs['Specular IOR Level'].default_value = 0.3
fm2.use_backface_culling = False
lo.data.materials.append(fm2)
print('LIERRE feuilles', len(LEAVES), 'tiges', len(ivy_curve.splines), flush=True)

# ---------------------------------------------------------------- sol, ciel, soleil
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0)); g = bpy.context.object; bpy.context.collection.objects.unlink(g); link(g); g.data.materials.append(M['grass'])
w = bpy.data.worlds.new('ciel'); sc.world = w; w.use_nodes = True
env = w.node_tree.nodes.new('ShaderNodeTexEnvironment'); env.image = img(f'{PH}/sky.hdr')
bg = w.node_tree.nodes['Background']; bg.inputs['Strength'].default_value = 0.9
w.node_tree.links.new(env.outputs['Color'], bg.inputs['Color'])
sun = bpy.data.lights.new('soleil', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(2.5); sun.color = (1.0, 0.95, 0.87)
so = bpy.data.objects.new('soleil', sun); so.rotation_euler = Euler((math.radians(50), 0, math.radians(-140))); link(so)

# ---------------------------------------------------------------- rendu
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.cycles.samples = 24 if FAST else 128; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.cycles.max_bounces = 6; sc.render.film_transparent = False
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.resolution_x, sc.render.resolution_y = (800, 575) if FAST else (1600, 1150)
sc.render.threads_mode = 'FIXED'; sc.render.threads = os.cpu_count()

def shoot(name, loc, target, lens=40, ortho=None):
    cd = bpy.data.cameras.new(name); cd.lens = lens
    if ortho: cd.type = 'ORTHO'; cd.ortho_scale = ortho
    co = bpy.data.objects.new(name, cd); co.location = loc; link(co)
    d = Vector(target) - Vector(loc); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co; sc.render.filepath = f'{OUT}/{name}.png'; bpy.ops.render.render(write_still=True)
    print('RENDU', name, flush=True)


shoot('abri-hero', (9.5, 11.5, 7.2), (0.2, -0.2, 1.25), lens=38)
shoot('abri-face', (1.0, 15.0, 3.6), (0.3, 0, 1.6), lens=42)
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/abri-minotaure.blend')
