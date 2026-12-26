"""Mix a reproducible original instrumental bed into speech. Uses FFmpeg for I/O."""
import argparse
import subprocess
import numpy as np

RATE = 16000


def backing(length):
    rng = np.random.default_rng(72)
    sound = np.zeros(length)
    # Synthesized chords, plucked notes and percussion. No sampled recordings.
    chords = [(45, 52, 59, 60), (41, 48, 57, 64), (48, 55, 62, 64), (43, 50, 59, 65)]
    beat = round(RATE * 0.56)
    for i, start in enumerate(range(0, length, beat // 2)):
        part = sound[start:start + beat * 3]
        t = np.arange(len(part)) / RATE
        chord = chords[i // 8 % len(chords)]
        pitch = 440 * 2 ** ((chord[i % 4] + 12 - 69) / 12)
        env = np.exp(-4*t) * (1-np.exp(-90*t))
        part += env * sum(np.sin(2*np.pi*t*pitch*k) / k for k in range(1, 6))
        if i % 4 == 0:
            part += .7 * np.exp(-1.8*t) * sum(
                np.sin(2*np.pi*t*440*2 ** ((note-69)/12)) for note in chord)
            part += 1.5 * np.sin(2*np.pi*(53*t-2*np.exp(-34*t))) * np.exp(-12*t)
        part += rng.standard_normal(len(t)) * (.5 if i % 4 == 2 else .14) * np.exp(-22*t)
    return sound


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('speech')
    parser.add_argument('output')
    parser.add_argument('--snr', type=float, default=3)
    args = parser.parse_args()
    voice = np.frombuffer(subprocess.check_output([
        'ffmpeg', '-loglevel', 'error', '-i', args.speech, '-ar', str(RATE), '-ac', '1',
        '-f', 'f32le', '-']), dtype='<f4')
    music = backing(len(voice))
    mixed = voice + music * (voice.std() / music.std()) * 10 ** (-args.snr / 20)
    mixed /= max(1., np.max(np.abs(mixed)) / .98)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'f32le', '-ar', str(RATE),
                    '-ac', '1', '-i', '-', '-c:a', 'libopus', '-cluster_time_limit', '4000',
                    '-n', args.output], input=mixed.astype('<f4').tobytes(), check=True)


if __name__ == '__main__':
    main()
