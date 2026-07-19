import cv2, numpy as np
F="/Users/rafaelcortes/code/sim/frames/f0001.jpg"          # stopped at platform
img=cv2.imread(F); g=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY).astype(np.float32)
Hh,Ww=g.shape
# center strip between the running rails (eyeballed once from track_stop.jpg:
# track centre ~ x=635/1280). Sample a narrow vertical strip, average across cols.
cx=int(0.495*Ww); half=22
strip=g[:, cx-half:cx+half].mean(axis=1)         # intensity vs row
# work on lower 55% where sleepers resolve
v0=int(0.45*Hh)
prof=strip[v0:]
# detrend (remove slow lighting gradient)
k=31; kern=np.ones(k)/k
trend=np.convolve(prof,kern,mode='same')
det=prof-trend
# autocorrelation -> dominant sleeper pixel-period, scanned over sub-bands
def period(sig,lo,hi):
    s=sig-sig.mean(); ac=[np.dot(s[l:],s[:-l]) for l in range(lo,hi)]
    return lo+int(np.argmax(ac))
print("sleeper pixel-period by band (row range -> px):")
for (a,b) in [(0,120),(120,240),(240,360)]:
    seg=det[a:b]
    if len(seg)>40:
        p=period(seg,6,60); print(f"  rows {v0+a}-{v0+b}:  ~{p}px")
# peak (sleeper) detection on detrended (use |signal| oscillation -> find local maxima of -det? )
# sleepers are dark bands -> local minima of intensity -> local maxima of -det
sgn=-det
peaks=[]
win=4
for i in range(win,len(sgn)-win):
    if sgn[i]==max(sgn[i-win:i+win+1]) and sgn[i]>0.6*np.std(sgn):
        if not peaks or i-peaks[-1]>=6: peaks.append(i)
rows=[v0+p for p in peaks]
print(f"\ndetected {len(rows)} sleeper rows (top..bottom):")
print(" ", rows)
# build Z(v): each detected sleeper is +0.6m further (nearer = bottom = larger row)
# order by row descending (nearest first), assign cumulative 0.6m
order=sorted(rows)                      # ascending row = far->near
Z=np.array([i*0.6 for i in range(len(order))])  # far sleeper=0, each +0.6m
vrows=np.array(order,dtype=np.float32)
# local scale dZ/dv (m per px) near the bottom band we'll use for flow
if len(order)>=3:
    band=vrows>0.78*Hh
    if band.sum()>=2:
        vv=vrows[band]; zz=Z[band]
        mpp=abs((zz[-1]-zz[0])/(vv[-1]-vv[0]))
        print(f"\nnear-bottom band rows>{0.78*Hh:.0f}: {abs(np.diff(vv)).mean():.1f}px/sleeper -> {mpp*1000:.1f} mm/px (vertical)")
# debug overlay
dbg=img.copy()
cv2.line(dbg,(cx,0),(cx,Hh),(255,0,0),1)
for r in rows: cv2.line(dbg,(cx-60,r),(cx+60,r),(0,255,255),1)
cv2.imwrite("calib_debug.jpg",dbg)
print("\nwrote calib_debug.jpg")
