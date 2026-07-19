import torch, numpy as np, subprocess, cv2
from PIL import Image
from transformers import pipeline
dev="mps" if torch.backends.mps.is_available() else "cpu"
print("device",dev,flush=True)
pipe=pipeline("depth-estimation", model="depth-anything/Depth-Anything-V2-Metric-Outdoor-Large-hf", device=dev)
W,H,FPS=960,540,10
def frames(ss,dur):
    raw=subprocess.run(["ffmpeg","-v","error","-ss",str(ss),"-i","route_trim.mp4","-t",str(dur),
      "-vf",f"fps={FPS},scale={W}:{H}","-pix_fmt","rgb24","-f","rawvideo","-"],capture_output=True).stdout
    n=len(raw)//(W*H*3); return [np.frombuffer(raw[i*W*H*3:(i+1)*W*H*3],np.uint8).reshape(H,W,3) for i in range(n)]
def depthmap(rgb):
    d=pipe(Image.fromarray(rgb))["predicted_depth"].squeeze().cpu().numpy()  # metres (metric model)
    return cv2.resize(d,(W,H))
def speed(stretch_t, dur=14, tag=""):
    fr=frames(stretch_t,dur); n=len(fr)
    prevg=cv2.cvtColor(fr[0],cv2.COLOR_RGB2GRAY); dprev=depthmap(fr[0])
    p0=cv2.goodFeaturesToTrack(prevg,300,0.01,7)
    spds=[]
    for i in range(1,n):
        g=cv2.cvtColor(fr[i],cv2.COLOR_RGB2GRAY); dcur=depthmap(fr[i])
        p1,st,_=cv2.calcOpticalFlowPyrLK(prevg,g,p0,None)
        dd=[]
        for a,b,s in zip(p0.reshape(-1,2),p1.reshape(-1,2),st.reshape(-1)):
            if s and 0<=int(b[1])<H and 0<=int(b[0])<W and 0<=int(a[1])<H and 0<=int(a[0])<W:
                z0=dprev[int(a[1]),int(a[0])]; z1=dcur[int(b[1]),int(b[0])]
                if 3<z0<200 and 3<z1<200: dd.append(z0-z1)   # approached by Δz
        if dd: spds.append(np.median(dd)*FPS*3.6)            # km/h
        prevg=g; dprev=dcur; p0=cv2.goodFeaturesToTrack(g,300,0.01,7)
    spds=np.array(spds); spds=spds[np.isfinite(spds)]
    print(f"{tag}: depth-speed median {np.median(spds):.0f}  p80 {np.percentile(spds,80):.0f} km/h  (n={len(spds)})",flush=True)
speed(1395, tag="FAST stretch (flow said ~44, truth ~90)")
speed(12,   tag="SLOW departure (validated ~30)")
print("DONE-DEPTH-TEST")
