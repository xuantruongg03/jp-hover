// Multilingual Tiny/Base with dynamic audio length. The tensor names, dimensions
// and token IDs below belong to the pinned sherpa-onnx exports.
import './model_runtime.js';
import { WhisperFeatureExtractor } from './vendor/transformers.web.min.js';
import { InferenceSession, Tensor } from './vendor/ort.webgpu.min.mjs';

import { modelFile } from './local_models.js';

const SOT = 50258, EOT = 50257, JA = 50266, VI = 50278, TRANSCRIBE = 50359, NO_TIMESTAMPS = 50363;
const int64 = values => new Tensor('int64', BigInt64Array.from(values, BigInt), [1, values.length]);

export async function loadShortWhisper(modelId, report) {
  const base = modelId === 'onnx-community/whisper-base';
  const [model, label, layers, width] = base ? ['base', 'Base', 6, 512] : ['tiny', 'Tiny', 4, 384];
  const asset = name => modelFile('short-' + model, model + '-' + name);
  const create = async name => InferenceSession.create(await asset(name), { executionProviders: ['wasm'] });
  report('Đang nạp ' + label + ' nhanh · 1/3');
  const encoder = await create('encoder.int8.onnx');
  report('Đang nạp ' + label + ' nhanh · 2/3');
  const decoder = await create('decoder.int8.onnx');
  report('Đang nạp ' + label + ' nhanh · 3/3');
  const utf8 = new TextDecoder();
  const tokens = utf8.decode(await asset('tokens.txt')).trim().split('\n').map(line => {
    const b64 = line.split(' ')[0];
    return b64 === '=' ? '' : atob(b64);
  });
  const extract = new WhisperFeatureExtractor({
    feature_size: 80, n_fft: 400, sampling_rate: 16000, hop_length: 160,
    n_samples: 480000, nb_max_frames: 3000
  });
  const empty = new Tensor('float32', new Float32Array(layers * 448 * width), [layers, 1, 448, width]);
  report('Whisper ' + label + ' nhanh · CPU');

  return async function transcribe(pcm, language) {
    // Align the first audible sample in short clips. Varying pre-roll
    // otherwise shifts all of the 10 ms analysis windows between replays.
    const onset = pcm.findIndex(sample => Math.abs(sample) >= 0.01);
    const lead = onset < 0 ? 0 : Math.max(0, 6400 - onset);
    const aligned = new Float32Array(Math.ceil((pcm.length + lead) / 320) * 320);
    aligned.set(pcm, lead);
    const { input_features } = await extract(aligned, { max_length: aligned.length });
    const frames = input_features.dims[2];
    // Four seconds of zero feature padding for end-of-transcript prediction.
    const padded = Math.min(3000, frames + 400);
    const data = new Float32Array(80 * padded);
    for (let band = 0; band < 80; band++) {
      data.set(input_features.data.subarray(band * frames, (band + 1) * frames), band * padded);
    }
    const mel = new Tensor('float32', data, [1, 80, padded]);
    const cross = await encoder.run({ mel });
    let offset = 0, k = empty, v = empty;
    async function step(ids) {
      const out = await decoder.run({
        ...cross, tokens: int64(ids), in_n_layer_self_k_cache: k, in_n_layer_self_v_cache: v,
        offset: new Tensor('int64', BigInt64Array.of(BigInt(offset)), [1])
      });
      offset += ids.length;
      k = out.out_n_layer_self_k_cache;
      v = out.out_n_layer_self_v_cache;
      return out.logits.data.subarray((ids.length - 1) * 51865);
    }
    let ids = [SOT];
    if (!language) {
      const languages = await step(ids);
      language = languages[VI] > languages[JA] ? 'vi' : 'ja';
      // This decoder accepts a full prefix only at offset zero. Reuse
      // the encoder outputs but reset self-attention after language ID.
      offset = 0;
      k = v = empty;
    }
    ids.push(language === 'vi' ? VI : JA, TRANSCRIBE, NO_TIMESTAMPS);
    let bytes = '';
    const limit = Math.min(96, Math.ceil(pcm.length / 16000 * 12) + 8);
    for (let i = 0; i < limit; i++) {
      const scores = await step(ids);
      if (!i) scores[220] = -Infinity; // Initial blank
      let best = EOT;
      for (let t = 0; t < EOT; t++) if (scores[t] > scores[best]) best = t;
      if (best === EOT) break;
      bytes += tokens[best];
      // Short contexts sometimes cause a decoder loop. Stop on three
      // identical suffixes, on byte boundaries (tokens can split UTF-8).
      const repeat = /(.{3,128}?)\1\1$/s.exec(bytes);
      if (repeat) {
        bytes = bytes.slice(0, -2 * repeat[1].length);
        break;
      }
      ids = [best];
    }
    // The token budget can end just before the last punctuation mark
    // or in the middle of a multi-byte character.
    const decoded = utf8.decode(Uint8Array.from(bytes, ch => ch.charCodeAt(0))).replace(/�+$/u, '').trim();
    const repeated = /^(.{4,80}?)([。！？.!?])\1\2\1$/u.exec(decoded);
    const text = repeated ? repeated[1] + repeated[2] : decoded;
    return { text, language, device: 'wasm' };
  };
}
