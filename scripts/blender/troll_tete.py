"""tete.py -- <troll.glb> <sortie.glb> : remplace le visage par une tête sculptée (vieux troll bourru)"""
import bpy, bmesh, math, sys
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
a=sys.argv[sys.argv.index('--')+1:]; IN,OUT=a[0],a[1]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=IN)
sc=bpy.context.scene
troll=[o for o in sc.objects if o.type=='MESH'][0]
for o in list(sc.objects):
    if o!=troll: bpy.data.objects.remove(o)
# ---------- forme : union de volumes, lissée, puis orbites et bouche creusées ----------
parts=[]
K=0.92; O=Vector((0,-0.5,1.78)); OFF=Vector((0,0.0,0.0))
def tp(c): return tuple(O+(Vector(c)-O)*K+OFF)
def tr(r): return tuple(x*K for x in r)
def ell(c,r,seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=seg//2,radius=1,location=tp(c))
    o=bpy.context.object; o.scale=tr(r); bpy.ops.object.transform_apply(scale=True); return o
P=[((0,-0.56,1.80),(0.24,0.18,0.30)),     # masque du visage
   ((0,-0.66,1.92),(0.22,0.08,0.055)),     # arcades lourdes
   ((0,-0.74,1.83),(0.045,0.05,0.075)),    # arête du nez
   ((0,-0.84,1.745),(0.085,0.08,0.08)),    # nez bulbeux tombant
   ((0,-0.73,1.69),(0.15,0.07,0.045)),     # museau
   ((0,-0.77,1.645),(0.13,0.05,0.035)),    # lèvre inférieure avancée
   ((0,-0.68,1.62),(0.19,0.09,0.08)),      # mâchoire
   ((0,-0.66,1.52),(0.13,0.07,0.08)),      # menton
   ((0,-0.44,1.90),(0.29,0.27,0.32)),      # crâne : comble le capuchon
   ((0,-0.50,1.56),(0.20,0.16,0.12))]      # cou / dessous de la mâchoire
for sx in (-1,1):
    P+=[((sx*0.14,-0.66,1.76),(0.10,0.08,0.08)),    # pommettes
        ((sx*0.19,-0.58,1.63),(0.09,0.09,0.10)),    # bajoues
        ((sx*0.065,-0.80,1.722),(0.045,0.045,0.04)),# ailes du nez
        ((sx*0.10,-0.732,1.866),(0.060,0.040,0.028)),# paupières lourdes
        ((sx*0.10,-0.718,1.818),(0.05,0.03,0.02)),  # poches sous les yeux
        ((sx*0.20,-0.52,1.80),(0.08,0.14,0.18))]    # tempes
parts=[ell(c,r) for c,r in P]
for o in bpy.context.scene.objects: o.select_set(o in parts)
bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join(); head=bpy.context.object; head.name='Tete'
head.data.transform(head.matrix_world); head.matrix_world.identity()
md=head.modifiers.new('r','REMESH'); md.mode='VOXEL'; md.voxel_size=0.005; bpy.ops.object.modifier_apply(modifier='r')
md=head.modifiers.new('sm','SMOOTH'); md.factor=0.8; md.iterations=18; bpy.ops.object.modifier_apply(modifier='sm')
cut=[ell((sx*0.10,-0.757,1.85),(0.043,0.043,0.040)) for sx in (-1,1)]+[ell((0,-0.80,1.668),(0.12,0.07,0.010),48)]
for c in cut:
    bpy.context.view_layer.objects.active=head
    bo=head.modifiers.new('b','BOOLEAN'); bo.operation='DIFFERENCE'; bo.object=c; bo.solver='EXACT'
    bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(c)
md=head.modifiers.new('r','REMESH'); md.mode='VOXEL'; md.voxel_size=0.004; bpy.ops.object.modifier_apply(modifier='r')
md=head.modifiers.new('sm','SMOOTH'); md.factor=0.5; md.iterations=4; bpy.ops.object.modifier_apply(modifier='sm')
me=head.data
# ---------- rides, plis, grain de peau ----------
for v in me.vertices:
    n=v.normal; p=O+(v.co-OFF-O)/K
    off=0
    # rides du front (horizontales, ondulées)
    if p.z>1.95 and p.y<-0.45:
        k=min(1,(p.z-1.95)/0.04)*max(0,1-(p.z-2.08)/0.05)
        off-=0.0016*k*max(0,math.sin((p.z+0.012*math.sin(p.x*14)+0.006*noise.noise(p*20))*120))**2
    # pattes d'oie
    for s in (-1,1):
        d=Vector((p.x-s*0.17,0,p.z-1.85)).length
        if d<0.07 and p.y<-0.55: off-=0.0025*(1-d/0.07)*max(0,math.sin(math.atan2(p.z-1.85,(p.x-s*0.17)*s)*9))**4
    # pli naso-labial
    for s in (-1,1):
        q=Vector((p.x-s*(0.10+0.6*(1.76-p.z)*0.4),0,0)).length
        if 1.66<p.z<1.78 and p.y<-0.66 and q<0.02: off-=0.006*(1-q/0.02)
    off+=0.0012*noise.fractal(p*45,1.0,2.0,4)+0.0015*noise.noise(p*9)   # peau grumeleuse, verrues
    w=noise.voronoi(p*26)[0][0]
    if w<0.05 and noise.noise(p*5)>0.45: off+=0.004*(1-w/0.05)               # verrues
    v.co=v.co+n*off
me.update()
bpy.ops.object.shade_smooth()
# copie haute définition (pour la carte de normales), puis décimation
hi=head.copy(); hi.data=head.data.copy(); sc.collection.objects.link(hi); hi.hide_render=True
nf=len(head.data.polygons)
md=head.modifiers.new('d','DECIMATE'); md.ratio=14000/nf
bpy.context.view_layer.objects.active=head; bpy.ops.object.modifier_apply(modifier='d')
print('tete faces',nf,'->',len(head.data.polygons))
# yeux
eyes=[]
for s in (-1,1):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=16,radius=0.030*K,location=tp((s*0.10,-0.716,1.848)))
    e=bpy.context.object; e.rotation_euler=(math.radians(90),0,0); bpy.ops.object.transform_apply(rotation=True); bpy.ops.object.shade_smooth(); eyes.append(e)
