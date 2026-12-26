"""Offline tests. No weights, microphone or external service required."""
import hashlib
import http.client
import json
from pathlib import Path
import tempfile
import threading
from types import SimpleNamespace
import unittest

import numpy as np

from engine import Engine, transcript, verified_clock
from models import matches, prepare, prepare_detector
from run import MAX_AUDIO, Server


class Stub:
    label = 'test'
    def music(self, samples):
        return .75 if len(samples) >= 14400 else 0

    def clean(self, samples):
        return samples * .5

    def transcribe(self, samples):
        return {'text': 'ここです。', 'language': 'ja'}

    def translate(self, text):
        return {'translatedText': 'Ở đây.'}


class Loopback(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = Server(Stub(), port=0)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def call(self, path, body=b'{}', **headers):
        conn = http.client.HTTPConnection(*self.server.server_address, timeout=2)
        data = {'Origin': 'chrome-extension://' + 'a' * 32, 'X-Zyno-Local': '1',
                'Content-Type': 'application/octet-stream' if path in ('/speech', '/clean', '/music') else 'application/json'}
        try:
            conn.request('POST', path, body, {**data, **headers})
            res = conn.getresponse()
            return res.status, res.read()
        finally:
            conn.close()

    def test_browser_only_and_no_third_party_hosts(self):
        self.assertEqual(self.server.server_address[0], '127.0.0.1')
        self.assertEqual(self.call('/health')[0], 200)
        for headers in ({'Origin': 'https://www.youtube.com'}, {'Host': 'example.org'},
                        {'X-Zyno-Local': '0'}, {'Origin': 'null'}):
            self.assertEqual(self.call('/translate', **headers)[0], 403)

    def test_malformed_inputs_never_trigger_models(self):
        for path, body, status in [
            ('/unknown', b'', 404), ('/translate', b'[1]', 400), ('/translate', b'{', 400),
            ('/translate', json.dumps({'text': 'x'*501}).encode(), 400),
            ('/clean', b'123', 400), ('/speech', bytes(12), 400), ('/speech', bytes(MAX_AUDIO+2), 413)
        ]:
            self.assertEqual(self.call(path, body)[0], status)
        self.assertEqual(self.call('/clean', b'12', **{'Content-Type': 'text/plain'})[0], 415)

    def test_music_route_is_local_only_and_validates_audio(self):
        self.assertEqual(self.call('/music', b'123')[0], 400)
        self.assertEqual(self.call('/music', bytes(MAX_AUDIO + 2))[0], 413)
        self.assertEqual(self.call('/music', bytes(32000), Origin='https://youtube.com')[0], 403)
        self.assertEqual(json.loads(self.call('/music', bytes(32000))[1])['score'], .75)
        self.assertTrue(json.loads(self.call('/health')[1])['music'])

    def test_detector_limits_history_and_bypasses_silence_or_tiny_input(self):
        engine = Engine.__new__(Engine)
        engine.tagger_lock = threading.Lock()
        calls = []
        fake = SimpleNamespace(accept_waveform=lambda hz, x: calls.append((hz, len(x))))
        engine.tagger = SimpleNamespace(create_stream=lambda: fake, compute=lambda stream: [
            SimpleNamespace(index=0, prob=.94), SimpleNamespace(index=137, prob=.223456)])
        self.assertEqual(engine.music(np.zeros(32000)), 0)
        self.assertEqual(engine.music(np.ones(8000)), 0)
        self.assertEqual(engine.music(np.ones(80000)), .2235)
        self.assertEqual(calls, [(16000, 32000)])

    def test_clock_repair_requires_agreement_and_same_surrounding_speech(self):
        bad, good = '午後、五日です。', '午後、六時です。'
        self.assertTrue(verified_clock(bad, good, '午後六時です。'))
        self.assertFalse(verified_clock(bad, good, '午後五時です。'))
        self.assertFalse(verified_clock(bad, good, '午後六時ではありません。'))
        self.assertFalse(verified_clock(bad, '朝六時です。', '朝六時です。'))
        self.assertFalse(verified_clock('来月の五日です。', good, good))
        engine = Engine.__new__(Engine)
        engine.speech_lock = threading.Lock()
        calls = []
        def decode(pcm, rate=1):
            calls.append(rate)
            return {'text': bad if rate == 1 else good}
        engine._decode = decode
        self.assertEqual(engine.transcribe(np.ones(64000))['text'], bad)
        self.assertEqual(engine.transcribe(np.ones(24000))['text'], good)
        self.assertEqual(calls, [1, 1, .96, 1.04])

    def test_detector_integrity_required_for_offline_start(self):
        with tempfile.TemporaryDirectory() as work:
            directory = Path(work)
            (directory / 'ced-model.int8.onnx').write_bytes(b'broken')
            with self.assertRaises(SystemExit):
                prepare_detector(directory, False)

    def test_pcm_endpoints_and_translation(self):
        pcm = np.array([-32768, -7000, 0, 2000, 32766], '<i2')
        code, body = self.call('/clean', pcm.tobytes())
        self.assertEqual(code, 200)
        np.testing.assert_array_equal(np.frombuffer(body, '<i2'), pcm // 2)
        self.assertEqual(json.loads(self.call('/speech', bytes(16000))[1])['text'], 'ここです。')
        body = json.dumps({'text': 'ここです。'}).encode()
        self.assertEqual(json.loads(self.call('/translate', body)[1])['translatedText'], 'Ở đây.')

    def test_denoise_keeps_position_and_length_across_fft_frames(self):
        # Simulate a filter truncating the last incomplete hop.
        engine = Engine.__new__(Engine)
        engine.filter_lock = threading.Lock()
        engine.denoiser = SimpleNamespace(run=lambda data, rate: SimpleNamespace(samples=data[:len(data)//256*256]))
        for n in (1, 257, 10000, 64001):
            data = np.arange(n, dtype=np.float32)
            np.testing.assert_array_equal(engine.clean(data), data)

    def test_speech_timestamps_remain_aligned_after_normalization(self):
        result = SimpleNamespace(text='旅 行。 今日は？', tokens=list('旅 行。 今日は？'),
                                 timestamps=[i/10 for i in range(10)])
        value = transcript(result)
        self.assertEqual(value['text'], '旅行。 今日は？')
        self.assertEqual(transcript(result, .96)['boundaries'][0]['seconds'], .48)
        self.assertEqual(value['boundaries'], [{'index': 4, 'seconds': .5}])
        result.text = '旅行。明日は？'
        self.assertEqual(transcript(result)['boundaries'], [])

    def test_speaker_boundaries_require_a_complete_turn_and_a_gap(self):
        tokens = ['おはようございます', '、', 'どうぞ', 'こんばんは', '、', 'これ', 'から']
        result = SimpleNamespace(text=''.join(tokens), tokens=tokens, timestamps=[0, .2, .3, 1.2, 1.3, 1.6, 2.6])
        self.assertEqual(transcript(result)['boundaries'], [{'index': 13, 'seconds': 1.2}])
        result.timestamps = [i * .1 for i in range(len(tokens))]
        self.assertEqual(transcript(result)['boundaries'], [])

    def test_offline_start_fails_closed_for_missing_or_corrupt_models(self):
        with tempfile.TemporaryDirectory() as work:
            path = Path(work) / 'sense-voice-model.int8.onnx'
            path.write_bytes(b'damaged')
            self.assertFalse(matches(path, hashlib.sha256(b'good').hexdigest()))
            with self.assertRaises(SystemExit):
                prepare(path.parent, '1.2B', False)


if __name__ == '__main__':
    unittest.main()
