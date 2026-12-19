"""Render independent ground truth for offline testing of camera projection."""
import cv2 as cv
import numpy as np
from functools import lru_cache
from vision import dictionary
@lru_cache(64)
def icon(i):
    b=cv.aruco.generateImageMarker(dictionary,i,360)
    return cv.copyMakeBorder(b,60,60,60,60,cv.BORDER_CONSTANT,value=255)

def scene(cfg,idx=0,dt=0,*,W=1280,H=720,rx=.05,ry=-.025,rz=.04,fov=None,dist=None,camheight=None,
          robot=(.44,.04),person=(.12,-.12),floor=True,blur=.55,extra=None,offset=(.17,-.04)):
    q=cfg['stops'][idx]
    origin=np.array([q['x'],q['z']],float)
    cam=np.r_[origin+offset,-(camheight or cfg['camHeight'])]
    f=W*.5/np.tan(np.radians(fov or cfg['hfov'])/2)
    mat=np.array([[f,0,W*.5],[0,f,H*.5],[0,0,1.]])
    view=np.array([rx,ry,rz],float)
    img=np.full((H,W),170,np.uint8)
    corners=np.float32([[59.5,59.5],[419.5,59.5],[419.5,419.5],[59.5,419.5]])
    def draw(i,point,size,ht,ang):
        c,s=np.cos(ang),np.sin(ang)
        a=np.array([[-c+s,-s-c],[c+s,s-c],[c-s,s+c],[-c-s,-s+c]])*size/2
        xyz=np.column_stack((a+point-cam[:2],np.full(4,-ht-cam[2])))
        pts=np.float32(cv.projectPoints(xyz,view,np.zeros(3),mat,dist)[0].reshape(-1,2))
        m=cv.getPerspectiveTransform(corners,pts)
        cv.warpPerspective(icon(i),m,(W,H),dst=img,flags=cv.INTER_LINEAR,borderMode=cv.BORDER_TRANSPARENT)
    if floor:draw(q['id'],origin,cfg['groundSize'],0,np.radians(q['angle']))
    for a in extra or []:draw(a['id'],[a['x'],a['z']],cfg['groundSize'],0,np.radians(a['angle']))
    if robot is not None:draw(0,origin+robot,cfg['robotSize'],cfg['robotHeight'],.2+dt*.1)
    if person is not None:draw(99,origin+person,cfg['humanSize'],cfg['humanHeight'],-.3)
    return cv.GaussianBlur(img,(5,5),blur) if blur else img
