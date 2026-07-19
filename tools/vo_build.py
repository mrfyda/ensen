import cv2, numpy as np
vh=246.7; K=8299.0
img=cv2.imread("cal_1050.jpg"); H,W=img.shape[:2]
g=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY).astype(np.float32)
# --- detect our track's two rails (same method as gauge_calib) ---
rows=list(range(int(0.42*H),int(0.95*H),4)); cx=W*0.50
L=[];R=[];Y=[]
for y in rows:
    f=(y-0.42*H)/(0.95*H-0.42*H); hw=int((0.06+0.34*f)*W)
    x0=max(0,int(cx-hw)); band=g[y,x0:min(W,int(cx+hw))]
    cl=x0+int(np.argmax(band[:len(band)//2])); cr=x0+len(band)//2+int(np.argmax(band[len(band)//2:]))
    L.append(cl);R.append(cr);Y.append(y)
L=np.array(L,float);R=np.array(R,float);Y=np.array(Y,float)
def Z(y): return K/np.maximum(y-vh,1.0)
# image↔metric correspondences along both rails: rail at lateral ∓0.834 m, depth Z(y)
imgpts=[]; metpts=[]
for cl,cr,y in zip(L,R,Y):
    zz=Z(y)
    if 6<zz<70:
        imgpts+=[[cl,y],[cr,y]]; metpts+=[[-0.834,zz],[0.834,zz]]
imgpts=np.float32(imgpts); metpts=np.float32(metpts)
Himg2met,_=cv2.findHomography(imgpts,metpts,cv2.RANSAC,3.0)
# metric→raster (bird's-eye): X∈[-4,4]m → width, Z∈[8,55]m → height (far=top)
PPM=18; Xmin,Xmax,Zmin,Zmax=-4,4,8,55
Wbe=int((Xmax-Xmin)*PPM); Hbe=int((Zmax-Zmin)*PPM)
A=np.array([[PPM,0,-Xmin*PPM],[0,-PPM,Zmax*PPM],[0,0,1]],float)
Htot=A@Himg2met
np.save("vo_H.npy",Htot); np.save("vo_be.npy",np.array([Wbe,Hbe,PPM,Zmin,Zmax,Xmin,Xmax]))
be=cv2.warpPerspective(img,Htot,(Wbe,Hbe))
# grid overlay every 5 m
for zt in range(10,56,5):
    yy=int((Zmax-zt)*PPM); cv2.line(be,(0,yy),(Wbe,yy),(0,255,255),1); cv2.putText(be,"%dm"%zt,(2,yy-2),0,0.4,(0,255,255),1)
cv2.line(be,(int((0-Xmin)*PPM),0),(int((0-Xmin)*PPM),Hbe),(255,0,255),1)  # centreline
cv2.imwrite("birdseye_check.jpg",be)
print("birdseye %dx%d, %d rail correspondences. wrote birdseye_check.jpg"%(Wbe,Hbe,len(imgpts)),flush=True)