# défenses inférieures courtes, un peu courbées
tusks=[]
for s in (-1,1):
    bpy.ops.mesh.primitive_cone_add(vertices=16,radius1=0.030*K,radius2=0.006,depth=0.125*K,location=(0,0,0))
    t=bpy.context.object; tm=t.data
    for v in tm.vertices:
        h=(v.co.z+0.0625*K)/(0.125*K); v.co.y-=0.022*h*h
    t.rotation_euler=(math.radians(-8),math.radians(s*-14),0); t.location=tp((s*0.088,-0.795,1.672))
    bpy.ops.object.transform_apply(location=True,rotation=True); bpy.ops.object.shade_smooth(); tusks.append(t)
print('tete verts',len(me.vertices))
# ---------- matériaux procéduraux puis cuisson ----------
def nodes(mat):
    mat.use_nodes=True; nt=mat.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    return nt,nt.nodes,nt.links
def mk_ramp(N,Lk,inp,stops):
    r=N.new('ShaderNodeValToRGB'); e=r.color_ramp
    for i,(pos,col) in enumerate(stops):
        el_=e.elements[i] if i<2 else e.elements.new(pos); el_.position=pos; el_.color=(*col,1)
    Lk.new(inp,r.inputs[0]); return r.outputs[0]
def mix(N,Lk,a,b,fac,mode='MIX'):
    m=N.new('ShaderNodeMix'); m.data_type='RGBA'; m.blend_type=mode
    if isinstance(fac,float): m.inputs['Factor'].default_value=fac
    else: Lk.new(fac,m.inputs['Factor'])
    for i,x in ((6,a),(7,b)):
        if isinstance(x,tuple): m.inputs[i].default_value=(*x,1)
        else: Lk.new(x,m.inputs[i])
    return m.outputs[2]
