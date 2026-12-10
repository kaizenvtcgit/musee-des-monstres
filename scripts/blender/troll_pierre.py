"""pierre.py -- <troll.glb sans dalle> <sortie.glb> [apercu]
Remplace l'ancienne dalle par une vraie pierre : bloc de schiste éclaté, strates, mousse sur le dessus.
La forme fine est sculptée en haute définition puis cuite (couleur + normales) sur une version légère."""
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix
a=sys.argv[sys.argv.index('--')+1:]; IN,OUT=a[0],a[1]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=IN)
sc=bpy.context.scene
troll=[o for o in sc.objects if o.type=='MESH'][0]
# repère de l'ancienne dalle (analyse PCA des faces retirées)
C=Vector((-0.508,0.125,2.235))
X=Vector((-0.982,-0.034,-0.187)).normalized()
Z=Vector((-0.179,-0.161,0.971)).normalized()
Y=Z.cross(X).normalized(); Z=X.cross(Y).normalized()
L,H,T=1.08,0.62,0.22          # longueur, hauteur, épaisseur
C=C+X*(-0.05)-Z*0.07          # un peu enfoncée dans la mousse
from mathutils import noise
import random
rng=random.Random(7)
# cassures planes (éclats) sur les arêtes du haut et des côtés
CUTS=[]
for i in range(16):
    u=rng.uniform(-0.5,0.5); side=rng.choice((-1,1))
    if i<10:  # arête du haut, face avant ou arrière
        P0=Vector((u*L, side*T*0.5, H*0.5)); n=Vector((rng.uniform(-0.3,0.3), side*rng.uniform(0.6,1.0), rng.uniform(0.6,1.2)))
    else:     # bouts gauche/droite
        P0=Vector((side*L*0.5, rng.uniform(-0.5,0.5)*T, rng.uniform(-0.3,0.4)*H)); n=Vector((side*rng.uniform(0.8,1.2), rng.uniform(-0.8,0.8), rng.uniform(-0.2,0.6)))
    CUTS.append((P0-n.normalized()*rng.uniform(0.02,0.06), n.normalized()))
def forme(me):
    for v in me.vertices:
        p=v.co.copy(); u=p.x/L+0.5; top=p.z/H+0.5
        cut=0.86+0.10*math.sin(u*2.2+0.6)-0.30*max(0,u-0.70)*2.4-0.10*math.exp(-((u-0.33)/0.07)**2)+0.05*noise.noise(Vector((u*7,0,1.3)))
        if top>cut: p.z=(cut-0.5)*H+(top-cut)*H*0.35
        p.y*=(1-0.30*max(0,top))*(1-0.22*(2*u-1)**4)
        p.x*=1-0.10*max(0,top-0.4)
        for P0,n in CUTS:
            d=(p-P0).dot(n)
            if d>0: p-=n*d*0.92
        v.co=p
    me.update()
def detail(me,fin):
    for v in me.vertices:
        p=v.co; n=v.normal
        off=0.040*noise.fractal(p*2.2,0.9,2.0,3)
        if fin:
            off+=0.007*math.sin(p.z*55+6*noise.noise(p*2.5))*(0.6+noise.noise(p*5))+0.006*noise.fractal(p*28,1.0,2.0,4)+0.012*noise.fractal(p*8,0.8,2.0,4)
        v.co=p+n*off
    me.update()
def bloc(name,lvl,fin):
    bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.name=name
    o.scale=(L,T,H); bpy.ops.object.transform_apply(scale=True)
    bv=o.modifiers.new('b','BEVEL'); bv.width=0.05; bv.segments=2
    m=o.modifiers.new('s','SUBSURF'); m.levels=m.render_levels=lvl
    for k in ('b','s'): bpy.ops.object.modifier_apply(modifier=k)
    forme(o.data); detail(o.data,fin); bpy.ops.object.shade_smooth(); return o
