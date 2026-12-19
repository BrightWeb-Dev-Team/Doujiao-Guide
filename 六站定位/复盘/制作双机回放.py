from pathlib import Path
import subprocess as sp, tempfile, json, re, sys
from 逐帧复核 import select_folder, video_pair
from PIL import Image,ImageDraw,ImageFont
from functools import lru_cache
from datetime import datetime
here=Path(__file__).resolve().parent
root=here.parent
run=select_folder(sys.argv[1] if len(sys.argv)>1 else None)
top,front=video_pair(run)
out=run/'复盘'
if not (out/'复播时间.json').exists():
 raise SystemExit('请先运行逐帧复核，再合成回放。')
target=out/'双机讲解-02至07.mp4'
if target.exists():
 target=out/('双机讲解-02至07-'+datetime.now().strftime('%Y%m%d-%H%M%S-%f')+'.mp4')
cfg=json.loads((root/'defaults.json').read_text())
stops=cfg['stops']
times=json.loads((out/'复播时间.json').read_text())
words={int(i):t for i,t in [s.split('|',1) for s in (root/'voice.txt').read_text().splitlines()]}
def duration(file):
 return float(sp.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(file)],text=True).strip())
duration_s=min(duration(top),duration(front))
voices=[root/'voice'/(str(q['voice'])+'.mp3') for q in stops]
if len(times)!=6 or [item[0] for item in times]!=[q['id'] for q in stops]:
 raise SystemExit('时间表与默认六站路线不一致。')
if times[-1][1]+duration(voices[-1])>duration_s:
 raise SystemExit('最后一段录像过短，无法放完 07 的讲解。')
