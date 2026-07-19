import torch, numpy as np, subprocess, cv2
from PIL import Image
from transformers import pipeline
dev="mps" if torch.backends.mps.is_available() else "cpu"
pipe=pipeline("depth-estimation", model="depth-anything/Depth-Anything-V2-Metric-Outdoor-Large-hf", device=dev)
W,H,FPS=960,540,4                     # 4fps depth-differencing over the whole trimmed route
raw=subprocess.run(["ffmpeg","-v","error","-i","route_trim.mp4","-vf",f"fps={FPS},scale={W}:{H}",
  "-pix_fmt","rgb24","-f","rawvideo","-"],stdout=subprocess.PIPE).stdout
N=len(raw)//(W*H*3); print("frames",N,flush=True)
def rgb(i): return np.frombuffer(raw[i*W*H*3:(i+1)*W*H*3],np.uint8).reshape(H,W,3)
def depthmap(im): return cv2.resize(pipe(Image.fromarray(im))["predicted_depth"].squeeze().cpu().numpy(),(W,H))
lk=dict(winSize=(31,31),maxLevel=4)
spd=[0.0]; prevg=cv2.cvtColor(rgb(0),cv2.COLOR_RGB2GRAY); dprev=depthmap(rgb(0))
for i in range(1,N):
    cur=rgb(i); g=cv2.cvtColor(cur,cv2.COLOR_RGB2GRAY); dcur=depthmap(cur)
    p0=cv2.goodFeaturesToTrack(prevg,300,0.01,7)
    dd=[]
    if p0 is not None:
        p1,st,_=cv2.calcOpticalFlowPyrLK(prevg,g,p0,None,**lk)
        for a,b,s in zip(p0.reshape(-1,2),p1.reshape(-1,2),st.reshape(-1)):
            if s and 0<=int(b[1])<H and 0<=int(b[0])<W:
                z0=dprev[int(a[1]),int(a[0])]; z1=dcur[int(b[1]),int(b[0])]
                if 3<z0<200 and 3<z1<200: dd.append(z0-z1)
    spd.append(max(0.0,np.median(dd))*FPS if dd else spd[-1])   # m/s
    prevg=g; dprev=dcur
    if i%500==0: print("…",i,flush=True)
spd=np.array(spd)
# smooth ~3s, anchor total distance to the verified 26 km
k=int(3*FPS)|1; sm=np.convolve(np.pad(spd,k//2,mode="reflect"),np.ones(k)/k,mode="valid")
dt=1/FPS; d=float(np.sum((sm[1:]+sm[:-1])/2*dt)); K=26000.0/max(d,1); sm=sm*K
np.save("speed_depth.npy",sm)
kmh=sm*3.6
# keyframes every 2s
idx=list(range(0,len(sm),2*FPS));
if idx[-1]!=len(sm)-1: idx.append(len(sm)-1)
keys=[(round(i/FPS,1),int(round(kmh[i]))) for i in idx]
arr=",".join("{t:%g,v:%d}"%(t,v) for t,v in keys)
open("/Users/rafaelcortes/code/sim/telemetry-route.js","w").write(
 "// Full route Campolide→Alverca (trimmed). Telemetry from MONOCULAR METRIC DEPTH\n"
 "// (Depth Anything V2) differencing — recovers the speed SHAPE through motion blur\n"
 "// where optical flow could not; absolute scale anchored to the real ~26 km route.\n"
 "Object.assign(CONFIG, { video: \"route.mp4\", frameCount: 43500, keyframes: [%s] });\n"%arr)
print("DEPTH TELEMETRY: total %.1f km  median-moving %.0f  max %.0f km/h  (%d keyframes)"
      %(26.0, np.median(kmh[kmh>10]), kmh.max(), len(keys)))
print("DONE-ROUTE-DEPTH")
