import cv2, numpy as np, subprocess
vh=246.7
# --- fix K: sleeper period from a SHARP slow frame, proper detection ---
g=cv2.cvtColor(cv2.imread("cal_slow.jpg"),cv2.COLOR_BGR2GRAY).astype(np.float32); H,W=g.shape
cx=int(0.50*W)
v0=int(0.72*H); strip=g[v0:int(0.96*H), cx-25:cx+25].mean(1)
det=strip-np.convolve(strip,np.ones(21)/21,mode='same')
s=det-det.mean(); ac=[np.dot(s[l:],s[:-l]) for l in range(8,60)]   # start lag=8 to dodge noise floor
per=8+int(np.argmax(ac))
ymid=v0+ (int(0.96*H)-v0)//2
y1=ymid; y2=ymid+per
K=0.6/(1/(y1-vh)-1/(y2-vh))
print("sleeper period %dpx @row~%d → K=%.0f ; check: Z(bottom)=%.1fm Z(mid)=%.1fm"
      %(per,ymid,K, K/(0.93*H-vh), K/(0.6*H-vh)),flush=True)
# --- speed via feature tracking, converted to metric Z(y)=K/(y-vh) ---
def Z(y): return K/np.maximum(y-vh,1.0)
def speed(ss,dur,FPS,tag):
    W2,H2=960,540; sc=H2/H
    raw=subprocess.run(["ffmpeg","-v","error","-ss",str(ss),"-i","route_trim.mp4","-t",str(dur),
      "-vf",f"fps={FPS},scale={W2}:{H2}","-pix_fmt","gray","-f","rawvideo","-"],capture_output=True).stdout
    n=len(raw)//(W2*H2); fr=[np.frombuffer(raw[i*W2*H2:(i+1)*W2*H2],np.uint8).reshape(H2,W2) for i in range(n)]
    vhs=vh*sc; Ks=K*sc
    # mid-field band (sharp-ish, good ΔZ sensitivity): rows 0.45–0.72 of height
    rlo,rhi=int(0.45*H2),int(0.72*H2)
    spds=[]
    for i in range(1,n):
        p0=cv2.goodFeaturesToTrack(fr[i-1],400,0.01,6,mask=None)
        if p0 is None: continue
        p1,st,_=cv2.calcOpticalFlowPyrLK(fr[i-1],fr[i],p0,None,winSize=(21,21),maxLevel=4)
        dz=[]
        for a,b,sflag in zip(p0.reshape(-1,2),p1.reshape(-1,2),st.reshape(-1)):
            ya,yb=a[1],b[1]
            if sflag and rlo<ya<rhi and rlo<yb<rhi and abs(b[0]-W2/2)<0.22*W2:  # near track centre
                za=Ks/max(ya-vhs,1); zb=Ks/max(yb-vhs,1)
                if 0<za<300 and 0<zb<300 and za>zb: dz.append(za-zb)   # approaching
        if dz: spds.append(np.median(dz)*FPS*3.6)
    spds=np.array(spds)
    print("%s: gauge-speed median %.0f  p75 %.0f km/h  (n=%d)"%(tag,np.median(spds) if len(spds) else 0,
          np.percentile(spds,75) if len(spds) else 0,len(spds)),flush=True)
    return np.median(spds) if len(spds) else 0
d=speed(12,16,6,"DEPARTURE (truth ~30)")
f=speed(1395,16,6,"EXPRESS   (truth ~90)")
print("\nRATIO express/departure = %.1f  (truth ~3.0; flow gave 1.5)"%(f/max(d,1)))
