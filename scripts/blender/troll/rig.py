import bpy, math
from mathutils import Vector
from mathutils.kdtree import KDTree
S='/tmp/claude-0/-home-user/d2b1631a-95a8-5d17-a588-e63f92cdcee3/scratchpad/troll/'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=S+'troll-tete.glb')
body=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
for o in list(bpy.context.scene.objects):
    if o!=body: bpy.data.objects.remove(o)
bpy.context.view_layer.objects.active=body; body.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
body.name='TrollDesBois'
arm=bpy.data.armatures.new('TrollRig'); ao=bpy.data.objects.new('TrollRig',arm)
bpy.context.scene.collection.objects.link(ao)
bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
E=arm.edit_bones
def bone(n,h,t,par=None,conn=False,deform=True,roll=0):
    b=E.new(n); b.head=h; b.tail=t; b.use_deform=deform; b.roll=roll
    if par: b.parent=E[par]; b.use_connect=conn
    return b
bone('Root',(0,0,0),(0,0.4,0),deform=False)
bone('Hanches',(0,0.14,1.0),(0,0.14,1.25),'Root')
bone('Dos',(0,0.14,1.25),(0,0.12,1.55),'Hanches',True)
bone('Poitrine',(0,0.12,1.55),(0,0.02,1.85),'Dos',True)
bone('Cou',(0,0.02,1.85),(0,-0.28,1.9),'Poitrine',True)
bone('Tete',(0,-0.28,1.9),(0,-0.36,2.22),'Cou',True)
bone('Machoire',(0,-0.36,1.79),(0,-0.70,1.66),'Tete')
for s,sx in (('L',1),('R',-1)):
    bone('Clavicule.'+s,(sx*0.15,0.08,1.78),(sx*0.62,0.15,1.62),'Poitrine')
    bone('Bras.'+s,(sx*0.62,0.15,1.62),(sx*1.03,0.15,1.2),'Clavicule.'+s,True)
    bone('AvantBras.'+s,(sx*1.03,0.15,1.2),(sx*1.15,-0.12,0.8),'Bras.'+s,True)
    bone('Main.'+s,(sx*1.15,-0.12,0.8),(sx*1.18,-0.25,0.42),'AvantBras.'+s,True)
    bone('Cuisse.'+s,(sx*0.30,0.12,1.0),(sx*0.45,0.0,0.58),'Hanches')
    bone('Jambe.'+s,(sx*0.45,0.0,0.58),(sx*0.48,0.10,0.22),'Cuisse.'+s,True)
    bone('Pied.'+s,(sx*0.48,0.10,0.22),(sx*0.48,-0.35,0.08),'Jambe.'+s,True)
    bone('Orteils.'+s,(sx*0.48,-0.35,0.08),(sx*0.48,-0.66,0.05),'Pied.'+s,True)
bpy.ops.object.mode_set(mode='OBJECT')
# poids : distance aux os (segments), normalisés, puis lissés sur le maillage
import numpy as np
DEF=[b for b in arm.bones if b.use_deform]
H=np.array([tuple(b.head_local) for b in DEF]); T=np.array([tuple(b.tail_local) for b in DEF])
me=body.data; V=me.vertices
P=np.array([tuple(v.co) for v in V])
d=np.zeros((len(P),len(DEF)))
for j in range(len(DEF)):
    ab=T[j]-H[j]; t=np.clip(((P-H[j])@ab)/(ab@ab),0,1)
    d[:,j]=np.linalg.norm(P-(H[j]+t[:,None]*ab),axis=1)
# les os du centre (colonne) ont un rayon plus grand : le corps est épais
rad={'Hanches':1.6,'Dos':1.8,'Poitrine':1.8,'Cou':1.2,'Tete':1.3,'Machoire':0.6}
for j,b in enumerate(DEF): d[:,j]/=rad.get(b.name,1.0)
dmin=d.min(1,keepdims=True)
w=np.where(d<dmin*1.5+0.02,(dmin+0.01)**4/(d+0.01)**4,0)
w/=w.sum(1,keepdims=True)
for j,b in enumerate(DEF):
    g=body.vertex_groups.new(name=b.name)
    for i in np.nonzero(w[:,j]>0.01)[0]: g.add([int(i)],float(w[i,j]),'REPLACE')