def tex_noise(N,Lk,tc,scale,det=6,rough=0.6):
    t=N.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=det; t.inputs['Roughness'].default_value=rough
    Lk.new(tc.outputs['Object'],t.inputs['Vector']); return t
def sep(N,Lk,c):
    s_=N.new('ShaderNodeSeparateColor'); Lk.new(c,s_.inputs[0]); return s_.outputs[0]
# peau
skin=bpy.data.materials.new('peau_proc'); nt,N,Lk=nodes(skin)
out=N.new('ShaderNodeOutputMaterial'); em=N.new('ShaderNodeEmission'); Lk.new(em.outputs[0],out.inputs[0])
tc=N.new('ShaderNodeTexCoord'); geo=N.new('ShaderNodeNewGeometry')
n1=tex_noise(N,Lk,tc,6)
col=mk_ramp(N,Lk,n1.outputs['Fac'],[(0.3,(0.10,0.065,0.028)),(0.7,(0.21,0.13,0.06))])    # beige-olive comme le corps
# rougeur : nez, joues, bord des paupières
sepp=N.new('ShaderNodeSeparateXYZ'); Lk.new(tc.outputs['Object'],sepp.inputs[0])
def blob(cx,cy,cz,r):
    v=N.new('ShaderNodeVectorMath'); v.operation='DISTANCE'; Lk.new(tc.outputs['Object'],v.inputs[0]); v.inputs[1].default_value=tp((cx,cy,cz))
    m=N.new('ShaderNodeMapRange'); Lk.new(v.outputs['Value'],m.inputs[0]); m.inputs[1].default_value=r*K; m.inputs[2].default_value=0; return m.outputs[0]
red=N.new('ShaderNodeMath'); red.operation='MAXIMUM'; Lk.new(blob(0,-0.83,1.75,0.11),red.inputs[0]); Lk.new(blob(0.15,-0.66,1.76,0.08),red.inputs[1])
red2=N.new('ShaderNodeMath'); red2.operation='MAXIMUM'; Lk.new(red.outputs[0],red2.inputs[0]); Lk.new(blob(-0.15,-0.66,1.76,0.08),red2.inputs[1])
col=mix(N,Lk,col,(0.30,0.075,0.04),red2.outputs[0])
# lèvres plus sombres
col=mix(N,Lk,col,(0.09,0.035,0.025),blob(0,-0.77,1.66,0.09))
# taches de vieillesse
n2=tex_noise(N,Lk,tc,30,4,0.5); sp=mk_ramp(N,Lk,n2.outputs['Fac'],[(0.62,(0,0,0)),(0.7,(0.6,0.6,0.6))])
col=mix(N,Lk,col,(0.14,0.10,0.05),sep(N,Lk,sp))
# cavités sombres (AO + pointiness)
ao=N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value=0.03; ao.samples=16
col=mix(N,Lk,col,mk_ramp(N,Lk,ao.outputs['AO'],[(0.0,(0.5,0.5,0.5)),(1.0,(1,1,1))]),1.0,'MULTIPLY')
col=mix(N,Lk,col,mk_ramp(N,Lk,geo.outputs['Pointiness'],[(0.45,(0.6,0.6,0.6)),(0.5,(1,1,1)),(0.56,(1.25,1.2,1.1))]),1.0,'MULTIPLY')
# mousse : sur le crâne, sourcils broussailleux
n3=tex_noise(N,Lk,tc,8,8,0.7)
top=N.new('ShaderNodeMath'); top.operation='MULTIPLY_ADD'; Lk.new(sepp.outputs['Z'],top.inputs[0]); top.inputs[1].default_value=5.0; top.inputs[2].default_value=-5.0*(O.z+(1.96-O.z)*K)   # >0 au-dessus de z=2.0
brow=N.new('ShaderNodeMath'); brow.operation='MAXIMUM'
for s in (-1,1):
    b=blob(s*0.10,-0.69,1.91,0.08); m_=N.new('ShaderNodeMath'); m_.operation='MAXIMUM'
    Lk.new(b,m_.inputs[0]); Lk.new(brow.outputs[0] if s==1 else blob(9,9,9,0.01),m_.inputs[1]); brow=m_
