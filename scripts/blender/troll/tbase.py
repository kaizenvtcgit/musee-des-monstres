import bpy, math
from mathutils import Vector, Matrix, Quaternion
S='/tmp/claude-0/-home-user/d2b1631a-95a8-5d17-a588-e63f92cdcee3/scratchpad/troll/'
bpy.ops.wm.open_mainfile(filepath=S+'rig/rig0.blend')
ao=bpy.data.objects['TrollRig']; arm=ao.data
B={b.name:b for b in arm.bones}
ORDER=[b.name for b in arm.bones]
REL={b.name:((b.parent.matrix_local.inverted()@b.matrix_local) if b.parent else b.matrix_local.copy()) for b in arm.bones}
LEN={n:b.length for n,b in B.items()}
X=Vector((1,0,0)); Y=Vector((0,1,0)); FWD=Vector((0,-1,0)); UP=Vector((0,0,1))
PI=math.pi; D=math.radians
def ss(a,b,t):
    t=min(1,max(0,(t-a)/(b-a))); return t*t*(3-2*t)
def bump(t,a,b):
    if t<=a or t>=b: return 0
    return math.sin(PI*(t-a)/(b-a))
def env(t,a,b,c,d): return ss(a,b,t)*(1-ss(c,d,t))
def rq(axis,ang): return Quaternion(axis,ang)
SX={'L':1,'R':-1}
class Pose:
    def __init__(s): s.q={n:Quaternion() for n in ORDER}; s.loc=Vector()
    def basis(s,n):
        m=s.q[n].to_matrix().to_4x4()
        if n=='Hanches': m.translation=s.loc
        return m
    def fk(s):
        W={}
        for n in ORDER:
            p=B[n].parent; W[n]=(W[p.name] if p else Matrix())@REL[n]@s.basis(n)
        s.W=W; return W
    def setW(s,n,rot3):
        W=s.fk(); p=B[n].parent; PW=(W[p.name] if p else Matrix())@REL[n]
        s.q[n]=(PW.to_3x3().inverted()@rot3).to_quaternion()
    def rotW(s,n,q):
        W=s.fk(); s.setW(n,q.to_matrix()@W[n].to_3x3())
    def aim(s,n,d):
        W=s.fk(); y=W[n].to_3x3().col[1].normalized()
        s.setW(n,y.rotation_difference(d.normalized()).to_matrix()@W[n].to_3x3())
    def body(s,dz=0,pitch=0,roll=0,yaw=0,dx=0,dy=0):
        """pitch > 0 : penche en avant (autour du bassin) ; roll > 0 : vers sa gauche ; yaw > 0 : tourne vers sa gauche."""
        h=B['Hanches'].head_local
        R=(rq(UP,yaw)@rq(Y,roll)@rq(X,pitch)).to_matrix()
        M=Matrix.Translation(h+Vector((dx,dy,dz)))@R.to_4x4()@Matrix.Translation(-h)@B['Hanches'].matrix_local
        b=REL['Hanches'].inverted()@M
        s.q['Hanches']=b.to_quaternion(); s.loc=b.translation.copy()
    def spine(s,pitch=0,yaw=0,roll=0):
        """pitch > 0 : se courbe en avant ; réparti sur Dos et Poitrine."""
        for n,k in (('Dos',0.45),('Poitrine',0.55)):
            s.rotW(n,rq(UP,D(yaw)*k)@rq(Y,D(roll)*k)@rq(X,D(pitch)*k))
    def head(s,neck=0,pitch=0,yaw=0,tilt=0):
        """pitch > 0 : baisse la tête ; yaw > 0 : regarde vers sa gauche (+x) ; tilt > 0 : penche vers sa gauche."""
        s.rotW('Cou',rq(UP,D(yaw)*0.4)@rq(X,D(neck)))
        s.rotW('Tete',rq(UP,D(yaw)*0.6)@rq(Y,D(tilt))@rq(X,D(pitch)))
    def jaw(s,a):
        """a > 0 : ouvre la bouche (degrés)."""
        W=s.fk(); ax=W['Tete'].to_3x3()@(B['Tete'].matrix_local.to_3x3().inverted()@X)
        s.rotW('Machoire',rq(ax,D(a)))
    def arm(s,side,fwd=0,out=0,twist=0,elbow=0,wrist=0,clav=0,curl=0):
        """fwd > 0 : bras vers l'avant ; out > 0 : écarte ; elbow > 0 : plie le coude ; wrist > 0 : main vers l'arrière ; clav > 0 : hausse l'épaule."""
        sx=SX[side]
        s.rotW('Clavicule.'+side,rq(FWD,sx*D(clav)))
        W=s.fk(); up=W['Bras.'+side].to_3x3().col[1].normalized()
        s.rotW('Bras.'+side,rq(X,-D(fwd))@rq(FWD,sx*D(out))@rq(up,sx*D(twist)))
        # coude : axe perpendiculaire au bras dans le plan bras/avant
        W=s.fk(); a=W['Bras.'+side].to_3x3().col[1].normalized()
        f=W['Bras.'+side].to_3x3()@(B['Bras.'+side].matrix_local.to_3x3().inverted()@FWD)
        ax=a.cross(f).normalized()
        s.setW('AvantBras.'+side,rq(ax,D(elbow)).to_matrix()@W['Bras.'+side].to_3x3()@(B['Bras.'+side].matrix_local.to_3x3().inverted()@B['AvantBras.'+side].matrix_local.to_3x3()))
        W=s.fk(); a=W['AvantBras.'+side].to_3x3().col[1].normalized(); ax=a.cross(f).normalized()
        s.setW('Main.'+side,rq(ax,D(curl)-D(wrist)).to_matrix()@W['AvantBras.'+side].to_3x3()@(B['AvantBras.'+side].matrix_local.to_3x3().inverted()@B['Main.'+side].matrix_local.to_3x3()))
    def leg(s,side,ankle=None,fpitch=0,toe=0,pole=None,knee_out=0.15):
        """ankle : position voulue de la cheville ; fpitch > 0 : pointe du pied vers le bas ; toe > 0 : orteils relevés."""
        U,L,F,T=[x+'.'+side for x in ('Cuisse','Jambe','Pied','Orteils')]
        if ankle is None: ankle=B[L].tail_local.copy()
        W=s.fk(); Sp=W[U].translation
        a,b=LEN[U],LEN[L]; v=ankle-Sp; d=v.length
        d=min(max(d,abs(a-b)+1e-3),a+b-1e-4); u=v.normalized()
        if pole is None: pole=FWD+X*SX[side]*knee_out
        pv=(pole-u*pole.dot(u)).normalized()
        ca=(a*a+d*d-b*b)/(2*a*d); sa=math.sqrt(max(0,1-ca*ca))
        E=Sp+u*(a*ca)+pv*(a*sa); A=Sp+u*d
        s.aim(U,E-Sp); s.aim(L,A-E)
        s.setW(F,rq(X,-D(fpitch)).to_matrix()@B[F].matrix_local.to_3x3())
        W=s.fk(); s.setW(T,rq(X,D(toe)-D(fpitch)).to_matrix()@B[T].matrix_local.to_3x3())