hi=bloc('haut',5,True)
lo=bloc('Pierre',3,True)
bpy.ops.object.select_all(action='DESELECT'); lo.select_set(True); bpy.context.view_layer.objects.active=lo
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=0.02); bpy.ops.object.mode_set(mode='OBJECT')
print('pierre tris', sum(len(p.vertices)-2 for p in lo.data.polygons), 'haut', len(hi.data.polygons))
# matériau de cuisson (procédural, sur la version haute)
mat=bpy.data.materials.new('pierre_proc'); mat.use_nodes=True; nt=mat.node_tree; N=nt.nodes; Lk=nt.links
for n in list(N): N.remove(n)
out=N.new('ShaderNodeOutputMaterial'); em=N.new('ShaderNodeEmission'); Lk.new(em.outputs[0],out.inputs[0])
geo=N.new('ShaderNodeNewGeometry'); tc=N.new('ShaderNodeTexCoord')
def noise_tex(scale,detail=6,rough=0.6):
    t=N.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=detail; t.inputs['Roughness'].default_value=rough
    Lk.new(tc.outputs['Object'],t.inputs['Vector']); return t
def ramp(inp,stops):
    r=N.new('ShaderNodeValToRGB'); e=r.color_ramp
    for i,(pos,col) in enumerate(stops):
        el=e.elements[i] if i<2 else e.elements.new(pos); el.position=pos; el.color=(*col,1)
    Lk.new(inp,r.inputs[0]); return r
def mix(a,b,fac,mode='MIX'):
    m=N.new('ShaderNodeMix'); m.data_type='RGBA'; m.blend_type=mode
    Lk.new(fac,m.inputs['Factor']); Lk.new(a,m.inputs[6]); Lk.new(b,m.inputs[7]); return m.outputs[2]
