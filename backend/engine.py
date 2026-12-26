"""Native CPU models. Each request has its own utterance and decoder state."""
import re
from threading import Lock

import numpy as np
import sherpa_onnx as sherpa

from translate import Translator

RATE = 16000


# Even when punctuation is lost, a long CTC gap after a complete
# greeting or polite sentence can mark the next speaker.
END_TURN = re.compile(r'(?:こんにちは|こんばんは|おはようございます|ありがとうございます|失礼します|です|ます|ました|でした)(?:ね|よ|か)?[、,]?$')
NEW_TURN = re.compile(r'こんにちは|こんばんは|おはようございます|いらっしゃいませ')


def transcript(result):
    # The recognizer sometimes inserts spaces between Japanese subwords.
    # Normalize before computing JS offsets and before sending text to MT.
    text = re.sub(r'(?<=[ぁ-ヿ一-龯])\s+(?=[ぁ-ヿ一-龯])', '', result.text.strip())
    out = {'text': text, 'language': 'ja', 'boundaries': [], 'offsets': []}
    # Only use offsets for tokens that still line up with the normalized text.
    # CTC timestamps are relative to the audio supplied by the browser.
    offset = 0
    for token, time in zip(result.tokens, result.timestamps):
        piece = token.replace('▁', '').strip()
        if not piece:
            continue
        while offset < len(text) and text[offset].isspace():
            offset += 1
        if not text.startswith(piece, offset):
            break
        if re.search(r'[ぁ-ヿ一-龯A-Za-z0-9]', piece):
            point = {'index': len(text[:offset].encode('utf-16-le')) // 2, 'seconds': round(time, 3)}
            before = text[:offset].rstrip()
            pause = out['offsets'] and time - out['offsets'][-1]['seconds'] >= 0.54
            if before.endswith(('。', '！', '？', '!', '?')) or (
                pause and (NEW_TURN.match(text, offset) or (
                    END_TURN.search(before) and not text.startswith(('か', 'ね', 'よ', 'が', 'けど', 'ので'), offset)
                ))
            ):
                out['boundaries'].append(point)
            out['offsets'].append(point)
        offset += len(piece)
    return out


class Engine:
    def __init__(self, directory, size, threads):
        self.speech_lock = Lock()
        self.filter_lock = Lock()
        self.translation_lock = Lock()
        self.recognizer = sherpa.OfflineRecognizer.from_sense_voice(
            model=str(directory / 'sense-voice-model.int8.onnx'),
            tokens=str(directory / 'sense-voice-tokens.txt'), language='ja',
            use_itn=True, num_threads=threads)
        config = sherpa.OfflineSpeechDenoiserModelConfig(
            gtcrn=sherpa.OfflineSpeechDenoiserGtcrnModelConfig(str(directory / 'gtcrn_simple.onnx')),
            num_threads=1)
        if not config.validate():
            raise ValueError('GTCRN configuration')
        self.denoiser = sherpa.OfflineSpeechDenoiser(sherpa.OfflineSpeechDenoiserConfig(model=config))
        self.translator = Translator(directory, size, threads)
        self.label = self.translator.label
        # Prime the kernels using only generated silence and a short test phrase.
        self.transcribe(self.clean(np.zeros(4000, dtype=np.float32)))
        self.translate('こんにちは。')

    def clean(self, pcm):
        # GTCRN drops incomplete FFT frames. Pad both sides and remove padding
        # so adjacent MSE packets keep their exact original sample positions.
        with self.filter_lock:
            filtered = self.denoiser.run(np.pad(pcm, (512, 512)), RATE)
            return np.asarray(filtered.samples, np.float32)[512:512 + len(pcm)]

    def transcribe(self, pcm):
        with self.speech_lock:
            stream = self.recognizer.create_stream()
            stream.accept_waveform(RATE, pcm)
            self.recognizer.decode_stream(stream)
            return transcript(stream.result)

    def translate(self, text):
        with self.translation_lock:
            value = self.translator.translate(text)
        return {'translatedText': value, 'provider': self.label, 'empty': not value}