mm=N.new('ShaderNodeMath'); mm.operation='MAXIMUM'; Lk.new(top.outputs[0],mm.inputs[0]); Lk.new(brow.outputs[0],mm.inputs[1])
for (bx,by,bz,br) in [(0,-0.66,1.49,0.15),(0.17,-0.58,1.55,0.10),(-0.17,-0.58,1.55,0.10)]:
    m2=N.new('ShaderNodeMath'); m2.operation='MAXIMUM'; Lk.new(mm.outputs[0],m2.inputs[0]); Lk.new(blob(bx,by,bz,br),m2.inputs[1]); mm=m2
jag=N.new('ShaderNodeMath'); jag.operation='MULTIPLY_ADD'; Lk.new(n3.outputs['Fac'],jag.inputs[0]); jag.inputs[1].default_value=0.9; Lk.new(mm.outputs[0],jag.inputs[2])
mask=mk_ramp(N,Lk,jag.outputs[0],[(0.55,(0,0,0)),(1.05,(1,1,1))])
n4=tex_noise(N,Lk,tc,60,10,0.8)
moss=mk_ramp(N,Lk,n4.outputs['Fac'],[(0.3,(0.09,0.09,0.012)),(0.5,(0.26,0.25,0.035)),(0.75,(0.48,0.42,0.07))])
col=mix(N,Lk,col,moss,sep(N,Lk,mask))
Lk.new(col,em.inputs[0])
# yeux : blanc jauni, iris ambre, pupille
eye=bpy.data.materials.new('oeil_proc'); nt,N,Lk=nodes(eye)
out=N.new('ShaderNodeOutputMaterial'); em=N.new('ShaderNodeEmission'); Lk.new(em.outputs[0],out.inputs[0])
tc=N.new('ShaderNodeTexCoord'); g=N.new('ShaderNodeSeparateXYZ'); Lk.new(tc.outputs['Generated'],g.inputs[0])
# coordonnée "Generated" : y=0 à l'avant de la sphère (tournée vers -y)
d=N.new('ShaderNodeVectorMath'); d.operation='DISTANCE'; Lk.new(tc.outputs['Normal'],d.inputs[0]); d.inputs[1].default_value=(0,-1,0)
col=mk_ramp(N,Lk,d.outputs['Value'],[(0.0,(0.005,0.004,0.003)),(0.20,(0.005,0.004,0.003)),(0.23,(0.40,0.20,0.03)),(0.50,(0.22,0.10,0.015)),(0.55,(0.05,0.03,0.01)),(0.60,(0.42,0.36,0.22)),(1.4,(0.30,0.16,0.10))])
Lk.new(col,em.inputs[0])
# défenses : ivoire jauni
ivo=bpy.data.materials.new('ivoire'); ivo.use_nodes=True; b=ivo.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value=(0.62,0.52,0.32,1); b.inputs['Roughness'].default_value=0.45
# UV + cuisson (couleur)
def bake(obj,mat,size,name):
    for o in sc.objects: o.select_set(False)
    bpy.context.view_layer.objects.active=obj; obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=0.01); bpy.ops.object.mode_set(mode='OBJECT')
    obj.data.materials.clear(); obj.data.materials.append(mat)
    img=bpy.data.images.new(name,size,size); ti=mat.node_tree.nodes.new('ShaderNodeTexImage'); ti.image=img; mat.node_tree.nodes.active=ti
    sc.render.engine='CYCLES'; sc.cycles.samples=16; sc.render.bake.margin=8; sc.render.bake.use_selected_to_active=False
    bpy.ops.object.bake(type='EMIT')
    fm=bpy.data.materials.new(name); fm.use_nodes=True; fn=fm.node_tree.nodes; t2=fn.new('ShaderNodeTexImage'); t2.image=img
    bs=fn['Principled BSDF']; fm.node_tree.links.new(t2.outputs[0],bs.inputs['Base Color']); bs.inputs['Roughness'].default_value=0.7 if name!='Yeux' else 0.15
    bs.inputs['Metallic'].default_value=0
    if name=='Visage':
        nimg=bpy.data.images.new('VisageN',size,size); nimg.colorspace_settings.name='Non-Color'
        tn=mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image=nimg; mat.node_tree.nodes.active=tn
        hi.hide_render=False; hi.select_set(True); obj.select_set(True); bpy.context.view_layer.objects.active=obj
        sc.render.bake.use_selected_to_active=True; sc.render.bake.cage_extrusion=0.01; sc.render.bake.max_ray_distance=0.02
        bpy.ops.object.bake(type='NORMAL'); sc.render.bake.use_selected_to_active=False; hi.select_set(False); hi.hide_render=True
        t3=fn.new('ShaderNodeTexImage'); t3.image=nimg; nm=fn.new('ShaderNodeNormalMap')
        fm.node_tree.links.new(t3.outputs[0],nm.inputs['Color']); fm.node_tree.links.new(nm.outputs[0],bs.inputs['Normal'])
        nimg.filepath_raw=OUT.replace('.glb','_VisageN.png'); nimg.file_format='PNG'; nimg.save()
    obj.data.materials.clear(); obj.data.materials.append(fm)
    img.filepath_raw=OUT.replace('.glb',f'_{name}.png'); img.file_format='PNG'; img.save()
