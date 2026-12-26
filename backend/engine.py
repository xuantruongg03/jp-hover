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


# A short reply can mix up calendar days and clock hours, especially
# with music over a number. Do not infer the number from the transcript.
CLOCK = re.compile(r'((?:午前|午後|朝|夕方|夜)[はがの]?)([〇零一二三四五六七八九十百0-9休]{1,3})(日|時|じ)')


def clock_parts(text):
    return CLOCK.search(re.sub(r'[\s、。]', '', text))


def verified_clock(first, slower, faster):
    # Require independent decodes at both rates to agree on the entire
    # utterance. Do not replace ordinary dates, durations, names or polarity.
    def plain(value):
        return re.sub(r'[\s、。]', '', value)
    base = clock_parts(first)
    corrected = clock_parts(slower)
    if not (base and corrected and plain(slower) == plain(faster)):
        return False
    if corrected[3] not in ('時', 'じ') or '休' in corrected[2]:
        return False
    def context(t):
        return CLOCK.sub(r'\1#', plain(t), count=1)
    return context(first) == context(slower) and plain(first) != plain(slower)


def transcript(result, rate=1.0):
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
            point = {'index': len(text[:offset].encode('utf-16-le')) // 2, 'seconds': round(time * rate, 3)}
            before = text[:offset].rstrip()
            pause = out['offsets'] and point['seconds'] - out['offsets'][-1]['seconds'] >= 0.54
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
        self.tagger_lock = Lock()
        self.tagger = sherpa.AudioTagging(sherpa.AudioTaggingConfig(
            model=sherpa.AudioTaggingModelConfig(ced=str(directory / 'ced-model.int8.onnx'), num_threads=1),
            labels=str(directory / 'ced-class_labels_indices.csv'), top_k=20))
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

    def music(self, pcm):
        # AudioSet class 137 = Music. Very short clips and silence can produce
        # false positives. Each request is independent, including after a seek.
        if len(pcm) < 14400 or np.mean(pcm * pcm) < 1e-7:
            return 0.0
        with self.tagger_lock:
            stream = self.tagger.create_stream()
            stream.accept_waveform(RATE, pcm[-32000:])
            events = self.tagger.compute(stream)
            return next((round(event.prob, 4) for event in events if event.index == 137), 0.0)

    def clean(self, pcm):
        # GTCRN drops incomplete FFT frames. Pad both sides and remove padding
        # so adjacent MSE packets keep their exact original sample positions.
        with self.filter_lock:
            filtered = self.denoiser.run(np.pad(pcm, (512, 512)), RATE)
            return np.asarray(filtered.samples, np.float32)[512:512 + len(pcm)]

    def _decode(self, pcm, speed=1.0):
        if speed != 1.0:
            pcm = np.interp(np.arange(0, len(pcm), speed), np.arange(len(pcm)), pcm).astype(np.float32)
        stream = self.recognizer.create_stream()
        stream.accept_waveform(RATE, pcm)
        self.recognizer.decode_stream(stream)
        return transcript(stream.result, speed)

    def transcribe(self, pcm):
        with self.speech_lock:
            first = self._decode(pcm)
            # Limit augmentation to short, suspect replies. The player
            # and the original media clock always run at their own speed.
            part = clock_parts(first['text'])
            if len(pcm) <= 3 * RATE and part and (part[3] == '日' or '休' in part[2]):
                slower = self._decode(pcm, 0.96)
                faster = self._decode(pcm, 1.04)
                if verified_clock(first['text'], slower['text'], faster['text']):
                    slower['recoveredBy'] = 'SenseVoice · đối chiếu giờ'
                    return slower
            return first

    def translate(self, text):
        with self.translation_lock:
            value = self.translator.translate(text)
        return {'translatedText': value, 'provider': self.label, 'empty': not value}
