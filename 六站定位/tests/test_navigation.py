"""Run offline. No hardware, private media, network access or camera calibration is needed."""
import csv
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

import cv2 as cv
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from capture import Recorder
from vision import Tracker, dictionary
from simulate import scene

CFG = json.loads((ROOT / 'defaults.json').read_text(encoding='utf-8'))


class NavigationTests(unittest.TestCase):
    def test_inputs(self):
        detector = cv.aruco.ArucoDetector(dictionary)
        for n, stop in enumerate(CFG['stops'], start=2):
            self.assertEqual(stop['id'], n)
            self.assertFalse(stop['measured'])
            for card in [f"stop{stop['photo']}.jpg", f"mark{n}.jpg"]:
                img = cv.imread(str(ROOT / 'photos' / card), cv.IMREAD_GRAYSCALE)
                self.assertEqual(detector.detectMarkers(img)[1].ravel().tolist(), [n])
            self.assertGreater((ROOT/'voice'/f"{stop['voice']}.mp3").stat().st_size, 1000)
        for pdf, ids in [('六站地标', [2,3,4,5,6,7]), ('02补印', [2]), ('豆脚00', [0]), ('人员标99', [99])]:
            data = (ROOT / 'print' / (pdf + '.pdf')).read_bytes()
            pages = re.findall(b'\xff\xd8.*?\xff\xd9', data, re.S)
            decoded = []
            for page in pages:
                img = cv.imdecode(np.frombuffer(page, dtype=np.uint8), cv.IMREAD_GRAYSCALE)
                decoded.extend(detector.detectMarkers(img)[1].ravel().tolist())
            self.assertEqual(decoded, ids)

    def test_simulated_poses(self):
        for idx, stop in enumerate(CFG['stops']):
            im = scene(CFG, idx, robot=(.42,.12), person=(.04,-.20))
            data = Tracker().frame(im, CFG, 1, next_index=idx)
            self.assertEqual(data['refs'], [stop['id']])
            self.assertEqual(data['mode'], 'direct')
            self.assertFalse(data['measured'])
            for who, dx, dz in [('robot', .42, .12), ('human', .04, -.20)]:
                expected = [stop['x'] + dx, stop['z'] + dz]
                self.assertLess(np.linalg.norm(np.array(data['targets'][who]['raw'])-expected), .06)

    def test_no_false_poses(self):
        tracker = Tracker()
        result = tracker.frame(scene(CFG, 0), CFG, 1, next_index=4)
        self.assertIn(2, result['ignored'])
        self.assertEqual(result['refs'], [])
        self.assertEqual(result['targets'], {})
        result = tracker.frame(scene(CFG, 2, robot=None, person=None), CFG, 3, next_index=2)
        self.assertEqual(result['refs'], [4])
        self.assertEqual(result['targets'], {})
        result = tracker.frame(scene(CFG, 2, floor=False), CFG, 5, next_index=2)
        self.assertEqual(result['mode'], 'lost')
        self.assertEqual(result['targets'], {})

    def test_recorder(self):
        with tempfile.TemporaryDirectory() as tmp:
            rec = Recorder(tmp)
            stream = dict(mime='video/mp4', label='sim', width=640, height=480, fps=30)
            started = rec.start({'top':stream, 'body':stream}, CFG, None)
            folder = Path(started['folder'])
            q = dict(id=[started['id']])
            def call(op, data):
                return rec.api('/capture/'+op, q, json.dumps(data).encode(), CFG, None)
            call('timing', dict(top=0, body=.01, utc='test'))
            for name in ['top','body']:
                fields = dict(q, ch=[name], i=[0], t=[1], tc=[1000])
                rec.chunk(fields, b'simulated')
                self.assertTrue(rec.chunk(fields, b'simulated')['duplicate'])
            call('log', dict(events=[[.35,'同步点',1]]))
            end = call('stop', dict(reason='', top=1, body=1, duration=1.1))
            self.assertEqual(end['state'], '完成')
            for video in ['顶摄.mp4','机身.mp4']:
                self.assertEqual((folder/video).read_bytes(), b'simulated')
            with (folder/'事件.csv').open(encoding='utf-8-sig') as f:
                self.assertEqual(list(csv.reader(f))[-1], ['0.35','同步点','1'])


if __name__ == '__main__':
    unittest.main()
