"""Local metric tracking. World axes follow the GLB floor (X right, Z down, Y up).
PnP uses (X, Z, -Y) to maintain a right-handed optical coordinate frame.
"""
import math
import cv2 as cv
import numpy as np

cv.setNumThreads(3)
aruco = cv.aruco
dictionary = aruco.getPredefinedDictionary(aruco.DICT_4X4_250)
square = np.array([[-1,-1],[1,-1],[1,1],[-1,1]], np.float64) * .5
board_shape = (7, 10)
board = np.zeros((70,3),np.float32)
board[:,:2] = np.mgrid[0:7,0:10].T.reshape(-1,2)*.02

def intrinsic(w,h,cfg,lens):
    if lens:
        if (w,h) != tuple(lens['size']):
            raise ValueError('分辨率与镜头标定不同，请恢复原分辨率或重新标定')
        return np.array(lens['K'],float),np.array(lens['D'],float)
    f = w*.5 / math.tan(math.radians(cfg['hfov']*.5))
    return np.array([[f,0,w*.5],[0,f,h*.5],[0,0,1.]]), np.zeros(5)

def side_lengths(q):
    return np.linalg.norm(q-np.roll(q,1,axis=0),axis=1)

def station_corners(a,length):
    rad = math.radians(a['angle'])
    c,s = math.cos(rad),math.sin(rad)
    return (square @ np.array([[c,s],[-s,c]]))*length + [a['x'],a['z']]

def unproject(p,K,D):
    return cv.undistortPoints(np.ascontiguousarray(p,dtype=np.float64).reshape(-1,1,2), K,D).reshape(-1,2)

def plane_coords(p,pose,height):
    R,t=pose
    mat = np.column_stack((R[:,:2], t-R[:,2]*height))
    return cv.perspectiveTransform(p.reshape(1,-1,2),np.linalg.inv(mat))[0]

def solve(ground,uv,K,camera_h):
    # Center object points to avoid loss of precision away from venue origin.
    center=ground.mean(axis=0)
    obj=np.column_stack((ground-center,np.zeros(len(ground))))
    ok,r,t=cv.solvePnP(obj,uv,np.eye(3),None,flags=cv.SOLVEPNP_IPPE)
    if not ok:return None
    r,t=cv.solvePnPRefineLM(obj,uv,np.eye(3),None,r,t)
    R=cv.Rodrigues(r)[0]
    p=obj@R.T+t.ravel()
    err=np.linalg.norm((p[:,:2]/p[:,2:]-uv)*[K[0,0],K[1,1]],axis=1)
    cam=float(R[:,2]@t.ravel())
    if (not np.isfinite(err).all() or min(p[:,2])<.15 or
        max(err)>max(3.0,.002*K[0,0]) or R[2,2]<.65 or abs(cam-camera_h)>.32):
        return None
    return (R,t.ravel()-R[:,:2]@center),cam,round(float(np.sqrt(np.mean(err**2))),2)

