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
# 1 Hz CSV — the one format telemetry_emit.py reads (ensen#9 D9). This used to
# write Object.assign(CONFIG, …) straight into a Route; measurement tools do not
# write Route content any more.
with open("speed_depth.csv","w") as fh:
    fh.write("t_s,v_kmh,flag\n")
    for s in range(int(len(kmh)/FPS)+1):
        j=min(int(s*FPS),len(kmh)-1)
        fh.write("%d,%.1f,ok\n"%(s,kmh[j]))
print("DEPTH TELEMETRY: total %.1f km  median-moving %.0f  max %.0f km/h"
      %(26.0, np.median(kmh[kmh>10]), kmh.max()))
print("wrote speed_depth.csv — next: cp to routes/<id>/speed-ocr.csv, then"
      " venv/bin/python tools/telemetry_emit.py write <id>")
print("DONE-ROUTE-DEPTH")
