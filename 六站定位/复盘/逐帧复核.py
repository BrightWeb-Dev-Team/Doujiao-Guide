"""Scan one recording and run the same landmark rules as the live console."""
from pathlib import Path
import sys
import json
import shutil
import subprocess
import cv2 as cv

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from vision import Tracker


def video_pair(folder):
    def choose(name):
        files = [folder / (name + e) for e in ('.mp4', '.webm')]
        return next((f for f in files if f.is_file()), None)
    return choose('顶摄'), choose('机身')


def select_folder(value=None):
    if value:
        selected = Path(value).expanduser().resolve()
        if not selected.is_dir() or not all(video_pair(selected)):
            raise SystemExit('请选择同时包含顶摄和机身原片的录制目录。')
        return selected
    for folder in sorted((ROOT / '双路记录').glob('*'), reverse=True):
        info = folder / '同步.json'
        if info.is_file() and all(video_pair(folder)):
            if json.loads(info.read_text(encoding='utf-8'))['state'] == '完成':
                return folder
    raise SystemExit('暂时没有完整的双录。请先点「停止并保存」，或指定录制目录。')


def scan(folder):
    cfg = json.loads((ROOT/'defaults.json').read_text(encoding='utf-8'))
    path = video_pair(folder)[0]
    video = cv.VideoCapture(str(path))
    if not video.isOpened():
        raise SystemExit('无法解码顶摄视频，请检查文件。')
    tracker = Tracker()
    index, prev = 0, -1.0
    fps = video.get(cv.CAP_PROP_FPS) or 30
    last = None
    # Local pipe only. The JS route engine supplies the next expected marker.
    proc = subprocess.Popen(['node', str(Path(__file__).with_name('回放识别.cjs'))],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf-8')
    try:
        while True:
            ok, frame = video.read()
            if not ok:
                break
            time = video.get(cv.CAP_PROP_POS_MSEC) / 1000
            if time <= prev or not 0 <= time < 864000:
                time = prev + 1 / fps
            prev = time
            result = tracker.frame(cv.cvtColor(frame, cv.COLOR_BGR2GRAY), cfg, time, next_index=index)
            record = {k:result[k] for k in ['refs','ignored','tags','size']}
            record['t'] = time
            proc.stdin.write(json.dumps(record) + '\n')
            proc.stdin.flush()
            reply = proc.stdout.readline()
            if not reply:
                raise SystemExit('识别进程提前退出。请检查 Node.js 与 ffprobe。')
            index = int(reply)
            if last != index:
                print(f'{time:7.2f} 秒    已通过 {index} / 6 站', flush=True)
                last = index
            if index == len(cfg['stops']):
                break
        proc.stdin.close()
        times = json.loads(proc.stdout.readline())
        if proc.wait() or len(times) != len(cfg['stops']):
            raise SystemExit(f'只通过 {len(times)} / 6 站，保留原片，不合成缺站的回放。')
        return times
    finally:
        video.release()
        if proc.poll() is None:
            proc.terminate()
            proc.wait()


if __name__ == '__main__':
    if not all(shutil.which(n) for n in ('node','ffprobe')):
        raise SystemExit('请先安装 Node.js 和 FFmpeg。')
    folder = select_folder(sys.argv[1] if len(sys.argv)>1 else None)
    print('复核', folder, flush=True)
    times = scan(folder)
    out = folder / '复盘'
    out.mkdir(exist_ok=True)
    (out / '复播时间.json').write_text(json.dumps(times), encoding='utf-8')
    print(out / '复播时间.json')
