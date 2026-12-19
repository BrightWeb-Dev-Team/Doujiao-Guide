from PIL import Image,ImageFont,ImageDraw,ImageOps
import json,math
from pathlib import Path
c=json.load(open('defaults.json'))
F=lambda n:ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',n)
B=lambda n:ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',n)
ink='#122a39';teal='#087669';sub='#466674';peach='#ffb062';mint='#82ebd4'
im=Image.new('RGB',(1600,2040),'#f1f5f4');d=ImageDraw.Draw(im)
def text(x,y,t,n=28,color=ink,anc='lm',font=F):d.text((x,y),t,font=font(n),fill=color,anchor=anc)
text(65,66,'豆脚    /    六站导览与布标',52)
text(65,137,'面向舞台，图上方为前方。地标平贴地面，所有箭头朝舞台。按地标顺序讲解，坐标待量尺复核。',29,sub)
d.rounded_rectangle((65,192,1535,967),28,ink)
def xy(x,z):return round(607+x*31),round(579+z*31)
def rect(x,z,X,Z,col,t=''):
 d.rounded_rectangle((*xy(x,z),*xy(X,Z)),6,col)
 if t:text(*xy((x+X)/2,(z+Z)/2),t,24,'white','mm')
rect(-12.5,-11,12.5,11,'#294454')
rect(-7.5,-10.8,7.5,-8,'#102431','舞 台   ↑')
rect(-6,-3.8,-1,1.6,'#46616e','观众席')
rect(1,-3.8,6,1.6,'#46616e','观众席')
for x in [-9.9,7]:
 for z in [-4,0,4]:rect(x,z,x+2.8,z+2.7,'#3c5868')
for x in [-4.5,1.3]:rect(x,3,x+3.2,8,'#3c5868')
ps=[xy(q['x'],q['z']) for q in c['stops']]
path=ps[:]
for a,b in zip(path,path[1:]):
 d.line([a,b],mint,6)
 t=math.atan2(b[1]-a[1],b[0]-a[0])
 u,v=(a[0]+b[0])/2,(a[1]+b[1])/2
 d.polygon([(u+15*math.cos(t+e),v+15*math.sin(t+e)) for e in [0,2.4,-2.4]],mint)
cx,cy=xy(.45,10)
d.ellipse((cx-19,cy-19,cx+19,cy+19),'#587280')
text(cx,cy,'01',18,'white','mm',B)
text(cx+35,cy,'回程参考',22,'#c5d7e2')
for j,(q,(x,y)) in enumerate(zip(c['stops'],ps)):
 d.ellipse((x-26,y-26,x+26,y+26),peach if j in [0,5] else mint)
 text(x,y,f"{q['id']:02}",25,ink,'mm',B)
for j,q in enumerate(c['stops']):
 x=1060;y=298+101*j
 text(x,y,f"{j+1}    /    {q['id']:02}",26,mint,'lm',B)
 text(x+148,y,q['name'],36,'white')
 text(x+148,y+40,'地标 ID %02d'%q['id'],24,'#c3d4db')
text(1060,899,'沿用原标，连线只表示顺序。',26,'#cedce0')
# Always use the generated markers. Local camera images are never embedded here.
for j,q in enumerate(c['stops']):
 x=65+j%3*497;y=998+j//3*447
 a=Image.open('photos/mark%d.jpg'%q['id']).convert('RGB')
 card=Image.new('RGB',(476,330),'white')
 card.paste(a.resize((320,320),Image.Resampling.NEAREST),(78,5))
 card.save('photos/stop%d.jpg'%q['photo'],quality=97)
 im.paste(card,(x,y))
 text(x,y+366,f"{j+1}   {q['name']}   /   ID {q['id']:02}",29,teal)
 text(x,y+405,q['hint'],21,sub)
text(65,1930,'识标请用原来的地标。需补印时请选对应 PDF，A4 原尺寸打印，黑框外沿 16 cm。',26)
text(65,1986,'01 只作回程参考。门厅保留 02，若舞台附近有同号标，请移走或遮盖。',26)
im.save('photos/route.jpg',quality=94)
