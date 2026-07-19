import cv2, numpy as np, subprocess
Htot=np.load("vo_H.npy"); Wbe,Hbe,PPM,Zmin,Zmax,Xmin,Xmax=np.load("vo_be.npy")
Wbe,Hbe=int(Wbe),int(Hbe)
# use mid-far strip (Z ~18-55m): less blurred than the near bottom
ytop=0; ybot=int((Zmax-18)*PPM)
han=cv2.createHanningWindow((Wbe,ybot-ytop),cv2.CV_32F)
def birdseye(frame):
    be=cv2.warpPerspective(frame,Htot,(Wbe,Hbe))
    return cv2.cvtColor(be,cv2.COLOR_BGR2GRAY).astype(np.float32)[ytop:ybot]
def vo_speed(ss,dur,FPS,tag):
    raw=subprocess.run(["ffmpeg","-v","error","-ss",str(ss),"-i","route_trim.mp4","-t",str(dur),
      "-vf",f"fps={FPS},scale=1920:1080","-pix_fmt","bgr24","-f","rawvideo","-"],capture_output=True).stdout
    n=len(raw)//(1920*1080*3); 
    spds=[]; prev=None
    for i in range(n):
        fr=np.frombuffer(raw[i*1920*1080*3:(i+1)*1920*1080*3],np.uint8).reshape(1080,1920,3)
        be=birdseye(fr)
        if prev is not None:
            (dx,dy),resp=cv2.phaseCorrelate(prev,be,han)
            fwd=dy/PPM            # metres forward (content moves down = forward)
            if resp>0.05 and fwd>-0.5:
                spds.append(max(0,fwd)*FPS*3.6)
        prev=be
    spds=np.array(spds)
    print("%s: VO median %.0f  p60 %.0f km/h  (n=%d)"%(tag,np.median(spds) if len(spds) else 0,
          np.percentile(spds,60) if len(spds) else 0,len(spds)),flush=True)
vo_speed(12,16,8,"DEPARTURE (~30)  ")
vo_speed(200,16,8,"URBAN/CURVE (~?) ")
vo_speed(1395,16,8,"EXPRESS (~90)    ")
