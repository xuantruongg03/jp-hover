import { TextStreamer } from './vendor/transformers.web.min.js';
import { pipeline } from './model_runtime.js';

// A single quantized model handles both directions, even in auto mode.
// BrowserCaption sends one line at a time so the tokenizer can switch languages.
let translator;
const parts = new Map();
let reported = -5;
function reportProgress({ file, status, loaded, total, progress }) {
  if (!file?.endsWith('.onnx')) return;
  const pct = status === 'done' ? 100 : total > 0 ? 100 * loaded / total : progress;
  if (!Number.isFinite(pct)) return;
  parts.set(file, Math.min(100, pct));
  const overall = Math.floor([...parts.values()].reduce((sum, p) => sum + p, 0) / 2);
  if (overall < reported + 2) return;
  reported = overall;
  self.postMessage({ status: overall === 100 ? 'Đang khởi tạo bộ dịch…' : 'Đang nạp gói dịch · ' + overall + '%' });
}

self.onmessage = async ({ data: { direction, text, stream, prime } }) => {
  try {
    translator ??= await pipeline('translation', 'Xenova/m2m100_418M', {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: reportProgress
    });
    if (!text) {
      // Only prime a cached model on YouTube standby. Initialize the encoder
      // and cached decoder before speech arrives, without reading page text.
      if (prime) {
        const [src_lang, tgt_lang] = direction === 'vi-ja' ? ['vi', 'ja'] : ['ja', 'vi'];
        await translator('。', { src_lang, tgt_lang, num_beams: 1, max_new_tokens: 3 });
      }
      return self.postMessage({ ready: true });
    }
    const [src_lang, tgt_lang] = direction.split('-');
    // Stream only to the live overlay. The history, cache and timed
    // captions receive only the complete output of the same inference.
    let partial = '', lastSent = -Infinity;
    const options = { src_lang, tgt_lang, num_beams: 1, max_new_tokens: 96 };
    if (stream) options.streamer = new TextStreamer(translator.tokenizer, {
      skip_prompt: true,
      callback_function(chunk) {
        partial += chunk;
        const now = performance.now();
        if (partial.trim() && now - lastSent >= 120) {
          lastSent = now;
          self.postMessage({ partial: partial.trim() });
        }
      }
    });
    const [out] = await translator(text, options);
    // A short fragment can produce EOS immediately. Keep the model alive.
    const translatedText = out?.translation_text?.trim() || '';
    self.postMessage({ translatedText, provider: translatedText ? 'M2M100' : '', empty: !translatedText });
  } catch (error) {
    if (translator) self.postMessage({ lineError: error.message || String(error) });
    else self.postMessage({ error: error.message || String(error) });
  }
};
