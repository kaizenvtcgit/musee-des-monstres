import sys
exec(open('/tmp/claude-0/-home-user/d2b1631a-95a8-5d17-a588-e63f92cdcee3/scratchpad/troll/rig/tbase.py').read())
ONLY=set(sys.argv[sys.argv.index('--')+1:]) if '--' in sys.argv else set()
def clip(name,dur,fn,loop=False):
    if ONLY and name not in ONLY: return
    bake(name,dur,fn,loop)
def lerp(a,b,k): return a+(b-a)*k
def armsRest(p,sw=0,t=0):
    for s,o in (('L',0),('R',1.3)):
        p.arm(s,fwd=4+sw*math.sin(2*PI*t/6+o),out=3,elbow=12)

# ---------- Attente : respiration lourde, regarde autour de lui ----------
def attente(p,t):
    T=6.0; w=2*PI*t/T
    br=math.sin(3*w)              # respiration (3 par cycle)
    p.body(dz=-0.01+0.008*br,dx=0.025*math.sin(w),roll=D(1.5)*math.sin(w))
    p.spine(pitch=-1.5*br,yaw=4*math.sin(w+0.5))
    p.head(neck=2*math.sin(2*w),pitch=-4*math.sin(w*2+1),yaw=22*math.sin(w+1.2),tilt=4*math.sin(w+2))
    p.jaw(4+3*max(0,math.sin(2*w+2))**4*math.sin(2*PI*t*2.5)**2)
    for s,o in (('L',0),('R',PI)):
        p.arm(s,fwd=5+3*math.sin(w+o),out=4+2*br,elbow=14+3*math.sin(w+o+1),clav=2*br,curl=10)
    legsRest(p)
clip('Attente',6.0,attente,True)

# ---------- allures ----------
def foot(ph,duty,stance,lift):
    """position du pied (décalage avant/arrière, hauteur, inclinaison) selon la phase."""
    ph%=1
    if ph<duty:
        s=ph/duty
        fp=-14*(1-ss(0,0.25,s))+28*ss(0.7,1,s)         # attaque du talon, puis déroulé
        return stance*(0.5-s),0.0,fp,25*ss(0.7,1,s),True
    s=(ph-duty)/(1-duty); e=s*s*(3-2*s)
    fp=28*(1-ss(0,0.45,s))-14*ss(0.6,1,s)
    return stance*(-0.5+e),lift*math.sin(PI*s)**1.1,fp,25*(1-ss(0,0.3,s)),False
def gait(p,t,T,duty,speed,lift,lean,armA,elb,bob):
    w=2*PI*t/T; stance=speed*T*duty
    p.body(dz=-0.03-bob*math.cos(2*w-0.7),dx=0.045*math.cos(w-0.6*PI)*(1 if speed<1.5 else 0.4),
           roll=D(3)*math.cos(w-0.6*PI),yaw=D(5)*math.sin(w),pitch=D(lean))
    p.spine(pitch=lean*0.4+2*math.cos(2*w),yaw=-7*math.sin(w))
    p.head(neck=-lean*0.5,pitch=-lean*0.5+3*math.cos(2*w-1),yaw=4*math.sin(w))
    p.jaw(4 if speed<1.5 else 10+6*max(0,math.cos(2*w)))
    p.arm('L',fwd=-armA*math.cos(w)+6,out=6,elbow=elb+0.4*elb*math.sin(w),curl=25)
    p.arm('R',fwd=armA*math.cos(w)+6,out=6,elbow=elb-0.4*elb*math.sin(w),curl=25)
    for s,ph0 in (('L',0),('R',0.5)):
        off,h,fp,toe,st=foot(t/T+ph0,duty,stance,lift)
        p.leg(s,ANK[s]+FWD*off+UP*h,fpitch=fp,toe=toe)
clip('Marche',1.4,lambda p,t:gait(p,t,1.4,0.62,0.75,0.13,6,24,16,0.025),True)
clip('Course',0.75,lambda p,t:gait(p,t,0.75,0.38,2.4,0.24,16,48,55,0.05),True)

# ---------- Attaque : lève les deux poings et frappe le sol ----------
def attaque(p,t):
    up=ss(0.0,0.7,t)*(1-ss(0.7,0.92,t))          # bras levés
    sl=ss(0.7,0.92,t)*(1-ss(1.5,2.4,t))          # frappe et récupération
    sh=bump(t,0.92,1.3)*math.sin(2*PI*14*t)       # tremblement de l'impact
    p.body(dz=-0.05*up-0.32*sl+0.01*sh,pitch=D(-10*up+30*sl),dy=0.04*up-0.08*sl)
    p.spine(pitch=-12*up+28*sl)
    p.head(neck=-8*up+8*sl,pitch=-12*up-14*sl,yaw=0)
    p.jaw(8*up+22*bump(t,0.75,1.4))
    for s in 'LR':
        p.arm(s,fwd=lerp(lerp(5,165,up),-25,sl),out=lerp(lerp(4,18,up),10,sl)+2*sh,elbow=lerp(lerp(14,45,up),6,sl),
              wrist=0,curl=lerp(10,55,max(up,sl)),clav=16*up)
    for s in 'LR': p.leg(s,ANK[s]+FWD*0.06*sl*(1 if s=='L' else -0.3))
clip('Attaque',2.4,attaque)

