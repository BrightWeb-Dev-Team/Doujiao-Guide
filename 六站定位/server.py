from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import unquote,urlsplit,parse_qs
from threading import Lock
import base64,os,sys,webbrowser,mimetypes,time,json,math,traceback
from vision import Tracker,Calibration,cv,np
from simulate import scene
from capture import Recorder
root=Path(__file__).resolve().parent
os.chdir(root)
recorder=Recorder(root)
cfgfile=Path('现场配置.json')
lensfile=Path('镜头参数.json')
def read(f):return json.loads(Path(f).read_text(encoding='utf8'))
def save(f,data):
    tmp=f.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False),encoding='utf8')
    tmp.replace(f)
def validate(c):
    def between(a,lo,hi):
        if type(a) not in (float,int) or not lo<=a<=hi:raise ValueError('数值超出范围或为空')
    for k,lo,hi in [('groundSize',.05,.45),('robotSize',.025,.25),('humanSize',.025,.30),('hfov',30,138),
                    ('dwell',.2,6),('camHeight',.8,8),('robotHeight',0,3),('humanHeight',0,3)]:
        between(c[k],lo,hi)
    if max(c['robotHeight'],c['humanHeight'])>c['camHeight']-.18:raise ValueError('请将标记置于镜头下方至少 18 cm')
    if c.get('trigger','metric') not in ('landmark','metric'):raise ValueError('播报模式无效')
    if c.get('returnTag',1)!=1:raise ValueError('回程标为 01')
    if type(c.get('heightMeasured',False))!=bool:raise ValueError('请确认高度实测状态')
    ids={0,1,99}
    if len(c['stops'])!=6 or len(c['extra'])>60:raise ValueError('需要六个站点')
    for a in c['stops']+c['extra']:
        i=a['id']
        if type(i)!=int or not 1<=i<=249 or i in ids:raise ValueError('编号需唯一，00、99 是目标标，01 只作回程参考')
        ids.add(i)
        between(a['x'],-50,50);between(a['z'],-50,50);between(a['angle'],-360,360)
        if type(a['measured'])!=bool:raise ValueError('请确认实测状态')
    for a in c['stops']:
        if not isinstance(a['name'],str) or not a['name'].strip() or len(a['name'])>32:raise ValueError('请填写站名')
        between(a['radius'],.15,2)
        for key in ['photo','voice']:
            if type(a[key])!=int or not 1<=a[key]<=6:raise ValueError('照片或语音编号不正确')
    return c
cfg=validate(read(cfgfile if cfgfile.exists() else 'defaults.json'))
lens=read(lensfile) if lensfile.exists() else None
track=Tracker();fake=Tracker();cal=Calibration()
lock=Lock()
def jpeg(data):
    if not data:raise ValueError('没有收到相机画面')
    image=cv.imdecode(np.frombuffer(data,np.uint8),cv.IMREAD_GRAYSCALE)
    if image is None:raise ValueError('图像不可用')
    return image