for o in bpy.context.scene.objects: o.select_set(False)
bpy.context.view_layer.objects.active=body; body.select_set(True)
bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
bpy.ops.object.vertex_group_smooth(group_select_mode='ALL',factor=0.5,repeat=6,expand=0.0)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
bpy.ops.object.mode_set(mode='OBJECT')
vg=body.vertex_groups
# zones permises : un os ne tire que les sommets plausibles (côté, hauteur)
def allowed(name,x,y,z):
    base,_,side=name.partition('.')
    if abs(x)>0.78 and z<1.45 and base not in ('Bras','AvantBras','Main'): return False
    if side=='L' and x<-0.05: return False
    if side=='R' and x>0.05: return False
    ax=abs(x)
    if base=='Main': return z>0.28 and ax>0.62
    if base=='AvantBras': return z>0.45 and ax>0.6
    if base=='Bras': return z>0.85 and ax>0.35
    if base=='Clavicule': return z>1.35
    if base in ('Cuisse','Jambe','Pied','Orteils'): return z<1.15 and ax<0.85
    if base in ('Tete','Machoire'): return z>1.2 and ax<0.75
    if base=='Cou': return z>1.45 and ax<0.8
    if base=='Poitrine': return z>1.0
    if base=='Dos': return z>0.8
    if base=='Hanches': return z<1.6
    return True
nm={g.index:g.name for g in vg}; DI={b.name:j for j,b in enumerate(DEF)}; nfz=0
for v in me.vertices:
    x,y,z=v.co; bad=[g for g in v.groups if not allowed(nm[g.group],x,y,z)]
    if not bad: continue
    for g in bad: vg[nm[g.group]].remove([v.index])
    tot=sum(g.weight for g in v.groups)
    if tot<1e-4:
        ok=[j for j,b in enumerate(DEF) if allowed(b.name,x,y,z)] or list(range(len(DEF)))
        j=min(ok,key=lambda j:d[v.index,j]); vg[DEF[j].name].add([v.index],1.0,'REPLACE')
    else:
        for g in v.groups: g.weight/=tot
    nfz+=1
print('zones corrigées',nfz)
def setonly(idx,name):
    for i in idx:
        for g in list(V[i].groups): vg[g.group].remove([i])
        vg[name].add([i],1.0,'REPLACE')
# la pierre est rigide, fixée à la poitrine
pm=[i for i,m in enumerate(me.materials) if m.name.startswith('Pierre')][0]
stone=set()
for p in me.polygons:
    if p.material_index==pm: stone.update(p.vertices)
setonly(stone,'Poitrine'); print('pierre',len(stone))
# mâchoire : sous la ligne de la bouche, devant, au centre (la barbe suit)
def ssf(a,b,t):
    t=min(1,max(0,(t-a)/(b-a))); return t*t*(3-2*t)
jg=vg['Machoire']; tg=vg['Tete']; n=0
for v in V:
    x,y,z=v.co
    if v.index in stone: continue
    hw=sum(g.weight for g in v.groups if g.group in (tg.index,jg.index,vg['Cou'].index))
    if hw<0.4: continue
    w=ssf(-0.40,-0.55,y)*(1-ssf(1.668,1.690,z))*ssf(0.32,0.22,abs(x))
    if w<=0.001: continue
    n+=1
    for g in list(v.groups):
        if g.group!=jg.index: g.weight*=(1-w)
    jg.add([v.index],w,'REPLACE')
print('jaw',n)
def matverts(prefix):
    ids=[i for i,m in enumerate(me.materials) if m.name.startswith(prefix)]; r=set()
    for p in me.polygons:
        if p.material_index in ids: r.update(p.vertices)
    return r
setonly(matverts('ivoire'),'Machoire'); setonly(matverts('Yeux'),'Tete')
md=body.modifiers.new('Armature','ARMATURE'); md.object=ao; body.parent=ao
print('unweighted',sum(1 for v in V if not any(g.weight>0.01 for g in v.groups)))
bpy.ops.wm.save_as_mainfile(filepath=S+'rig/rig0.blend')
