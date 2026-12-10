"""texture.py <tex.png> <sortie.png> : remplit les zones noires (hors visage), dilate les bords d'îlots, léger rehaussement"""
import sys, numpy as np, cv2
T=cv2.imread(sys.argv[1]); H,W=T.shape[:2]
uv=np.load('uvtris.npy'); fc=np.load('fcent.npy')
px=np.stack([uv[...,0]*W, (1-uv[...,1])*H],-1)
def rast(sel):
    m=np.zeros((H,W),np.uint8)
    cv2.fillPoly(m,[np.round(p).astype(np.int32) for p in px[sel]],255)
    return m>0
cov=np.ones((H,W),bool)  # la rastérisation UV laisse des trous : on traite toute l image
face=cv2.dilate(rast((fc[:,2]>0.30)&(fc[:,1]<-0.20)&(np.abs(fc[:,0])<0.35)).astype(np.uint8),np.ones((7,7),np.uint8))>0
V=T.max(2)
core=((V<20)&~face).astype(np.uint8)
core=cv2.morphologyEx(core,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))  # ignore les fines ombres de la mousse
n,lab,st,_=cv2.connectedComponentsWithStats(core,8)
dark=np.isin(lab,np.where(st[:,4]>=250)[0][1:])
for _ in range(10):
    dark=(cv2.dilate(dark.astype(np.uint8),np.ones((3,3),np.uint8))>0)&(V<50)&~face
dark=(cv2.dilate(dark.astype(np.uint8),np.ones((3,3),np.uint8))>0)&~face
print('noir rempli %.1f%% / visage protégé %.1f%%'%(100*dark.sum()/cov.sum(),100*face.sum()/cov.sum()))
# remplissage : couleur moyenne locale multi-échelle (pyramide) puis inpaint pour les détails
src=T.astype(np.float32); w=(~dark&cov).astype(np.float32)
fill=np.zeros_like(src); got=np.zeros((H,W),bool)
for k in (9,25,61,151,401):
    num=cv2.blur(src*w[...,None],(k,k)); den=cv2.blur(w,(k,k))
    ok=(den>0.15)&~got&dark
    fill[ok]=num[ok]/den[ok][:,None]; got|=ok
fill[dark&~got]=src[~dark&cov].mean(0)
out=src.copy(); out[dark]=fill[dark]
out=cv2.inpaint(np.clip(out,0,255).astype(np.uint8),(dark&(cv2.erode(dark.astype(np.uint8),np.ones((9,9)))==0)).astype(np.uint8),4,cv2.INPAINT_TELEA).astype(np.float32)
# grain : on réinjecte la texture de bruit d'une zone voisine (variation haute fréquence)
hf=src-cv2.GaussianBlur(src,(0,0),3); hf[dark]=0
noise=cv2.GaussianBlur(np.random.default_rng(1).normal(0,6,(H,W)).astype(np.float32),(0,0),0.8)
out[dark]+=noise[dark][:,None]
# rehaussement léger
hsv=cv2.cvtColor(np.clip(out,0,255).astype(np.uint8),cv2.COLOR_BGR2HSV).astype(np.float32)
hsv[...,1]*=1.08; hsv[...,2]=255*(hsv[...,2]/255)**0.93
out=cv2.cvtColor(np.clip(hsv,0,255).astype(np.uint8),cv2.COLOR_HSV2BGR)
# dilatation des bords d'îlots (évite les liserés aux coutures)
m=cov.copy(); o=out.copy()
for _ in range(0):
    k=np.ones((3,3),np.float32)
    num=cv2.filter2D(o.astype(np.float32)*m[...,None],-1,k); den=cv2.filter2D(m.astype(np.float32),-1,k)
    new=(den>0)&~m; o[new]=(num[new]/den[new][:,None]).astype(np.uint8); m|=new
cv2.imwrite(sys.argv[2],o)
cv2.imwrite('dark_dbg.png',(dark*255).astype(np.uint8)); cv2.imwrite('face_dbg.png',(face*255).astype(np.uint8))
