#!/usr/bin/env python3
"""GAUGE-ANCHORED FAR-FIELD tracking (ADR-0006) over a whole Recording → speed CSV.
The rails fix the metric scale (1.668 m gauge → row-to-metres map); features are
tracked in the SHARP far field near the vanishing point, which survives the motion
blur at speed. Denoised, then anchored to the verified line length.

MEASURES only. It used to write `Object.assign(CONFIG, {...})` into a file at the
repo root — a second emitter format, disagreeing with ocr_overlay.py about the
name of the object it extended. Now it writes speed_gauge.csv, and
tools/telemetry_emit.py is the only writer of telemetry.json (ensen#9 D9).
"""
import cv2, numpy as np, subprocess, time
vh=246.7; K=8299.0; FPS=12; W2,H2=960,540; sc=H2/1080.0; vhs=vh*sc; Ks=K*sc
rlo,rhi=int(0.30*H2),int(0.46*H2)            # FAR-field band (sharp at speed)
proc=subprocess.Popen(["ffmpeg","-v","error","-i","route_trim.mp4","-vf",f"fps={FPS},scale={W2}:{H2}",
  "-pix_fmt","gray","-f","rawvideo","-"],stdout=subprocess.PIPE)
FB=W2*H2
def nxt():
    b=proc.stdout.read(FB); return None if len(b)<FB else np.frombuffer(b,np.uint8).reshape(H2,W2)
prev=nxt(); spd=[0.0]; i=0; t0=time.time()
mask=np.zeros((H2,W2),np.uint8); mask[rlo:rhi,int(0.30*W2):int(0.70*W2)]=255
while True:
    cur=nxt()
    if cur is None: break
    i+=1
    p0=cv2.goodFeaturesToTrack(prev,500,0.005,5,mask=mask)
    v=spd[-1]
    if p0 is not None:
        p1,st,_=cv2.calcOpticalFlowPyrLK(prev,cur,p0,None,winSize=(15,15),maxLevel=4)
        dz=[]
        for a,b,sf in zip(p0.reshape(-1,2),p1.reshape(-1,2),st.reshape(-1)):
            ya,yb=a[1],b[1]
            if sf and rlo<ya and yb>ya:
                za=Ks/max(ya-vhs,2); zb=Ks/max(yb-vhs,2)
                if 0<zb<za<400: dz.append(za-zb)
        if len(dz)>=5: v=np.median(dz)*FPS*3.6
    spd.append(v); prev=cur
    if i%1500==0: print("… %d (%.3fs/fr)"%(i,(time.time()-t0)/i),flush=True)
spd=np.array(spd)
# denoise: temporal median (kill spikes) + smooth + 26km anchor + cap
def medf(x,w):
    h=w//2; return np.array([np.median(x[max(0,j-h):j+h+1]) for j in range(len(x))])
m=medf(spd,int(1.5*FPS)|1)
k=int(2*FPS)|1; m=np.convolve(np.pad(m,k//2,mode='reflect'),np.ones(k)/k,mode='valid'); m=np.clip(m,0,None)
dt=1/FPS; d=np.sum((m[1:]+m[:-1])/2/3.6*dt); m*=26000.0/max(d,1); m=np.minimum(m,120); m[m<3]=0
np.save("speed_gauge.npy",m)
# One sample per second, the format telemetry_emit.py reads. Sampling by second
# (not every 2 s as the old keyframe dump did) keeps the CSV the full measurement
# rather than an already-thinned view of it.
with open("speed_gauge.csv","w") as fh:
    fh.write("t_s,v_kmh,flag\n")
    for s in range(int(len(m)/FPS)+1):
        j=min(int(s*FPS),len(m)-1)
        fh.write("%d,%.1f,ok\n"%(s,m[j]))
print("GAUGE ROUTE: total %.1fkm median-moving %.0f max %.0f km/h"%(
  np.sum((m[1:]+m[:-1])/2/3.6*dt)/1000, np.median(m[m>10]), m.max()))
print("wrote speed_gauge.csv — next: cp to routes/<id>/speed-ocr.csv, then"
      " venv/bin/python tools/telemetry_emit.py write <id>")
print("DONE-GAUGE-ROUTE")
