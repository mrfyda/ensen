#!/usr/bin/env python3
# Per-frame RAIL-FOLLOWING track detection → curve-aware speed (the real fix for
# curve/platform over-reads; see NEXT-TESTS.md). Rails stay sharp under longitudinal
# motion blur (blur runs ALONG them), so we detect our track's two rails every frame
# by walking UP from a bottom seed with local search — which follows curves — then
# track features only inside the track corridor (never off-track lineside/platform).
#
# Modes:
#   overlay <t_seconds> [t2 ...]   → dump railfollow_overlay_<t>.jpg to verify detection
#   speed   <ss> <dur> <fps> <tag> → print median/p60 km/h for a window
#   route                          → full route → writes telemetry-route.js
#
# Calibration (this recording, full-res 1920x1080), from gauge_calib:
#   vh=246.7 (vanishing row), a=0.6349 (rail-separation slope w=a*(y-vh)), K=8299 (Z=K/(y-vh))
import cv2, numpy as np, subprocess, sys
VH=246.7; A=0.6349; K=8299.0; CXdef=960.0; Wf,Hf=1920,1080

def detect_track(gray, cx0=CXdef):
    """Return list of (row, centerline_x, separation_px) walking up, following curves."""
    H,W=gray.shape
    y0=int(0.90*H)
    wse=A*(y0-VH)                      # expected separation at seed row
    # seed rails: brightest columns in expected left/right neighbourhoods
    def bright(xc,win,y):
        x0=int(max(0,xc-win)); x1=int(min(W,xc+win))
        if x1-x0<3: return None,0.0
        seg=gray[y,x0:x1]; j=int(np.argmax(seg)); return x0+j, float(seg[j]-np.median(seg))
    pL,_=bright(cx0-wse/2,40,y0); pR,_=bright(cx0+wse/2,40,y0)
    if pL is None or pR is None: return []
    out=[]
    for y in range(y0, int(VH+0.10*H), -3):
        wexp=A*(y-VH)
        nl,vl=bright(pL,16,y); nr,vr=bright(pR,16,y)
        if nl is None or nr is None: break
        # accept a rail update only if it's a real bright line; else coast on prediction
        if vl>=6: pL=nl
        if vr>=6: pR=nr
        if vl<4 and vr<4: break          # both lost (low contrast / past usable range)
        sep=pR-pL; cln=(pL+pR)/2
        # reject implausible separation jumps (glint grab): snap to expected width about centre
        if abs(sep-wexp) > 0.45*wexp+15:
            pL=cln-wexp/2; pR=cln+wexp/2; sep=wexp
        out.append((y, cln, sep))
        # nudge expected positions inward as we climb (convergence) using detected centre
        pL=cln-sep/2; pR=cln+sep/2
    return out

def corridor_mask(track, shape, zlo=18, zhi=55, frac=0.7):
    """Mask of the track bed between rails, in the far-field depth band [zlo,zhi] m."""
    H,W=shape; m=np.zeros((H,W),np.uint8)
    ylo=VH+K/zhi; yhi=VH+K/zlo            # rows for far/near of band
    for (y,cln,sep) in track:
        if ylo<=y<=yhi:
            hw=int(frac*sep/2)
            cv2.rectangle(m,(int(cln-hw),y-2),(int(cln+hw),y+2),255,-1)
    return m

def read_frames(ss,dur,fps,gray=True):
    px = "gray" if gray else "bgr24"; ch = 1 if gray else 3
    raw=subprocess.run(["ffmpeg","-v","error","-ss",str(ss),"-i","route_trim.mp4","-t",str(dur),
        "-vf",f"fps={fps},scale={Wf}:{Hf}","-pix_fmt",px,"-f","rawvideo","-"],capture_output=True).stdout
    n=len(raw)//(Wf*Hf*ch)
    return [np.frombuffer(raw[i*Wf*Hf*ch:(i+1)*Wf*Hf*ch],np.uint8).reshape(Hf,Wf,ch).squeeze() for i in range(n)]

def speed_window(ss,dur,fps,tag):
    fr=read_frames(ss,dur,fps,gray=True); spds=[]
    for i in range(1,len(fr)):
        g0=fr[i-1].astype(np.float32); track=detect_track(g0)
        if len(track)<5: spds.append(spds[-1] if spds else 0); continue
        mask=corridor_mask(track,g0.shape)
        p0=cv2.goodFeaturesToTrack(fr[i-1],400,0.005,5,mask=mask)
        if p0 is None: spds.append(spds[-1] if spds else 0); continue
        p1,st,_=cv2.calcOpticalFlowPyrLK(fr[i-1],fr[i],p0,None,winSize=(15,15),maxLevel=4)
        dz=[]
        for aa,bb,sf in zip(p0.reshape(-1,2),p1.reshape(-1,2),st.reshape(-1)):
            ya,yb=aa[1],bb[1]
            if sf and yb>ya:
                za=K/max(ya-VH,2); zb=K/max(yb-VH,2)
                if 0<zb<za<400: dz.append(za-zb)
        spds.append(np.median(dz)*fps*3.6 if len(dz)>=5 else (spds[-1] if spds else 0))
    spds=np.array(spds)
    print("%s: rail-follow median %.0f  p60 %.0f km/h (n=%d)"%(tag,
        np.median(spds) if len(spds) else 0, np.percentile(spds,60) if len(spds) else 0, len(spds)),flush=True)

if __name__=="__main__":
    mode=sys.argv[1]
    if mode=="overlay":
        for t in sys.argv[2:]:
            fr=read_frames(float(t),0.2,5,gray=False)[0]
            g=cv2.cvtColor(fr,cv2.COLOR_BGR2GRAY).astype(np.float32)
            track=detect_track(g); mask=corridor_mask(track,g.shape)
            ov=fr.copy()
            for (y,cln,sep) in track:
                cv2.circle(ov,(int(cln-sep/2),y),2,(0,255,0),-1)   # L rail
                cv2.circle(ov,(int(cln+sep/2),y),2,(0,0,255),-1)   # R rail
                cv2.circle(ov,(int(cln),y),1,(255,0,255),-1)       # centreline
            ov[mask>0]=(0.5*ov[mask>0]+np.array([0,128,0])).astype(np.uint8)  # corridor tint
            cv2.imwrite(f"railfollow_overlay_{t}.jpg",ov)
            print("wrote railfollow_overlay_%s.jpg (track pts: %d)"%(t,len(track)),flush=True)
    elif mode=="speed":
        speed_window(float(sys.argv[2]),float(sys.argv[3]),int(sys.argv[4]),sys.argv[5])