n1=noise_tex(3.0); roche=ramp(n1.outputs['Fac'],[(0.3,(0.032,0.031,0.024)),(0.5,(0.065,0.060,0.045)),(0.72,(0.11,0.10,0.078))]).outputs[0]
n2=noise_tex(14.0,8,0.7); var=ramp(n2.outputs['Fac'],[(0.3,(0.65,0.68,0.70)),(0.7,(1.3,1.2,1.05))]).outputs[0]
roche=mix(roche,var,one:=N.new('ShaderNodeValue').outputs[0],'MULTIPLY'); one.node.outputs[0].default_value=1.0
ns=noise_tex(1.8,6,0.6); sm=ramp(ns.outputs['Fac'],[(0.45,(0,0,0)),(0.65,(0.55,0.55,0.55))]).outputs[0]
sst=N.new('ShaderNodeSeparateColor'); Lk.new(sm,sst.inputs[0]); oc=N.new('ShaderNodeRGB'); oc.outputs[0].default_value=(0.045,0.06,0.018,1)
roche=mix(roche,oc.outputs[0],sst.outputs[0])
# usure : arêtes saillantes plus claires, creux plus sombres
pt=ramp(geo.outputs['Pointiness'],[(0.44,(0.45,0.45,0.45)),(0.5,(1,1,1)),(0.57,(1.5,1.45,1.35))]).outputs[0]
roche=mix(roche,pt,one,'MULTIPLY')
ao=N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value=0.07; ao.samples=16
aor=ramp(ao.outputs['AO'],[(0.0,(0.25,0.25,0.25)),(1.0,(1,1,1))]).outputs[0]
roche=mix(roche,aor,one,'MULTIPLY')
vc=N.new('ShaderNodeTexVoronoi'); vc.feature='DISTANCE_TO_EDGE'; vc.inputs['Scale'].default_value=5.5; vc.inputs['Randomness'].default_value=0.9
nd=noise_tex(3.0,4,0.5); dv=N.new('ShaderNodeVectorMath'); dv.operation='MULTIPLY_ADD'; Lk.new(nd.outputs['Color'],dv.inputs[0]); dv.inputs[1].default_value=(0.25,0.25,0.25); Lk.new(tc.outputs['Object'],dv.inputs[2]); Lk.new(dv.outputs[0],vc.inputs['Vector'])
fis=ramp(vc.outputs['Distance'],[(0.0,(0.35,0.33,0.30)),(0.025,(1,1,1))]).outputs[0]
nf=noise_tex(2.5); fm=ramp(nf.outputs['Fac'],[(0.5,(0,0,0)),(0.6,(1,1,1))]).outputs[0]
sf=N.new('ShaderNodeSeparateColor'); Lk.new(fm,sf.inputs[0])
fis=mix((lambda r:r.outputs[0])(ramp(one,[(0,(1,1,1)),(1,(1,1,1))])),fis,sf.outputs[0])
roche=mix(roche,fis,one,'MULTIPLY')
# lichen pâle, rare
vor=N.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value=30; Lk.new(tc.outputs['Object'],vor.inputs['Vector'])
n3=noise_tex(5.0); lm=N.new('ShaderNodeMath'); lm.operation='SUBTRACT'; Lk.new(n3.outputs['Fac'],lm.inputs[0]); Lk.new(vor.outputs['Distance'],lm.inputs[1])
lmask=ramp(lm.outputs[0],[(0.52,(0,0,0)),(0.56,(1,1,1))]).outputs[0]
lc=N.new('ShaderNodeRGB'); lc.outputs[0].default_value=(0.32,0.33,0.22,1)
sl=N.new('ShaderNodeSeparateColor'); Lk.new(lmask,sl.inputs[0]); roche=mix(roche,lc.outputs[0],sl.outputs[0])
# mousse : sur le dessus (normale lissée = hauteur relative) et à la base, en plaques irrégulières
sepn=N.new('ShaderNodeSeparateXYZ'); Lk.new(geo.outputs['Normal'],sepn.inputs[0])
sepp=N.new('ShaderNodeSeparateXYZ'); Lk.new(tc.outputs['Object'],sepp.inputs[0])
upm=N.new('ShaderNodeMath'); upm.operation='MULTIPLY'; Lk.new(sepn.outputs['Z'],upm.inputs[0]); upm.inputs[1].default_value=1.08
base=N.new('ShaderNodeMath'); base.operation='MULTIPLY_ADD'; Lk.new(sepp.outputs['Z'],base.inputs[0]); base.inputs[1].default_value=-4.0; base.inputs[2].default_value=-0.25
add=N.new('ShaderNodeMath'); add.operation='MAXIMUM'; Lk.new(upm.outputs[0],add.inputs[0]); Lk.new(base.outputs[0],add.inputs[1])
n4=noise_tex(5.0,10,0.7); jag=N.new('ShaderNodeMath'); jag.operation='MULTIPLY_ADD'; Lk.new(n4.outputs['Fac'],jag.inputs[0]); jag.inputs[1].default_value=0.8; Lk.new(add.outputs[0],jag.inputs[2])
mm=ramp(jag.outputs[0],[(0.98,(0,0,0)),(1.06,(1,1,1))]).outputs[0]
n5=noise_tex(45.0,12,0.8)
mousse=ramp(n5.outputs['Fac'],[(0.3,(0.08,0.105,0.018)),(0.5,(0.15,0.20,0.03)),(0.72,(0.30,0.36,0.06))]).outputs[0]
sepm=N.new('ShaderNodeSeparateColor'); Lk.new(mm,sepm.inputs[0])
col=mix(roche,mousse,sepm.outputs[0])
Lk.new(col,em.inputs[0])
hi.data.materials.clear(); hi.data.materials.append(mat)
# cuisson
img=bpy.data.images.new('pierre_couleur',1024,1024); nimg=bpy.data.images.new('pierre_normales',1024,1024); nimg.colorspace_settings.name='Non-Color'
bm=bpy.data.materials.new('Pierre'); bm.use_nodes=True; bn=bm.node_tree.nodes
ti=bn.new('ShaderNodeTexImage'); ti.image=img; tn=bn.new('ShaderNodeTexImage'); tn.image=nimg
lo.data.materials.clear(); lo.data.materials.append(bm)
sc.render.engine='CYCLES'; sc.cycles.samples=16; sc.cycles.device='CPU'
bk=sc.render.bake; bk.use_selected_to_active=True; bk.cage_extrusion=0.12; bk.max_ray_distance=0.0; bk.margin=8
bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active=lo
bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active=lo
bn.active=ti; bpy.ops.object.bake(type='EMIT'); img.filepath_raw=OUT.replace('.glb','_couleur.png'); img.file_format='PNG'; img.save()
# matériau final
bsdf=bn['Principled BSDF']; bm.node_tree.links.new(ti.outputs[0],bsdf.inputs['Base Color'])
bn.remove(tn)
bsdf.inputs['Roughness'].default_value=0.92; bsdf.inputs['Metallic'].default_value=0
bpy.data.objects.remove(hi)
# place la pierre dans le repère de la dalle, puis la joint au troll
lo.matrix_world=Matrix.Translation(C)@Matrix((X,Y,Z)).transposed().to_4x4()
for v in (X,Y,Z): pass
bpy.ops.object.select_all(action='DESELECT'); lo.select_set(True); bpy.context.view_layer.objects.active=lo
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
troll.select_set(True); bpy.context.view_layer.objects.active=troll; bpy.ops.object.join()
troll.name='TrollDesBois'
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=92)
print('ok')
