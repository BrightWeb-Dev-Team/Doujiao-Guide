"""Loopback-only, ordered two-camera sink. A closed tab leaves recoverable partial files."""
from datetime import datetime
from pathlib import Path
from threading import Lock
import csv
import json
import math
import secrets
import shutil
import time

CHANNEL = {'top': '顶摄', 'body': '机身'}
HEADER = ['Mac秒','定位方式','地标','实测地标','豆脚X米','豆脚Z米','人员标X米','人员标Z米','机高米','重投影误差像素','帧来源秒']
VIDEO_HEADER = ['Mac秒','来源','视频秒','已显示帧数','采集时间相对起点秒','接收时间相对起点秒']
MARGIN = 120 * 1024 * 1024

def moment():
    return datetime.now().astimezone().isoformat(timespec='milliseconds')

def require(test, reason):
    if not test:
        raise ValueError(reason)

def seconds(t):
    x = float(t)
    require(math.isfinite(x) and -.2 <= x < 864000, '录制时间无效')
    return round(x, 5)

def table(path, *rows):
    new = not path.exists()
    with path.open('a', encoding='utf-8-sig' if new else 'utf-8', newline='') as f:
        csv.writer(f).writerows(rows)

class Recorder:
    def __init__(self, root):
        self.root = Path(root) / '双路记录'
        self.lock = Lock()
        self.run = None
        self.last = 0

    def save(self):
        p = self.folder/'同步.json'
        tmp = p.with_suffix('.tmp')
        tmp.write_text(json.dumps(self.run, ensure_ascii=False, allow_nan=False, indent=2), encoding='utf8')
        tmp.replace(p)

    def start(self, data, config, lens):
        if self.run and time.monotonic()-self.last > 30:
            self.run.update(state='中断', reason='超过 30 秒没有收到数据', closed=moment())
            self.save()
            self.run = None
        require(not self.run, '已有录制，请先停止另一窗口的录制')
        channels = {}
        for k, name in CHANNEL.items():
            stream = data[k]
            mime = stream['mime'].split(';')[0].lower().strip()
            require(mime in ('video/webm','video/mp4'), '录像格式不支持')
            channels[k] = dict(file=name+'.'+mime[6:], label=str(stream['label'])[:180], mime=str(stream['mime'])[:128],
                               width=int(stream['width']), height=int(stream['height']), fps=float(stream['fps'] or 0),
                               chunks=0, bytes=0)
        self.root.mkdir(exist_ok=True)
        require(shutil.disk_usage(self.root).free > MARGIN * 2, '磁盘剩余空间不足，请先腾出空间')
        uid = datetime.now().strftime('%Y%m%d-%H%M%S-')+secrets.token_hex(5)
        self.folder = self.root / uid
        self.folder.mkdir()
        table(self.folder/'轨迹.csv', HEADER)
        table(self.folder/'视频帧.csv', VIDEO_HEADER)
        table(self.folder/'分段.csv', ['Mac秒','来源','序号','字节数','浏览器分段时间码毫秒'])
        table(self.folder/'事件.csv', ['Mac秒','动作','编号'])
        self.run = dict(id=uid, state='录制中或未正常结束', opened=moment(), streams=channels, config=config, lens=lens,
            note='Mac 单调时钟。录制调用时间与帧到达时间不等于传感器同步。原始视频不含麦克风。')
        self.last = time.monotonic()
        self.save()
        return dict(id=uid, folder=str(self.folder))

    def chunk(self, query, data):
        k = query['ch'][0]
        ch = self.run['streams'][k]
        num = int(query['i'][0])
        # Identical POST replay is safe when a response has been lost.
        if num == ch['chunks']-1 and num>=0 and ch['lastBytes']==len(data):
            return dict(ok=True, duplicate=True)
        require(num==ch['chunks'] and data, '分段顺序异常，已保留收到的内容')
        t = seconds(query['t'][0])
        tc = float(query['tc'][0])
        require(math.isfinite(tc), '时间码无效')
        require(shutil.disk_usage(self.folder).free > MARGIN, '磁盘空间不足')
        with (self.folder/ch['file']).open('ab') as f:
            pos = f.tell()
            try:
                f.write(data)
                f.flush()
            except OSError:
                f.seek(pos)
                f.truncate()
                raise
        ch.update(chunks=num+1, bytes=ch['bytes']+len(data), lastBytes=len(data), lastChunkSec=t)
        table(self.folder/'分段.csv', [t,k,num,len(data),tc])
        self.save()
        return dict(ok=True)

    def record_log(self, data):
        for name, keys, columns in [('轨迹.csv','positions',len(HEADER)),('视频帧.csv','frames',len(VIDEO_HEADER)),('事件.csv','events',3)]:
            rows = data.get(keys, [])
            require(isinstance(rows,list) and len(rows) <= 20000, '时间轴记录过大')
            for row in rows:
                require(isinstance(row, list) and len(row)==columns, '时间轴格式不正确')
                row[0] = seconds(row[0])
                for v in row[1:]:
                    if isinstance(v, str):
                        require(len(v)<=300 and not v.lstrip().startswith(('=', '+', '-', '@')), '文本格式不正确')
                    else:
                        require(v is None or isinstance(v,(int,float)) and math.isfinite(v), '数值格式不正确')
            if rows:
                table(self.folder/name, *rows)
        return dict(ok=True)

    def api(self, path, query, binary, config, lens):
        with self.lock:
            if path=='/capture/start':
                return self.start(json.loads(binary),config,lens)
            require(self.run and self.run['id']==query['id'][0], '找不到本次录制，请重新开始')
            self.last=time.monotonic()
            if path=='/capture/chunk':
                return self.chunk(query,binary)
            data=json.loads(binary)
            if path=='/capture/log':
                return self.record_log(data)
            if path=='/capture/timing':
                for k in CHANNEL:
                    self.run['streams'][k]['startSec']=seconds(data[k])
                self.run.update(startUTC=str(data['utc'])[:40])
                self.save()
                return dict(ok=True)
            if path=='/capture/stop':
                why=str(data.get('reason',''))[:320]
                for k, ch in self.run['streams'].items():
                    if not ch['bytes'] or ch['chunks']!=data.get(k) or 'startSec' not in ch:
                        why = why or '未收到完整的双路视频'
                    ch['framesPresented']=data.get(k+'Frames')
                self.run.update(state='中断' if why else '完成', reason=why, closed=moment(), duration=seconds(data['duration']))
                self.save()
                result=dict(folder=str(self.folder), state=self.run['state'], reason=why,
                            streams=self.run['streams'], duration=self.run['duration'])
                self.run=None
                return result
            raise ValueError('未知录像操作')