class Tracker:
    def __init__(self):
        params=aruco.DetectorParameters()
        params.cornerRefinementMethod=aruco.CORNER_REFINE_SUBPIX
        params.cornerRefinementWinSize=3
        params.errorCorrectionRate=.45
        params.minDistanceToBorder=5
        self.detector=aruco.ArucoDetector(dictionary,params)
        self.reset()

    def reset(self):
        self.prev=None
        self.latest=None
        self.tracks={}
        self.samples=[]

    def flow(self,im,now,K,D,cam_h):
        if self.prev is None:return None
        before,pose,ts,mask,anchored=self.prev
        if before.shape!=im.shape or not 0<now-ts<.35 or now-anchored>.95:return None
        p=cv.goodFeaturesToTrack(before,300,.02,14,mask=mask)
        if p is None or len(p)<28:return None
        kw=dict(winSize=(23,23),maxLevel=3)
        q,ok,e=cv.calcOpticalFlowPyrLK(before,im,p,None,**kw)
        back,rev,_=cv.calcOpticalFlowPyrLK(im,before,q,None,**kw)
        good=(ok.ravel()>0)&(rev.ravel()>0)&(e.ravel()<14)&(np.linalg.norm(back-p,axis=2).ravel()<1.1)
        if good.sum()<25:return None
        ground=plane_coords(unproject(p[good],K,D),pose,0)
        obs=unproject(q[good],K,D)
        H,m=cv.findHomography(ground,obs,cv.RANSAC,2/K[0,0])
        if H is None or m.sum()<22 or m.mean()<.67:return None
        sel=m.ravel().astype(bool)
        if cv.contourArea(cv.convexHull(q[good][sel]))<im.size*.20:return None
        return solve(ground[sel],obs[sel],K,cam_h)

    def frame(self,im,cfg,now,lens=None,next_index=0):
        h,w=im.shape
        K,D=intrinsic(w,h,cfg,lens)
        cs,ids,_=self.detector.detectMarkers(im)
        nums=[] if ids is None else ids.flatten().tolist()
        ref={s['id']:s for s in cfg['stops']+cfg.get('extra',[])}
        tags={}
        issues=[]
        recovered=[]
        ignored=[]
        # The entrance tag in the supplied photos has a thin split through its border.
        # Repair black areas only for a second, ID-02-specific read. Keep raw corners
        # for metric use and never replace a clean detection.
        if 2 in ref and 2 not in nums and next_index==0:
            k=max(3,2*round(max(w,h)/600)+1)
            if not (set(nums)&{1,6,7}):
                gray=cv.morphologyEx(im,cv.MORPH_OPEN,cv.getStructuringElement(cv.MORPH_ELLIPSE,(k,k)))
                fixed_cs,fixed_ids,_=self.detector.detectMarkers(gray)
                fixed_nums=[] if fixed_ids is None else fixed_ids.ravel().tolist()
                if fixed_nums.count(2)==1:
                    p=fixed_cs[fixed_nums.index(2)]
                    if min(side_lengths(p.reshape(4,2)))>k*6:
                        cs=list(cs)+[p];nums.append(2);recovered.append(2)
        return_id=cfg.get('returnTag')

        for i,p in zip(nums,cs):
            if i not in ref and i not in (0,99,return_id):continue
            if nums.count(i)>1:
                issues.append('编号 %02d 重复'%i)
                continue
            q=p.reshape(4,2).astype(float)
            edges=side_lengths(q)
            if min(edges)<(27 if i in ref else 17) or min(edges)/max(edges)<.48:
                issues.append('%02d 太小或倾角太大'%i)
                continue
            tags[i]=q
        if 2 in tags and cfg['stops'][0]['id']==2 and (next_index>=2 or any(i in tags for i in (6,7))):
            ignored.append(2)
            issues.append('舞台附近的 02 已忽略')
        fixed=sorted(i for i in tags if i in ref and i not in ignored)
        res=dict(tags={i:np.round(q,1).tolist() for i,q in tags.items()},refs=fixed,
                 mode='lost',targets={},issues=issues,size=[w,h],measured=False,ignored=ignored,recovered=recovered)
        fit=None
        if recovered:
            issues.append('02 破损修复识别，仅确认站点')
            fixed=[i for i in fixed if i not in recovered]
        direct=bool(fixed)
        if direct:
            ground=np.vstack([station_corners(ref[i],cfg['groundSize']) for i in fixed])
            obs=unproject(np.vstack([tags[i] for i in fixed]),K,D)
            fit=solve(ground,obs,K,cfg['camHeight'])
            if fit is None:
                issues.append('复核地标尺寸、箭头、坐标和镜头参数')
        elif not any(i in ref for i in nums):
            fit=self.flow(im,now,K,D,cfg['camHeight'])
        if fit is None:
            self.prev=None
            self.tracks.clear()
            if not fixed and not recovered:issues.append('需要看到路线地标')
            return res
        pose,cam,rms=fit
        mask=np.full_like(im,255)
        for i,q in tags.items():
            if i in (0,99):cv.circle(mask,tuple(q.mean(0).astype(int)),int(w*.145),0,-1)
        stamp=now if direct else self.prev[-1]
        self.prev=im,pose,now,mask,stamp
        res.update(mode='direct' if direct else 'flow',age=round(now-stamp,3),height=round(cam,3),
                   rms=rms,measured=direct and all(ref[i].get('measured') for i in fixed))
        for i,name in [(0,'robot'),(99,'human')]:
            if i not in tags:
                self.tracks.pop(i,None)
                continue
            height=cfg[name+'Height']
            if height>cam-.18:
                issues.append('%02d 离镜头过近'%i)
                continue
            plane=plane_coords(unproject(tags[i],K,D),pose,height)
            sides=side_lengths(plane)
            ratio=sides/cfg[name+'Size']
            if (not np.isfinite(plane).all() or np.max(abs(ratio-1))>.28 or
                ratio.max()/ratio.min()>1.30):
                issues.append('%02d 核对贴标高度、黑框尺寸和水平度'%i)
                continue
            pos=plane.mean(0)
            if np.max(abs(pos))>55:continue
            forward=plane[:2].mean(0)-pos
            heading=math.degrees(math.atan2(forward[0],-forward[1]))%360
            old=self.tracks.get(i)
            # Only damp small fluctuations. Never reuse a target from an occluded frame.
            sm=pos.copy()
            if old and 0<now-old[0]<.25 and np.linalg.norm(pos-old[1])<.07:
                sm=.6*pos+.4*old[1]
            self.tracks[i]=now,sm
            res['targets'][name]=dict(x=round(float(sm[0]),4),z=round(float(sm[1]),4),
                raw=pos.round(4).tolist(),yaw=round(heading,1),side=round(float(sides.mean()),4))
        if 'robot' not in res['targets']:issues.append('未锁定豆脚 00')
        return res

