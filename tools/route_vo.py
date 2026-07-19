import cv2, numpy as np, subprocess, time
Htot=np.load("vo_H.npy"); be=np.load("vo_be.npy")
Wbe,Hbe,PPM,Zmin,Zmax,Xmin,Xmax=int(be[0]),int(be[1]),be[2],be[3],be[4],be[5],be[6]
FPS=10; ybot=int((Zmax-18)*PPM)
han=cv2.createHanningWindow((Wbe,ybot),cv2.CV_32F)
proc=subprocess.Popen(["ffmpeg","-v","error","-i","route_trim.mp4","-vf",f"fps={FPS},scale=1920:1080",
  "-pix_fmt","bgr24","-f","rawvideo","-"],stdout=subprocess.PIPE)
FB=1920*1080*3
def nxt():
    b=proc.stdout.read(FB); return None if len(b)<FB else np.frombuffer(b,np.uint8).reshape(1080,1920,3)
def beg(fr): return cv2.cvtColor(cv2.warpPerspective(fr,Htot,(Wbe,Hbe)),cv2.COLOR_BGR2GRAY).astype(np.float32)[:ybot]
prev=beg(nxt()); spd=[0.0]; i=0; t0=time.time()
while True:
    fr=nxt()
    if fr is None: break
    i+=1; cur=beg(fr)
    (dx,dy),resp=cv2.phaseCorrelate(prev,cur,han)
    fwd=dy/PPM
    spd.append(max(0,fwd)*FPS if (resp>0.04 and fwd>-0.5) else spd[-1]); prev=cur
    if i%2000==0: print("… %d (%.3fs/fr)"%(i,(time.time()-t0)/i),flush=True)
v=np.array(spd)  # m/s
dt=1/FPS
def medf(x,w):
    h=w//2; return np.array([np.median(x[max(0,j-h):j+h+1]) for j in range(len(x))])
v=medf(v,int(4*FPS)|1)
A=1.3
def slew(x,a):
    y=x.copy()
    for j in range(1,len(y)): y[j]=min(y[j],y[j-1]+a*dt); y[j]=max(y[j],y[j-1]-a*dt)
    return y
v=np.minimum(slew(v,A),slew(v[::-1],A)[::-1])
k=int(2*FPS)|1; v=np.convolve(np.pad(v,k//2,mode='reflect'),np.ones(k)/k,mode='valid'); v=np.clip(v,0,None)
d=np.sum((v[1:]+v[:-1])/2*dt); v*=26000.0/max(d,1)
kmh=np.minimum(v*3.6,120); kmh[kmh<3]=0
np.save("speed_vo.npy",kmh)
idx=list(range(0,len(kmh),2*FPS))
if idx[-1]!=len(kmh)-1: idx.append(len(kmh)-1)
keys=[(round(j/FPS,1),int(round(kmh[j]))) for j in idx]
arr=",".join("{t:%g,v:%d}"%(t,v) for t,v in keys)
open("/Users/rafaelcortes/code/sim/telemetry-route.js","w").write(
 "// Full route. GAUGE-SCALED GROUND-PLANE VO (ADR-0006): frames warped to a metric\n"
 "// bird's-eye via the rail-gauge homography, consecutive frames registered (phase\n"
 "// correlation) → metric forward distance. Restricted to track strip (excludes\n"
 "// platforms/lineside). + physics filter + 26 km anchor. dep~30 exp~70-90.\n"
 "Object.assign(CONFIG, { video: \"route.mp4\", frameCount: 43500, keyframes: [%s] });\n"%arr)
print("VO ROUTE: total %.1fkm median-moving %.0f max %.0f (%d keys) dep t12-18:%s"%(
  np.sum((kmh[1:]/3.6+kmh[:-1]/3.6)/2*dt)/1000, np.median(kmh[kmh>10]), kmh.max(), len(keys),
  [int(round(kmh[j])) for j in (120,140,160,180)]))
print("DONE-VO-ROUTE")
