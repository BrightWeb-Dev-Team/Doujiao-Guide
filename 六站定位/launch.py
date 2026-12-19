"""Reuse the running copy in this exact folder, so a second click cannot start a competing recorder."""
from pathlib import Path
import http.client, os, sys, json, subprocess, webbrowser
root = Path(__file__).resolve().parent
port = int(os.getenv('SIX_PORT','8746'))
url = f'http://127.0.0.1:{port}/'
def running():
    c = http.client.HTTPConnection('127.0.0.1',port,timeout=.8)
    try:
        c.request('POST','/version',headers={'X-Guide':'six'})
        data = json.loads(c.getresponse().read(2048))
        return data.get('version')=='doujiao-0207-v2' and Path(data['directory']).resolve()==root
    except (OSError,ValueError,KeyError,AttributeError,http.client.HTTPException):
        return False
    finally:c.close()
if running():
    print('豆脚导航已在运行　'+url)
    if '--quiet' not in sys.argv:webbrowser.open(url)
else:
    os.chdir(root)
    os.execv(sys.executable,[sys.executable,str(root/'server.py'),*sys.argv[1:]])
