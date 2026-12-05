# Procedural park props rendered like the game's other props: 128x192 (2x the in-game size),
# orthographic 2:1 isometric camera, ground point of the tile centre at pixel (64, 160).
import bpy, bmesh, math, sys, os
from mathutils import Vector
which=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else sys.argv[1]
out=sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
PXM=128/(1.6*math.sqrt(2))       # px per metre at 2x (1 tile = 1.6 m)

def mat(name,col,rough=0.5,metal=0.0,tex=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if tex=='wood':
        w=nt.nodes.new('ShaderNodeTexWave'); w.wave_type='BANDS'; w.bands_direction='Z' if False else 'X'
        w.inputs['Scale'].default_value=3.0; w.inputs['Distortion'].default_value=6; w.inputs['Detail'].default_value=4
        tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,1,8)
        nt.links.new(tc.outputs['Object'],mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'],w.inputs['Vector'])
        r=nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color=(col[0]*0.7,col[1]*0.7,col[2]*0.7,1); r.color_ramp.elements[1].color=(*col,1)
        nt.links.new(w.outputs['Fac'],r.inputs['Fac']); nt.links.new(r.outputs['Color'],b.inputs['Base Color'])
    return m

def obj(name,bm,m,smooth=False):
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth:
        for p in me.polygons: p.use_smooth=True
    o=bpy.data.objects.new(name,me); sc.collection.objects.link(o); o.data.materials.append(m); return o

def box(name,c,s,m,bevel=0.0):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts: v.co=Vector((v.co.x*s[0],v.co.y*s[1],v.co.z*s[2]))
    if bevel: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bevel,segments=2,affect='EDGES')
    o=obj(name,bm,m); o.location=c   # rotations then turn the box about its own centre
    return o

def cyl(name,c,r,h,m,seg=32,r2=None):
    bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=seg,radius1=r,radius2=r if r2 is None else r2,depth=h)
    for v in bm.verts: v.co+=Vector(c)+Vector((0,0,h/2))
    return obj(name,bm,m,smooth=True)

if which=='bin':
    green=mat('vert',(0.10,0.26,0.15),0.45,0.6); black=mat('noir',(0.02,0.02,0.02),0.4,0.7); liner=mat('sac',(0.05,0.05,0.05),0.3)
    cyl('socle',(0,0,0),0.30,0.06,black)
    # vertical slats around a dark liner
    cyl('sac',(0,0,0.06),0.255,0.80,liner)
    n=22
    for k in range(n):
        a=2*math.pi*k/n
        b=box(f'latte{k}',(0.27*math.cos(a),0.27*math.sin(a),0.47),(0.035,0.05,0.82),green,bevel=0.008)
        b.rotation_euler=(0,0,a)
    for z in (0.16,0.80):
        bm=bmesh.new(); bmesh.ops.create_circle(bm,segments=48,radius=0.30)
        o=obj('cercle',bm,black); o.location=(0,0,z)
        mod=o.modifiers.new('s','SKIN')
        bpy.context.view_layer.objects.active=o
        for v in o.data.skin_vertices[0].data: v.radius=(0.022,0.022)
    cyl('couvercle',(0,0,0.88),0.31,0.05,black)
    cyl('dome',(0,0,0.93),0.29,0.12,black,r2=0.12)
    cyl('poignee',(0,0,1.05),0.05,0.04,green)
else:  # toilets cabin
    wood=mat('bois',(0.55,0.36,0.20),0.7,tex='wood'); roof=mat('toit',(0.07,0.13,0.09),0.6,0.0)
    trim=mat('montant',(0.36,0.22,0.12),0.7,tex='wood'); white=mat('blanc',(0.9,0.9,0.88),0.4)
    blue=mat('bleu',(0.10,0.30,0.65),0.4); W,D,H=1.10,1.10,2.10
    box('sol',(0,0,0.05),(W+0.1,D+0.1,0.10),trim,0.01)
    # plank walls
    for side in range(4):
        a=side*math.pi/2; nx,ny=math.cos(a),math.sin(a)
        for k in range(7):
            t=-W/2+W*(k+0.5)/7
            px,py=nx*W/2+(-ny)*t, ny*D/2+nx*t
            b=box(f'planche{side}_{k}',(px,py,0.1+H/2),(0.04,W/7-0.008,H),wood,0.006); b.rotation_euler=(0,0,a)
    for sx in (-1,1):
        for sy in (-1,1): box('montant',(sx*W/2,sy*D/2,0.1+H/2),(0.09,0.09,H+0.02),trim,0.01)
    # sloped roof (higher at the back)
    r=box('toit',(0,0.0,0.1+H+0.12),(W+0.22,D+0.26,0.06),roof,0.01); r.rotation_euler=(math.radians(-8),0,0)
    # door on the front (-y side), with frame, handle and a WC plaque
    box('porte',(0,-D/2-0.03,0.1+0.95),(0.70,0.04,1.85),trim,0.01)
    box('poignee',(0.25,-D/2-0.07,1.05),(0.04,0.05,0.12),white,0.01)
    box('plaque',(0,-D/2-0.06,1.75),(0.36,0.02,0.24),blue,0.01)
    # "WC" letters
    bpy.ops.object.text_add(location=(0,-D/2-0.075,1.75)); tx=bpy.context.object; tx.data.body='WC'
    tx.data.align_x='CENTER'; tx.data.align_y='CENTER'; tx.data.size=0.17; tx.data.extrude=0.005
    tx.rotation_euler=(math.radians(90),0,0); tx.data.materials.append(white)
    # small vent moon on the side door top
    box('aeration',(0,-D/2-0.05,1.98-0.07),(0.5,0.02,0.05),roof)

# camera: orthographic 2:1 isometric, looking from (+x, -y)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=192/PXM; cam.data.shift_y=(160-96)/192
E=math.radians(30); A=math.radians(45); d=20
cam.location=Vector((d*math.cos(E)*math.sin(A),-d*math.cos(E)*math.cos(A),d*math.sin(E)))
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); sc.collection.objects.link(sun)
sun.data.energy=4.0; sun.data.angle=math.radians(4)
sun.rotation_euler=Vector((0.25,-1.0,1.4)).to_track_quat('Z','Y').to_euler()
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(0.55,0.62,0.70,1); w.node_tree.nodes['Background'].inputs[1].default_value=1.6
sc.render.engine='CYCLES'; sc.cycles.samples=96; sc.cycles.use_denoising=True
sc.render.film_transparent=True; sc.render.resolution_x=512; sc.render.resolution_y=768
sc.view_settings.view_transform='Standard'
sc.render.filepath=os.path.abspath(out); bpy.ops.render.render(write_still=True)
