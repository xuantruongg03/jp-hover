"""Optional fixed Japanese TTS corpus for live_pcm_probe.cjs, outside the extension."""

import json
import sys
from pathlib import Path

import numpy as np
import pyopenjtalk

PHRASES = (
    "こんにちは", "ありがとうございます", "おはようございます", "すみません",
    "そうですね", "今日は何を食べますか", "毎朝、駅まで歩いて行きます",
    "明日は学校に行きます", "日本語を勉強しています", "もう一度お願いします",
    "お疲れ様です", "大丈夫ですか", "おいしいです", "日本に行きたいです",
    "今日はいい天気ですね",
)


def main(directory):
    directory.mkdir(parents=True, exist_ok=True)
    extra = json.loads(Path(__file__).with_name("learning_lines.json").read_text(encoding="utf8"))
    for index, phrase in enumerate(PHRASES + tuple(line[0] for line in extra)):
        samples, rate = pyopenjtalk.tts(phrase)
        if rate != 48000:
            raise ValueError(f"Expected 48 kHz speech, got {rate} Hz")
        mono = samples[:len(samples) // 3 * 3].reshape(-1, 3).mean(axis=1)
        pcm = (mono / 32768).astype("<f4")
        voiced = np.flatnonzero(np.abs(pcm) > 0.007)
        clip = pcm[max(0, voiced[0] - 1600):voiced[-1] + 3200]
        clip.tofile(directory / f"{index}.pcm")
        print(index, phrase, len(clip) / 16000)

    # Repeat the short-response set with 400 ms gaps and no waits for inference.
    clips = [(directory / f"{i}.pcm").read_bytes() for i in (0, 1, 3, 4, 9, 10, 11, 12)]
    silence = bytes(4 * 6400)
    (directory / "dialogue.pcm").write_bytes(b"".join(clip + silence for clip in clips) * 4)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