def api(path,query,data):
    global cfg,lens,cal
    now=time.monotonic()
    if path=='/config':
        if data:
            candidate=validate(json.loads(data))
            save(cfgfile,candidate); cfg=candidate
            track.reset();fake.reset()
        return dict(cfg=cfg,lens=lens,count=len(cal.views))
    if path=='/version':
        return dict(version='doujiao-0207-v2',directory=str(root))
    if path=='/reset':
        track.reset();fake.reset()
        return dict(ok=True)
    if path=='/frame':
        serial=query.get('camera',[''])[0]
        if lens and serial!=lens['camera']:raise ValueError('当前相机与标定设备不一致，请选回原设备或清除镜头参数')
        return track.frame(jpeg(data),cfg,now,lens,int(query.get('next',['0'])[0]))
    if path=='/sim':
        n=int(query['n'][0]);t=float(query['t'][0])
        if not 0<=n<6 or not math.isfinite(t):raise ValueError('无效序号')
        im=scene(cfg,n,t,rx=.04*math.sin(t),ry=.03*math.cos(t),rz=.13*math.sin(t),
                 robot=(.42+.04*math.cos(t),.12),person=(.04,-.20))
        result=fake.frame(im,cfg,now)
        result.update(jpg=base64.b64encode(cv.imencode('.jpg',im)[1]).decode(),simulation=True)
        return result
    if path=='/board':
        name=query.get('camera',[''])[0]
        if not cal.views:cal.camera=name
        if name!=cal.camera:raise ValueError('相机已更换，请重置样本')
        return dict(count=cal.add(jpeg(data)))
    if path=='/fit':
        result=cal.fit()
        result['camera']=cal.camera
        save(lensfile,result);lens=result;track.reset()
        return dict(lens=lens)
    if path=='/clear-board':
        cal=Calibration()
        return dict(count=0)
    if path=='/clear-lens':
        lensfile.unlink(missing_ok=True);lens=None;track.reset()
        return dict(lens=None)
    raise ValueError('未找到功能')

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,b,kind='application/json',code=200):
        if not isinstance(b,bytes):b=json.dumps(b,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(code);self.send_header('Content-Type',kind)
        self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(b)))
        self.end_headers();self.wfile.write(b)
    def local(self):
        name='127.0.0.1:'+str(self.server.server_port)
        return self.headers.get('Host')==name and self.headers.get('Origin','http://'+name)=='http://'+name
    def do_GET(self):
        uri=unquote(urlsplit(self.path).path).lstrip('/') or 'index.html'
        # A clean checkout uses marker cards. Optional on-site photos stay on this Mac.
        if uri=='六站贴标图.jpg' and not (root/uri).is_file():
            uri='photos/route.jpg'
        elif uri in {f'photos/{n}.jpg' for n in range(1,7)} and not (root/uri).is_file():
            uri='photos/stop'+Path(uri).name
        f=(root/uri).resolve()
        if not self.local() or root not in f.parents or not f.is_file() or not (
            uri in ('index.html','dual.js','ui.js','logic.js','style.css','defaults.json','六站贴标图.jpg','说明.html')
            or len(Path(uri).parts)==2 and f.parent in (root/'photos',root/'print',root/'voice') and f.suffix in ('.jpg','.pdf','.mp3')):
            self.send_error(404);return
        self.reply(f.read_bytes(),mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    def do_POST(self):
        if not self.local() or self.headers.get('X-Guide')!='six':return self.send_error(403)
        try:
            n=int(self.headers.get('Content-Length','0'))
            u=urlsplit(self.path)
            video=u.path=='/capture/chunk'
            if not 0<=n<=(32_000_000 if video else 8_000_000):raise ValueError('单次数据太大，请重试')
            data=self.rfile.read(n)
            if len(data)!=n:raise ValueError('数据接收不完整')
            if u.path.startswith('/capture/'):
                result=recorder.api(u.path,parse_qs(u.query),data,cfg,lens)
            else:
                with lock:
                    if recorder.run and (u.path in ('/fit','/clear-lens') or (u.path=='/config' and data)):
                        raise ValueError('录像期间不能改动标定或路线')
                    result=api(u.path,parse_qs(u.query),data)
            self.reply(result)
        except (ConnectionResetError,BrokenPipeError):pass
        except (ValueError,KeyError,TypeError,IndexError,OSError) as exc:self.reply(dict(error=str(exc)),code=400)
        except Exception:
            traceback.print_exc();self.reply(dict(error='处理失败，请检查画面与标定参数'),code=500)
if __name__=='__main__':
    port=int(os.getenv('SIX_PORT','8746'))
    try:server=ThreadingHTTPServer(('127.0.0.1',port),Handler)
    except OSError:server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    with server:
        url='http://127.0.0.1:%d/'%server.server_port
        print('豆脚定位   '+url+'   保持此窗口开启，按 Ctrl+C 退出',flush=True)
        if '--quiet' not in sys.argv:webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
