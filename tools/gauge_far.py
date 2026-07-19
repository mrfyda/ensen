import cv2, numpy as np, subprocess
vh=246.7; K=8299.0  # from prior calibration
def test(ss,dur,FPS,band,tag):
    W2,H2=960,540; sc=H2/1080.0; vhs=vh*sc; Ks=K*sc
    raw=subprocess.run(["ffmpeg","-v","error","-ss",str(ss),"-i","route_trim.mp4","-t",str(dur),
      "-vf",f"fps={FPS},scale={W2}:{H2}","-pix_fmt","gray","-f","rawvideo","-"],capture_output=True).stdout
    n=len(raw)//(W2*H2); fr=[np.frombuffer(raw[i*W2*H2:(i+1)*W2*H2],np.uint8).reshape(H2,W2) for i in range(n)]
    rlo,rhi=int(band[0]*H2),int(band[1]*H2)
    spds=[]
    for i in range(1,n):
        roi=fr[i-1].copy(); mask=np.zeros_like(roi); mask[rlo:rhi,int(0.30*W2):int(0.70*W2)]=255
        p0=cv2.goodFeaturesToTrack(roi,500,0.005,5,mask=mask)
        if p0 is None: continue
        p1,st,_=cv2.calcOpticalFlowPyrLK(fr[i-1],fr[i],p0,None,winSize=(15,15),maxLevel=4)
        dz=[]
        for a,b,sf in zip(p0.reshape(-1,2),p1.reshape(-1,2),st.reshape(-1)):
            ya,yb=a[1],b[1]
            if sf and rlo<ya and rlo<yb and yb>ya:   # approaching = moving DOWN in image
                za=Ks/max(ya-vhs,2); zb=Ks/max(yb-vhs,2)
                if 0<zb<za<400: dz.append(za-zb)
        if dz: spds.append(np.median(dz)*FPS*3.6)
    spds=np.array(spds); spds=spds[np.isfinite(spds)]
    m=np.median(spds) if len(spds) else 0
    print("%s [band %.2f-%.2f]: median %.0f  p60 %.0f km/h (n=%d)"%(tag,band[0],band[1],m,
          np.percentile(spds,60) if len(spds) else 0,len(spds)),flush=True)
    return m
print("=== FAR-field band (sharp at speed) ===")
df=test(12,16,6,(0.30,0.45),"DEPARTURE(~30)")
ff=test(1395,16,6,(0.30,0.45),"EXPRESS(~90)  ")
print("far ratio %.1f"%(ff/max(df,1)))
print("=== higher fps (smaller per-frame motion, less aliasing) on express ===")
test(1395,12,12,(0.30,0.50),"EXPRESS@12fps ")