def fmt(t):
 return '%02d:%02d'%(int(t//60),int(t%60))
@lru_cache(None)
def font(n,latin=False):
 return ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf' if latin else '/System/Library/Fonts/STHeiti Medium.ttc',n)
white='#f0f7f6';dim='#a3b9c8';mint='#70edc7';amber='#ffc575';dark='#0d1c28';navy='#152d3d'
def draw(i,detail,caption):
 im=Image.new('RGB',(1920,1080),dark)
 d=ImageDraw.Draw(im)
 def tx(x,y,t,n,color=white,align='lm',en=False):
  d.text((x,y),t,font=font(n,en),fill=color,anchor=align)
 def circle(x,y,r,c):d.ellipse((x-r,y-r,x+r,y+r),fill=c)
 def pill(x,y,w,h,label,fg,bg):
  d.rounded_rectangle((x,y,x+w,y+h),h//2,bg)
  tx(x+w/2,y+h/2-1,label,24,fg,'mm')
 d.rectangle((0,0,1919,116),navy)
 for x,k,title,info in [(0,'A','顶摄','TOP'),(960,'B','机身前视','FRONT')]:
  d.rounded_rectangle((x+47,31,x+101,85),12,mint if not x else amber)
  tx(x+74,58,k,29,dark,'mm',True);tx(x+123,58,title,35)
  tx(x+895,58,info,26,dim,'rm',True)
 d.line((959,25,959,91),fill='#36505e',width=2)
 d.rectangle((0,658,1919,661),fill='#28485a')
 pill(50,699,200,52,'豆脚  /  导览',dark,mint)
 tx(279,725,'HackFlows',29,white,'lm',True)
 tx(1865,725,'双机实拍    /    按地标复播    /    讲解后配',26,dim,'rm')
 points=[166+318*j for j in range(6)]
 for j,(stop,x) in enumerate(zip(stops,points)):
  if j<5:d.line((x,830,points[j+1],830),fill='#4bb59c' if j<i else '#345063',width=5)
  if j==i:circle(x,830,45,'#1c574e')
  circle(x,830,33,amber if j==i else mint if j<i else '#29475b')
  tx(x,830,f"{stop['id']:02}",27,dark if j<=i else '#b5cbd8','mm',True)
  tx(x,898,stop['name'],34,amber if j==i else white if j<i else dim,'mm')
  tx(x,944,fmt(times[j][1]),23,dim,'mm',True)
 d.rounded_rectangle((49,980,1871,1054),18,navy)
 tx(82,1017,detail,26,mint)
 tx(310,1017,caption,33,white)
 return im
scenes=[(0,-1,'起点','门厅 02　·　等待顶摄识别地标')]
for j,(tag,start) in enumerate(times):
 assert tag==stops[j]['id']
 dur=duration(voices[j])
 txt=words[stops[j]['voice']].replace('哈克弗洛斯','HackFlows')
 parts=[p for p in re.split(r'(?<=[。，！？，])',txt) if p]
 lines=[]
 for part in parts:
  if not lines or len(part)+len(lines[-1])>32:lines.append(part)
  else:lines[-1]+=part
 t=start
 for line in lines:
  scenes.append((t,j,'第 %d 站  /  %02d'%(j+1,tag),line))
  t+=dur*len(line)/len(txt)
 if j<5:
  q=stops[j+1]
  scenes.append((start+dur,j,'跟随豆脚',f"下一站　{q['id']:02}　{q['name']}"))
 else:scenes.append((start+dur,j,'导览完成','07 舞台前是终点。01 只作回程参考。'))
scenes.sort()
with tempfile.TemporaryDirectory() as td:
 tmp=Path(td)
 timeline=['ffconcat version 1.0']
 for n,(t,i,detail,line) in enumerate(scenes):
  f=tmp/f'{n:03}.png'
  im=draw(i,detail,line);im.save(f,compress_level=2)
  end=scenes[n+1][0] if n+1<len(scenes) else duration_s+.5

  timeline.extend([f"file '{f}'",'option framerate 30',f'duration {end-t:.6f}'])
 timeline.extend([f"file '{f}'",'option framerate 30'])
 (tmp/'timeline.txt').write_text('\n'.join(timeline)+'\n')
 metadata=[';FFMETADATA1','title=豆脚 · 02 到 07 双机复盘','comment=左右两路均来自现场，讲解依据顶摄原片中的标记事后配入。']
 for j,(tag,t) in enumerate(times):
  end=times[j+1][1] if j+1<6 else duration_s
  metadata.extend(['[CHAPTER]','TIMEBASE=1/1000','START='+str(0 if j==0 else round(t*1000)),'END='+str(round(end*1000)),f"title={tag:02} {stops[j]['name']}"])
 (tmp/'chapters.txt').write_text('\n'.join(metadata)+'\n')
 cmd=['ffmpeg','-loglevel','error','-nostdin','-n','-i',str(top),'-i',str(front),'-f','concat','-safe','0','-i',str(tmp/'timeline.txt')]
 for voice in voices:cmd+=['-i',str(voice)]
 cmd+=['-i',str(tmp/'chapters.txt')]
 graph=[]
 for i in (0,1):graph.append(f'[{i}:v]setpts=PTS-STARTPTS,fps=30,scale=960:540:force_original_aspect_ratio=decrease:flags=lanczos,pad=960:540:(ow-iw)/2:(oh-ih)/2,setsar=1[v{i}]')
 graph+=['[v0][v1]hstack=shortest=1[pair]','[2:v]fps=30,format=yuv420p[bg]','[bg][pair]overlay=x=0:y=118:shortest=1,format=yuv420p[v]']
 for j,(tag,t) in enumerate(times):graph.append(f'[{j+3}:a]aresample=48000,adelay={round(t*1000)}:all=1[a{j}]')
 graph.append(''.join(f'[a{i}]' for i in range(6))+'amix=inputs=6:normalize=0,apad[a]')
 cmd+=['-filter_complex',';'.join(graph),'-map','[v]','-map','[a]','-map_chapters','9','-map_metadata','9','-t',str(duration_s),'-c:v','libx264','-preset','veryfast','-threads','5','-crf','20','-c:a','aac','-b:a','128k','-movflags','+faststart',str(tmp/'both.mp4')]
 sp.run(cmd,check=True)
 import shutil
 shutil.move(str(tmp/'both.mp4'),str(target))
print('已生成',target,flush=True)
