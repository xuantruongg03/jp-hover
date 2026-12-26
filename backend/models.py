"""Pinned data only. Never download during inference."""
import hashlib
import shutil
import tempfile
import urllib.request
from pathlib import Path

ROOT = 'https://github.com/baijunjie/realtime-translator/releases/download/models-v1/'
FILTER = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/'
MODELS = {
    'sense-voice-model.int8.onnx': 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51',
    'sense-voice-tokens.txt': 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc',
    'gtcrn_simple.onnx': 'e77603ac0c23dac3227dd2d7135b3a585cbee2679048aecfa886657d3ae1b534',
}
WEIGHTS = {
    '418M': ('13a94e354a9140764eb81102d77d3ec6952d796e6f113c651eeb3c3443da0386',
             '007654bcabb6cea6fd3bde34ce933137b431330b3755781145d7b6906270b45a'),
    '1.2B': ('26a5de58617bcbafc5c4cacf3d0d21022fd073b96ed33d2c12d5540487f70e56',
             '4a2ab043533fbc790b3f5f6605a4135fdddda9139debb074c023b4148e78f219'),
}


def matches(path, digest):
    if not path.is_file():
        return False
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest() == digest


def prepare(directory: Path, size: str, install: bool):
    directory.mkdir(parents=True, exist_ok=True)
    prefix = 'm2m100_' + size + '-'
    files = {**MODELS,
             prefix + 'encoder_model_quantized.onnx': WEIGHTS[size][0],
             prefix + 'decoder_model_merged_quantized.onnx': WEIGHTS[size][1],
             prefix + 'tokenizer.json': '03d9e111731c2d71f39a2c2a88499743e4c251385d07f0384b4349a23ba54363'}
    for name, digest in files.items():
        path = directory / name
        if matches(path, digest):
            continue
        if not install:
            raise SystemExit(f'Thiếu hoặc sai phiên bản {name}. Chạy lại với --install.')
        url = (FILTER if name == 'gtcrn_simple.onnx' else ROOT) + name
        print('Đang tải', name, flush=True)
        with tempfile.TemporaryDirectory(dir=directory) as work:
            partial = Path(work) / name
            with urllib.request.urlopen(url, timeout=90) as response, partial.open('wb') as out:
                shutil.copyfileobj(response, out, 1024 * 1024)
            if not matches(partial, digest):
                raise SystemExit(f'Sai SHA-256 của {name}. Không cài đặt.')
            partial.replace(path)