bake(head,skin,1024,'Visage')
for o in sc.objects: o.select_set(False)
for e in eyes: e.select_set(True)
bpy.context.view_layer.objects.active=eyes[0]; bpy.ops.object.join(); eo=bpy.context.object
bake(eo,eye,256,'Yeux')
for o in sc.objects: o.select_set(False)
for t in tusks: t.select_set(True); t.data.materials.append(ivo)
bpy.context.view_layer.objects.active=tusks[0]; bpy.ops.object.join(); to=bpy.context.object
# ---------- retire l'ancien visage caché dans la nouvelle tête ----------
bm=bmesh.new(); bm.from_mesh(hi.data); bvh=BVHTree.FromBMesh(bm)
tm=troll.data; kill=[]
for v in tm.vertices:
    p=troll.matrix_world@v.co
    if p.z<1.45 or p.z>2.3 or abs(p.x)>0.45 or p.y>-0.2: continue
    loc,nrm,i,dist=bvh.find_nearest(p)
    if loc is None: continue
    inside=(p-loc).dot(nrm)<0.004 and (p.y<-0.60 or p.z<1.75)
    front=abs(p.x)<0.27 and 1.56<p.z<2.04 and p.y<-0.56
    if inside or front: kill.append(v.index)
bm2=bmesh.new(); bm2.from_mesh(tm); bm2.verts.ensure_lookup_table()
bmesh.ops.delete(bm2,geom=[bm2.verts[i] for i in kill],context='VERTS'); bm2.to_mesh(tm); tm.update()
print('ancien visage retiré',len(kill))
bpy.data.objects.remove(hi)
# ---------- tout joindre ----------
for o in sc.objects: o.select_set(False)
for o in (head,eo,to,troll): o.select_set(True)
bpy.context.view_layer.objects.active=troll; bpy.ops.object.join(); troll.name='TrollDesBois'
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=92)
print('ok')