# ---------- Rugit : se cambre, écarte les bras, rugit vers le ciel puis vers l'avant ----------
def rugit(p,t):
    a=ss(0,0.7,t)*(1-ss(2.4,3.1,t))               # inspiration / cambré
    r=ss(0.8,1.1,t)*(1-ss(2.3,2.8,t))             # rugissement
    f=ss(1.5,1.9,t)*(1-ss(2.3,2.8,t))             # la tête revient vers l'avant
    tr=math.sin(2*PI*11*t)*r
    p.body(dz=-0.04*a+0.01*tr,pitch=D(-10*a+14*f),dy=0.03*a)
    p.spine(pitch=-12*a+14*f+0.8*tr,roll=0)
    p.head(neck=-12*a+10*f,pitch=-26*a+22*f+1.5*tr,yaw=6*math.sin(2*PI*t/1.6)*r)
    p.jaw(6*a+30*r+3*tr)
    for s in 'LR':
        p.arm(s,fwd=lerp(5,30,a)-12*f,out=lerp(4,58,a)+1.5*tr,elbow=lerp(14,55,a),curl=lerp(10,60,a),clav=12*a+3*tr)
    legsRest(p)
clip('Rugit',3.2,rugit)

# ---------- Renifle : se penche, renifle le sol à gauche et à droite ----------
def renifle(p,t):
    g=ss(0,0.9,t)*(1-ss(4.4,5.4,t))
    sn=0.5+0.5*math.sin(2*PI*5*t)
    yaw=28*math.sin(2*PI*(t-0.9)/2.6)*ss(0.9,1.5,t)*(1-ss(4.0,4.6,t))
    p.body(dz=-0.22*g,pitch=D(34*g),yaw=D(yaw*0.25))
    p.spine(pitch=18*g,yaw=yaw*0.3)
    p.head(neck=18*g,pitch=-6*g+3*sn*g,yaw=yaw*0.7,tilt=-yaw*0.2)
    p.jaw(3+3*sn*g)
    p.arm('L',fwd=lerp(5,40,g),out=6,elbow=lerp(14,62,g),curl=20)     # main sur le genou
    p.arm('R',fwd=lerp(5,55,g),out=lerp(4,12,g),elbow=lerp(14,20,g),curl=lerp(10,35,g)+10*sn*g)
    for s in 'LR': p.leg(s,ANK[s]+FWD*(0.10 if s=='R' else -0.04)*g)
clip('Renifle',5.4,renifle,True)

# ---------- S'assoit / assis endormi / se relève ----------
SIT=dict(dz=-0.74,pitch=-6)
def sitLegs(p,k):
    for s in 'LR':
        tgt=ANK[s]+Vector((SX[s]*0.08,-0.62,0.0))
        p.leg(s,ANK[s].lerp(tgt,k),fpitch=-40*k,toe=0,knee_out=0.35)
def sitPose(p,k,hand,lean=0):
    """k : 0 debout -> 1 assis ; hand : main droite posée au sol pour se retenir."""
    kd=ss(0,0.6,k); kl=ss(0.25,1,k)
    p.body(dz=SIT['dz']*k,pitch=D(lerp(0,18,kd*(1-kl))+SIT['pitch']*kl+lean),dy=0.10*kl)
    p.spine(pitch=lerp(0,12,kd*(1-kl))+6*kl)
    p.arm('R',fwd=lerp(5,28,hand),out=lerp(4,26,hand),elbow=lerp(14,5,hand),wrist=50*hand,curl=10)
sit_arms_rest=lambda p,k:p.arm('L',fwd=lerp(5,34,k),out=lerp(4,12,k),elbow=lerp(14,50,k),curl=lerp(10,25,k))
def secouche(p,t):
    k=ss(0.3,2.2,t); hand=env(t,0.4,1.0,1.9,2.6)
    sitPose(p,k,hand); sit_arms_rest(p,k)
    if hand<0.01: p.arm('R',fwd=lerp(5,34,k),out=lerp(4,12,k),elbow=lerp(14,50,k),curl=lerp(10,25,k))
    p.head(pitch=-8*hand+6*k,yaw=-10*hand)
    p.jaw(4); sitLegs(p,ss(0.2,1.9,t))
clip('SeCouche',2.8,secouche)
def couche(p,t):
    T=4.0; w=2*PI*t/T; br=math.sin(w)
    sitPose(p,1,0,lean=1.5*br)
    for s in 'LR': p.arm(s,fwd=34,out=12,elbow=50,curl=25,clav=2*br)
    p.spine(pitch=6+3*br)
    p.head(neck=14,pitch=26-4*br,tilt=8,yaw=-6)
    p.jaw(6+8*max(0,br))
    sitLegs(p,1)
clip('Couche',4.0,couche,True)
def sereleve(p,t):
    k=1-ss(0.5,2.3,t); hand=env(t,0.1,0.6,1.6,2.2)
    sitPose(p,k,hand); sit_arms_rest(p,k)
    if hand<0.01: p.arm('R',fwd=lerp(5,34,k),out=lerp(4,12,k),elbow=lerp(14,50,k),curl=lerp(10,25,k))
    p.head(pitch=lerp(26,0,ss(0,0.8,t))*k+ -8*hand,neck=14*(1-ss(0,0.8,t)))
    p.jaw(4); sitLegs(p,1-ss(0.8,2.4,t))
clip('SeReleve',2.6,sereleve)
for t in ao.animation_data.nla_tracks: pass
bpy.ops.wm.save_as_mainfile(filepath=S+'rig/anim.blend')