class Calibration:
    def __init__(self):
        self.views=[]
        self.size=None

    def add(self,im):
        sz=im.shape[::-1]
        if self.views and sz!=self.size:raise ValueError('采集期间分辨率变化，请重新开始')
        ok,pts=cv.findChessboardCornersSB(im,board_shape)
        if not ok:raise ValueError('未找到全部 7×10 个内角，请展示完整棋盘，移近或调整照明')
        pts=np.float32(pts).reshape(-1,2)
        if cv.contourArea(cv.convexHull(pts))<im.size*.028:raise ValueError('棋盘太小，请靠近镜头')
        for v in self.views:
            if min(np.linalg.norm(pts-v,axis=1).mean(),np.linalg.norm(pts[::-1]-v,axis=1).mean())<sz[0]*.035:
                raise ValueError('相似角度已经采集，请移到画面其他位置或改变倾角')
        self.views.append(pts)
        self.size=sz
        return len(self.views)

    def fit(self):
        n=len(self.views)
        if n<12:raise ValueError('至少需要 12 个角度')
        w,h=self.size
        cloud=np.vstack(self.views)
        if np.ptp(cloud[:,0])<.68*w or np.ptp(cloud[:,1])<.68*h:
            raise ValueError('覆盖范围太小，请补拍边缘与四角')
        rms,K,D,rs,ts=cv.calibrateCamera([board]*n,self.views,self.size,None,None,flags=cv.CALIB_FIX_K3)
        if not np.isfinite(rms) or rms>1.1 or not .2*w<K[0,0]<3*w or abs(K[0,0]/K[1,1]-1)>.12:
            raise ValueError('标定不可靠，请清空后重拍清晰、多倾角棋盘')
        if max(np.linalg.norm(r[:2]) for r in [cv.Rodrigues(r)[0][:,2] for r in rs])<.23:
            raise ValueError('缺少倾斜样本，请补拍倾斜约 25 度的棋盘')
        return dict(K=K.tolist(),D=D.flatten().tolist(),size=self.size,rms=round(rms,3),views=n)
