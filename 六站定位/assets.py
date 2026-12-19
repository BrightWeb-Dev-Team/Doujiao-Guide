from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import cv2 as cv,numpy as np,json,re
A=cv.aruco
dic=A.getPredefinedDictionary(A.DICT_4X4_250)
detect=A.ArucoDetector(dic)
font=lambda size:ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',size)
bfont=lambda size:ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',size)
Path('print').mkdir(exist_ok=True)
Path('photos').mkdir(exist_ok=True)
for i in [*range(8),99]:
 mark=A.generateImageMarker(dic,i,360)
 cv.imwrite(f'photos/mark{i}.jpg',cv.copyMakeBorder(mark,60,60,60,60,cv.BORDER_CONSTANT,value=255),[cv.IMWRITE_JPEG_QUALITY,98])
cfg=json.loads(Path("defaults.json").read_text())
out=cfg['stops']
def page(i,text,sub,mm=160):
 im=Image.new('L',(2100,2970),255)
 d=ImageDraw.Draw(im)
 d.polygon([(1050,42),(996,124),(1104,124)],0)
 d.text((1050,204),text,font=font(62),fill=0,anchor='mm')
 n=mm*10
 im.paste(Image.fromarray(A.generateImageMarker(dic,i,600)).resize((n,n),0),(1050-n//2,1485-n//2))
 d.text((1050,2650),f'ID  {i:02}     /     {mm} mm',font=bfont(88),fill=0,anchor='mm')
 d.text((1050,2820),sub,font=font(53),fill=0,anchor='mm')
 return im
def pdf(name,pages):
 f=Path('print')/(name+'.pdf')
 a,*b=[p.copy() for p in pages]
 a.save(f,resolution=254,save_all=True,append_images=b,quality=96)
 print(f,[int(detect.detectMarkers(cv.imdecode(np.frombuffer(x,np.uint8),0))[1].flatten()[0]) for x in re.findall(b'\xff\xd8.*?\xff\xd9',f.read_bytes(),re.S)])
pg=[page(q['id'],'MAP UP  /  -Z',f"{q['name']}    X {q['x']:.3f}    Z {q['z']:.3f}") for j,q in enumerate(out)]
pdf('六站地标',pg)
pdf('02补印',[pg[0]])
pdf('人员标99',[page(99,'水平朝上  /  手持或腰侧托板','人员标  ·  保留白边  ·  实测离地高度',80)])
pdf('豆脚00',[page(0,'箭头朝机器人正前方  /  FRONT','顶标  ·  保留白边  ·  不要被头套遮住',60)])
