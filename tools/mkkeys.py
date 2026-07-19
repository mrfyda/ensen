import numpy as np
FPS=30
v=np.load("speed_kmh.npy")
k=31; pad=k//2
vp=np.pad(v,pad,mode='reflect')               # reflect padding -> no edge bias
sm=np.convolve(vp,np.ones(k)/k,mode='valid')
sm=np.clip(sm,0,None); sm[sm<1.2]=0.0
n=len(sm)
idx=list(range(0,n,2*FPS))
if idx[-1]!=n-1: idx.append(n-1)
keys=[(round(i/FPS,1), int(round(sm[i]))) for i in idx]
print("  keyframes: [")
line="    "
for j,(t,vv) in enumerate(keys):
    line+=f"{{ t: {t:>4}, v: {vv:2d} }}, "
    if (j+1)%5==0: print(line.rstrip()); line="    "
if line.strip(): print(line.rstrip())
print("  ],")
dt=1/FPS; d=0
for i in range(1,n): d+=0.5*(sm[i]+sm[i-1])/3.6*dt
print(f"\n# total {d:.0f} m, {len(keys)} keyframes, end-speed {sm[-1]:.0f} km/h")
