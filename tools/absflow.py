import cv2, numpy as np, glob, os
FR="/Users/rafaelcortes/code/sim/frames"
files=sorted(glob.glob(os.path.join(FR,"f*.jpg")))
FPS=30; SC=0.5
# thin near band at the calibrated depth (full-res rows ~580-660 -> downscaled 290-330)
def load(f):
    im=cv2.imread(f,cv2.IMREAD_GRAYSCALE); return cv2.resize(im,None,fx=SC,fy=SC)
prev=load(files[0]); Hh,Ww=prev.shape
r0,r1=290,332; c0,c1=int(0.40*Ww),int(0.60*Ww)
SLEEP_PX_FULL=31.0                       # sleeper period (full-res px) at this band
m_per_dspx = 0.6/SLEEP_PX_FULL * (1/SC)  # 0.6m per 31 full-px -> per downscaled px
flow=np.zeros(len(files))
for i in range(1,len(files)):
    cur=load(files[i])
    fl=cv2.calcOpticalFlowFarneback(prev,cur,None,0.5,4,31,3,7,1.5,0)
    seg=fl[r0:r1,c0:c1]
    mag=np.sqrt(seg[...,0]**2+seg[...,1]**2)
    flow[i]=np.median(mag); prev=cur
speed_ms = flow * m_per_dspx * FPS       # m/s
speed_kmh = speed_ms*3.6
np.save("speed_kmh.npy",speed_kmh)
k=9; sm=np.convolve(speed_kmh,np.ones(k)/k,mode='same')
print(f"scale: 0.6m/{SLEEP_PX_FULL:.0f}px -> {m_per_dspx*1000:.2f} mm per downscaled px")
print(" video_t   km/h   bar")
for b in range(0,len(sm),3*FPS):
    m=sm[b:b+3*FPS].mean(); print(f"  {70+b/FPS:5.0f}s  {m:5.1f}  {'#'*int(m)}")
print(f"\ncruise (video 100-128s): {sm[int(30*FPS):int(58*FPS)].mean():.1f} km/h")
print(f"peak: {sm.max():.1f} km/h   stopped(first 5s): {sm[:5*FPS].mean():.1f} km/h")
print("cross-checks: catenary 7.5s@54m=26  | manual 5.5s@54m=35 | sign limit=45")
