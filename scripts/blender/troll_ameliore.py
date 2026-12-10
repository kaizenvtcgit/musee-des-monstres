"""Troll des bois : nettoyage du modèle généré.
blender -b -P ameliore.py -- <entrée.glb> <sortie.glb> <texture corrigée.png|-> [debug]
1. soude les sommets (le maillage est découpé le long des coutures de texture) ;
2. retire les débris flottants et la dalle pâle plantée dans le dos ;
3. ombrage lisse (par angle), pieds au sol, taille 2,4 m, face vers -y (Blender) ;
4. remplace la texture par la version corrigée (zones noires remplies, voir texture.py)."""
import bpy, bmesh, sys, math, numpy as np
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
IN, OUT, TEX = argv[:3]
DEBUG = len(argv) > 3
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN)
o = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
me = o.data
im = next(n for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE').image
W, H = im.size
px = np.array(im.pixels[:]).reshape(H, W, 4)[..., :3]

bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
uvl = bm.loops.layers.uv.active
# --- débris : îlots de moins de 14 sommets
bm.verts.ensure_lookup_table(); seen = set(); small = []
for v in bm.verts:
    if v.index in seen: continue
    st = [v]; seen.add(v.index); vs = []
    while st:
        x = st.pop(); vs.append(x)
        for e in x.link_edges:
            w = e.other_vert(x)
            if w.index not in seen: seen.add(w.index); st.append(w)
    if len(vs) < 14: small += vs
bmesh.ops.delete(bm, geom=small, context='VERTS')
print('debris', len(small), flush=True)

# --- la dalle : faces pâles et peu saturées en haut du dos, plus grande composante connexe
def fcol(f):
    u = sum((Vector(l[uvl].uv) for l in f.loops), Vector((0, 0))) / len(f.loops)
    return px[min(H - 1, int(u.y * H)), min(W - 1, int(u.x * W))]
def pale(f, lo=0.33):
    c = fcol(f); p = f.calc_center_median()
    return (p.z > 0.42 and p.y > -0.08 and c[0] > lo and c.min() > lo * 0.55
            and abs(c[0] - c[1]) < 0.07 and c.max() - c.min() < 0.27)
bm.faces.ensure_lookup_table()
cand = {f.index for f in bm.faces if pale(f)}
comps = []; seen = set()
for i in cand:
    if i in seen: continue
    st = [bm.faces[i]]; seen.add(i); comp = []
    while st:
        f = st.pop(); comp.append(f)
        for e in f.edges:
            for g in e.link_faces:
                if g.index in cand and g.index not in seen: seen.add(g.index); st.append(g)
    comps.append(comp)
comps.sort(key=len, reverse=True)
slab = set(comps[0]) if comps else set()
# un anneau de plus avec un seuil plus large (les bords de la dalle)
for _ in range(2):
    ring = {g for f in slab for e in f.edges for g in e.link_faces if g not in slab and pale(g, 0.26)}
    slab |= ring
print('dalle', len(slab), [len(c) for c in comps[:5]], flush=True)
if DEBUG:
    for f in slab: f.material_index = 1
else:
    edges = {e for f in slab for e in f.edges}
    bmesh.ops.delete(bm, geom=list(slab), context='FACES_ONLY')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    # boucher les trous laissés dans la mousse ; les nouvelles faces prennent les UV d'une voisine
    bnd = [e for e in bm.edges if e.is_boundary]
    res = bmesh.ops.holes_fill(bm, edges=bnd, sides=0)
    for f in res['faces']:
        nb = next((g for e in f.edges for g in e.link_faces if g is not f and g not in res['faces']), None)
        if nb is None: continue
        u = sum((Vector(l[uvl].uv) for l in nb.loops), Vector((0, 0))) / len(nb.loops)
        for l in f.loops: l[uvl].uv = u
    bmesh.ops.triangulate(bm, faces=res['faces'])
    print('trous', len(res['faces']), flush=True)
bm.to_mesh(me); bm.free()

# --- ombrage lisse, pieds au sol, taille
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
zs = [v.co.z for v in me.vertices]; h = max(zs) - min(zs)
k = 2.4 / h
for v in me.vertices: v.co = Vector((v.co.x * k, v.co.y * k, (v.co.z - min(zs)) * k))
xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]
print('taille', round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2), 2.4, flush=True)
o.name = 'TrollDesBois'; me.name = 'TrollDesBois'

if DEBUG:
    m2 = bpy.data.materials.new('dalle'); m2.diffuse_color = (1, 0, 0, 1); me.materials.append(m2)
    m2.use_nodes = True; m2.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (1, 0, 0, 1)
if TEX != '-':
    img = bpy.data.images.load(TEX); img.name = 'troll_couleur'
    next(n for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE').image = img
me.materials[0].name = 'TrollDesBois'
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=92, use_selection=False)
