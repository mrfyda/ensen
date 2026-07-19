import cv2, numpy as np
img=cv2.imread("cal_1050.jpg"); H,W=img.shape[:2]; print("frame",W,"x",H,flush=True)
g=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY).astype(np.float32)
# Our track = the central converging rail pair. For each row in the lower band,
# find the two brightest columns within a center window that NARROWS toward the top
# (rails converge). Seed from the bottom where they're widely separated.
rows=list(range(int(0.42*H), int(0.95*H), 4))
cxL=[]; cxR=[]; ys=[]
cx=W*0.50                                  # expected track center x (tune if needed)
for y in rows:
    f=(y-0.42*H)/(0.95*H-0.42*H)           # 0 top →1 bottom
    halfwin=int((0.06+0.34*f)*W)           # search half-width grows downward
    band=g[y, max(0,int(cx-halfwin)):min(W,int(cx+halfwin))]
    x0=max(0,int(cx-halfwin))
    # brightest columns left & right of center
    cl=x0+int(np.argmax(band[:len(band)//2]))
    cr=x0+len(band)//2+int(np.argmax(band[len(band)//2:]))
    cxL.append(cl); cxR.append(cr); ys.append(y)
cxL=np.array(cxL,float); cxR=np.array(cxR,float); ys=np.array(ys,float)
w=cxR-cxL
# robust linear fit w = a*(y - vh): fit w vs y, vh = y-intercept where w=0
A=np.polyfit(ys,w,1); a,b=A; vh=-b/a
# camera height from slope: a = gauge/h  (pixels per row) → h = 1.668/a   (gauge in m)
h_cam=1.668/a
print("rail fit: w(y)=%.4f*(y-%.1f)  vanishing row vh=%.1f  cam height≈%.2f m"%(a,vh,vh,h_cam),flush=True)
# sleeper spacing → K in Z(y)=K/(y-vh). Find 2 sleeper rows via near-band vertical periodicity.
cx_i=int(cx); strip=g[:, cx_i-25:cx_i+25].mean(1)
v0=int(0.78*H); prof=strip[v0:]; det=prof-np.convolve(prof,np.ones(15)/15,mode='same')
# autocorr for sleeper pixel-period
s=det-det.mean(); ac=[np.dot(s[l:],s[:-l]) for l in range(4,40)]; per=4+int(np.argmax(ac))
y1=v0+5; y2=y1+per                          # two rows one sleeper(0.6m) apart
K=0.6/(1/(y1-vh)-1/(y2-vh))
print("sleeper period %dpx at row~%d → K=%.1f (Z=K/(y-vh) metres)"%(per,v0,K),flush=True)
np.save("gauge_cal.npy",np.array([vh,K]))
# overlay
ov=img.copy()
for cl,cr,y in zip(cxL,cxR,ys):
    cv2.circle(ov,(int(cl),int(y)),3,(0,255,0),-1); cv2.circle(ov,(int(cr),int(y)),3,(0,0,255),-1)
cv2.line(ov,(0,int(vh)),(W,int(vh)),(255,255,0),1)
for zt in (10,20,40,80,160):                # draw metric distance gridlines
    yy=vh+K/zt
    if 0<yy<H: cv2.line(ov,(int(cx-60),int(yy)),(int(cx+60),int(yy)),(255,0,255),1); cv2.putText(ov,"%dm"%zt,(int(cx+65),int(yy)),0,0.5,(255,0,255),1)
cv2.imwrite("gauge_overlay.jpg",ov); print("wrote gauge_overlay.jpg",flush=True)
