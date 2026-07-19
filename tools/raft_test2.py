import torch, numpy as np, subprocess, cv2
from torchvision.models.optical_flow import raft_large, Raft_Large_Weights
# 1) locate the fastest 20s window within the trimmed route
v=np.load("speed_route.npy"); FPS=30; A=2040; B=2040+43500   # route_trim range in full-video frames
sm=np.convolve(np.pad(v,60,mode="reflect"),np.ones(121)/121,mode="valid")
win=20*FPS; best=A; bestm=-1
for s in range(A,B-win,FPS):
    m=sm[s:s+win].mean()
    if m>bestm: bestm=m; best=s
SS=(best-A)/FPS                                   # route_trim time of fastest window
print("fastest window at route_trim t=%ds, native-flow mean %.0f km/h"%(SS,bestm),flush=True)
# 2) RAFT vs Farneback BOTH at 30fps on that window
dev="mps" if torch.backends.mps.is_available() else "cpu"
W,H=640,360
raw=subprocess.run(["ffmpeg","-v","error","-ss",str(SS),"-i","route_trim.mp4","-t","20",
  "-vf",f"fps={FPS},scale={W}:{H}","-pix_fmt","rgb24","-f","rawvideo","-"],capture_output=True).stdout
n=len(raw)//(W*H*3); fr=[np.frombuffer(raw[i*W*H*3:(i+1)*W*H*3],np.uint8).reshape(H,W,3) for i in range(n)]
w=Raft_Large_Weights.DEFAULT; model=raft_large(weights=w,progress=False).eval().to(dev); tf=w.transforms()
r0,r1,c0,c1=290,332,int(0.40*W),int(0.60*W); SCALE=0.6/31*2*FPS*3.6
def batch(img): return torch.from_numpy(img.copy()).permute(2,0,1).unsqueeze(0)
raft=[]; fb=[]; prevg=cv2.cvtColor(fr[0],cv2.COLOR_RGB2GRAY)
with torch.no_grad():
    for i in range(1,n):
        a,b=tf(batch(fr[i-1]),batch(fr[i]))
        fl=model(a.to(dev),b.to(dev))[-1][0].cpu().numpy()
        raft.append(float(np.median(np.hypot(fl[0],fl[1])[r0:r1,c0:c1]))*SCALE)
        g=cv2.cvtColor(fr[i],cv2.COLOR_RGB2GRAY)
        f2=cv2.calcOpticalFlowFarneback(prevg,g,None,0.5,4,31,3,7,1.5,0)
        fb.append(float(np.median(np.hypot(f2[...,0],f2[...,1])[r0:r1,c0:c1]))*SCALE); prevg=g
raft=np.array(raft); fb=np.array(fb)
print("FASTEST STRETCH (both @30fps):  RAFT median %.0f  max %.0f   |   Farneback median %.0f  max %.0f km/h"
      %(np.median(raft),raft.max(),np.median(fb),fb.max()))