def armIK(s,side,wrist,hand_dir,pole=None):
    """place le poignet en 'wrist' (bras + avant-bras), la main pointe vers hand_dir ; le coude part vers l'arrière et l'extérieur."""
    U,L,H=[x+'.'+side for x in ('Bras','AvantBras','Main')]
    W=s.fk(); Sp=W[U].translation; a,b=LEN[U],LEN[L]
    v=wrist-Sp; d=min(max(v.length,abs(a-b)+1e-3),a+b-1e-4); u=v.normalized()
    if pole is None: pole=-FWD+X*SX[side]*0.8
    pv=(pole-u*pole.dot(u)).normalized()
    ca=(a*a+d*d-b*b)/(2*a*d); sa=math.sqrt(max(0,1-ca*ca))
    E=Sp+u*(a*ca)+pv*(a*sa); Wp=Sp+u*d
    s.aim(U,E-Sp); s.aim(L,Wp-E); s.aim(H,hand_dir)
Pose.armIK=armIK
ANK={s:B['Jambe.'+s].tail_local.copy() for s in 'LR'}
def legsRest(p,dz=0):
    for s in 'LR': p.leg(s,ANK[s])
FPS=30
bpy.context.scene.render.fps=FPS
ao.animation_data_create()
for pb in ao.pose.bones: pb.rotation_mode='QUATERNION'
def apply(p):
    for n in ORDER: ao.pose.bones[n].rotation_quaternion=p.q[n]
    ao.pose.bones['Hanches'].location=p.loc
def bake(name,dur,fn,loop=False):
    act=bpy.data.actions.new(name); n=int(round(dur*FPS))+1
    data={bn:[] for bn in ORDER}; locs=[]
    for i in range(n):
        t=i/FPS
        if loop and i==n-1: t=0
        p=Pose(); fn(p,t)
        for bn in ORDER: data[bn].append(p.q[bn].copy())
        locs.append(p.loc.copy())
    for bn in ORDER:
        qs=data[bn]
        for k in range(1,len(qs)):
            if qs[k].dot(qs[k-1])<0: qs[k].negate()
        path='pose.bones["%s"].rotation_quaternion'%bn
        for c in range(4):
            fc=act.fcurves.new(path,index=c,action_group=bn); fc.keyframe_points.add(len(qs))
            for k,q in enumerate(qs): fc.keyframe_points[k].co=(k,q[c]); fc.keyframe_points[k].interpolation='LINEAR'
    for c in range(3):
        fc=act.fcurves.new('pose.bones["Hanches"].location',index=c,action_group='Hanches'); fc.keyframe_points.add(n)
        for k,l in enumerate(locs): fc.keyframe_points[k].co=(k,l[c]); fc.keyframe_points[k].interpolation='LINEAR'
    act.use_fake_user=True
    tr=ao.animation_data.nla_tracks.new(); tr.name=name; tr.strips.new(name,0,act); tr.mute=True
    print('baked',name,n,flush=True)
    return act
