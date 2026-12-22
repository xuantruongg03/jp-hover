// SenseVoiceSmall, sherpa-onnx 2024-07-17 int8 export v2, Japanese CTC.
import './model_runtime.js';
import { SeamlessM4TFeatureExtractor } from './vendor/transformers.web.min.js';
import { InferenceSession, Tensor } from './vendor/ort.webgpu.min.mjs';
import { modelFile } from './local_models.js';

const scalar = n => new Tensor('int32', Int32Array.of(n), [1]);

// The two normalization vectors are stored as decimal strings in the
// metadata of this exact, SHA-256 checked ONNX file.
function vector(footer, key) {
  const values = footer.split(key)[1]?.match(/-?\d+\.\d+(?:,-?\d+\.\d+){559}/)?.[0];
  if (!values) throw new Error('Thiếu dữ liệu SenseVoice ' + key);
  return Float32Array.from(values.split(','), Number);
}

export async function loadSenseVoice(report) {
  report('Đang nạp SenseVoice · CPU');
  const bytes = await modelFile('sense-ja', 'model.int8.onnx');
  const utf8 = new TextDecoder();
  const footer = utf8.decode(bytes.slice(-15000));
  const means = vector(footer, 'neg_mean');
  const scales = vector(footer, 'inv_stddev');
  const tokens = utf8.decode(await modelFile('sense-ja', 'tokens.txt')).trimEnd()
    .split('\n').map(line => line.slice(0, line.lastIndexOf(' ')));
  const net = await InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  // Reuse the bundled Kaldi log-mel frontend (25 ms frames, 10 ms hop).
  const extract = new SeamlessM4TFeatureExtractor({ sampling_rate: 16000, num_mel_bins: 80, stride: 1 });
  extract.window = Float32Array.from({ length: 400 }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / 399));
  report('SenseVoice · Nhật · CPU');

  return async function transcribe(pcm) {
    if (pcm.length < 400) return { text: '', language: 'ja' };
    const { input_features: mel } = await extract(pcm, {
      padding: false, do_normalize_per_mel_bins: false, return_attention_mask: false
    });
    const frames = mel.dims[1];
    const steps = Math.ceil(frames / 6);
    const features = new Float32Array(steps * 560);
    // Stack seven adjacent 80-bin frames every 60 ms, replicating edge frames.
    for (let i = 0; i < steps; i++) {
      for (let k = 0; k < 7; k++) {
        const start = Math.max(0, Math.min(frames - 1, i * 6 + k - 3)) * 80;
        for (let b = 0; b < 80; b++) {
          const j = k * 80 + b;
          features[i * 560 + j] = (mel.data[start + b] + means[j]) * scales[j];
        }
      }
    }
    const { logits } = await net.run({
      x: new Tensor('float32', features, [1, steps, 560]),
      x_length: scalar(steps), language: scalar(11), text_norm: scalar(14)
    });
    // Skip the language, emotion, event and normalization predictions.
    const [, count, size] = logits.dims;
    let prev = -1, text = '';
    const boundaries = [], offsets = [];
    const normalize = value => value.replace(/▁/gu, ' ').replace(/(?<=[ぁ-ヿ一-龯]) +(?=[ぁ-ヿ一-龯])/gu, '').trim();
    const data = logits.data;
    for (let i = 4; i < count; i++) {
      const start = i * size;
      let best = 0;
      for (let j = 1; j < size; j++) if (data[start + j] > data[start + best]) best = j;
      if (best && best !== prev) {
        // One CTC step spans six 10 ms frames. Keep the first token time
        // after a full stop, even when speakers leave no acoustic pause.
        if (/[ぁ-ヿ一-龯A-Za-z0-9]/u.test(tokens[best])) {
          const offset = { index: normalize(text).length, seconds: (i - 4) * 0.06 };
          offsets.push(offset);
          if (/[。！？!?]$/u.test(text)) boundaries.push(offset);
        }
        text += tokens[best];
      }
      prev = best;
    }
    return { text: normalize(text), boundaries, offsets, language: 'ja', device: 'wasm' };
  };
}
