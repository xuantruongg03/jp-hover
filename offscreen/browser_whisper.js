/**
 * In-Browser Whisper STT Bridge (WebGPU + WASM fallback via bundled Transformers.js v4)
 * Runs entirely inside Chrome Offscreen Document without requiring any local backend server.
 */
import { pipeline } from './model_runtime.js';

const SUPPORTED_MODELS = new Set([
  'onnx-community/whisper-tiny',
  'onnx-community/whisper-base'
]);

const DEFAULT_BROWSER_MODEL = 'onnx-community/whisper-tiny';

let activeState = {
  pipe: null,
  modelId: '',
  device: ''
};
let loadPromise = null;
let loadKey = '';

function normalizeModelId(modelId) {
  const clean = String(modelId || '').trim();
  return SUPPORTED_MODELS.has(clean) ? clean : DEFAULT_BROWSER_MODEL;
}

function normalizeDevicePreference(pref) {
  if (pref === 'webgpu' || pref === 'wasm') return pref;
  return 'auto';
}

async function detectWebGpuSupport() {
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu || typeof navigator.gpu.requestAdapter !== 'function') {
      return false;
    }
    const adapter = await navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch (_) {
    return false;
  }
}

function getDtypeForDevice(device) {
  if (device === 'webgpu') {
    return {
      encoder_model: 'fp32',
      decoder_model_merged: 'q4'
    };
  }
  return 'q8';
}

function normalizeLanguage(language) {
  const lang = String(language || '').trim().toLowerCase();
  if (lang === 'ja' || lang === 'japanese') return 'japanese';
  if (lang === 'vi' || lang === 'vietnamese') return 'vietnamese';
  return '';
}

function buildProgressReporter(onProgress, modelId, device) {
  // The two ONNX files can start at different times. Reserve half the bar
  // for each so progress doesn't jump backwards when the second one starts.
  const parts = new Map();
  let reported = 0;
  return ({ status, file = '', loaded, total, progress }) => {
    if (!onProgress || !file.endsWith('.onnx')) return;
    const percent = status === 'done' ? 100 : total > 0 ? loaded / total * 100 : progress;
    if (!Number.isFinite(percent)) return;
    parts.set(file, Math.min(100, percent));
    const overall = Math.floor([...parts.values()].reduce((sum, p) => sum + p, 0) / 2);
    if (overall < reported + 4 && overall !== 100) return;
    reported = overall;
    onProgress({ stage: 'downloading', modelId, device, file, progress: overall });
  };
}

async function createWhisperPipeline(modelId, device, onProgress) {
  const dtype = getDtypeForDevice(device);
  const progress_callback = buildProgressReporter(onProgress, modelId, device);

  if (onProgress) {
    try {
      onProgress({
        stage: 'loading',
        modelId,
        device,
        file: '',
        progress: 0
      });
    } catch (_) {}
  }

  const pipe = await pipeline('automatic-speech-recognition', modelId, {
    device,
    dtype,
    progress_callback
  });

  return pipe;
}

async function releaseActivePipe() {
  if (activeState.pipe && typeof activeState.pipe.dispose === 'function') {
    try {
      await activeState.pipe.dispose();
    } catch (_) {}
  }
  activeState = { pipe: null, modelId: '', device: '' };
}

async function dispose() {
  await releaseActivePipe();
  loadPromise = null;
  loadKey = '';
}

async function ensureLoaded(options = {}) {
  const modelId = normalizeModelId(options.modelId);
  const devicePref = normalizeDevicePreference(options.devicePreference);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

  if (
    activeState.pipe &&
    activeState.modelId === modelId &&
    (devicePref === 'auto' || activeState.device === devicePref)
  ) {
    return {
      pipe: activeState.pipe,
      modelId: activeState.modelId,
      device: activeState.device
    };
  }

  const nextKey = `${modelId}|${devicePref}`;
  if (loadPromise && loadKey === nextKey) {
    return await loadPromise;
  }

  loadKey = nextKey;
  loadPromise = (async () => {
    await releaseActivePipe();

    let candidateDevices;
    if (devicePref === 'wasm') {
      candidateDevices = ['wasm'];
    } else if (devicePref === 'webgpu') {
      candidateDevices = ['webgpu'];
    } else {
      const hasGpu = await detectWebGpuSupport();
      candidateDevices = hasGpu ? ['webgpu', 'wasm'] : ['wasm'];
    }

    let lastError = null;
    for (const device of candidateDevices) {
      try {
        const pipe = await createWhisperPipeline(modelId, device, onProgress);
        activeState = { pipe, modelId, device };
        if (onProgress) {
          try {
            onProgress({
              stage: 'ready',
              modelId,
              device,
              file: '',
              progress: 100
            });
          } catch (_) {}
        }
        return { pipe, modelId, device };
      } catch (err) {
        lastError = err;
      }
    }

    const reason = lastError && lastError.message ? lastError.message : 'Không thể nạp Whisper vào trình duyệt.';
    throw new Error(`Không thể khởi tạo Whisper trong trình duyệt (${modelId}): ${reason}`);
  })();

  try {
    return await loadPromise;
  } finally {
    if (loadKey === nextKey) {
      loadPromise = null;
    }
  }
}

// A silent or noisy clip can drive greedy Whisper into the same phrase
// until it exhausts the budget. Stop the decoder itself, before tokenization
// into DOM words, translation, or history. Leave natural doublets intact.
function repeatingSuffix(ids) {
  const end = ids.length;
  for (let width = 1; width <= 20; width++) {
    const copies = width === 1 ? 7 : width === 2 ? 5 : 4;
    const start = end - width * copies;
    if (start < 0) break;
    let i = end - 1;
    while (i >= start + width && ids[i] === ids[i - width]) i--;
    if (i < start + width) return true;
  }
  return false;
}

async function transcribe(audioFloat32, options = {}) {
  if (!(audioFloat32 instanceof Float32Array) || audioFloat32.length === 0) {
    return { text: '', language: '', device: activeState.device || '' };
  }

  const modelId = normalizeModelId(options.modelId);
  const devicePref = normalizeDevicePreference(options.devicePreference);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  let language = normalizeLanguage(options.language);

  const loaded = await ensureLoaded({ modelId, devicePreference: devicePref, onProgress });
  const callOptions = {
    task: 'transcribe',
    max_new_tokens: Math.min(96, Math.ceil(audioFloat32.length / 16000 * 12) + 10),
    return_timestamps: false
  };
  if (language) {
    callOptions.language = language;
  } else {
    // Transformers.js 4.3 defaults to English without a language. Use the
    // first decoder step to select ja or vi, reusing the same encoder pass.
    const cfg = loaded.pipe.model.generation_config;
    const ja = cfg.lang_to_id['<|ja|>'];
    const vi = cfg.lang_to_id['<|vi|>'];
    callOptions.decoder_input_ids = [cfg.decoder_start_token_id];
    callOptions.logits_processor = [(ids, logits) => {
      const step = ids[0].length;
      if (step > 3) return logits;
      const scores = logits.data;
      if (step === 1) language = scores[vi] > scores[ja] ? 'vi' : 'ja';
      const token = step === 1 ? (language === 'vi' ? vi : ja)
        : step === 2 ? cfg.task_to_id.transcribe : cfg.no_timestamps_token_id;
      scores.fill(-Infinity);
      scores[token] = 0;
      return logits;
    }];
  }

  let looped = false;
  callOptions.logits_processor ??= [];
  callOptions.logits_processor.push((ids, logits) => {
    if (repeatingSuffix(ids[0])) {
      looped = true;
      const eos = loaded.pipe.model.generation_config.eos_token_id;
      logits.data.fill(-Infinity);
      logits.data[Array.isArray(eos) ? eos[0] : eos ?? 50257] = 0;
    }
    return logits;
  });

  const runWithPipe = async (pipe) => {
    looped = false;
    const out = await pipe(audioFloat32, callOptions);
    if (looped) return '';
    const text = out && typeof out.text === 'string' ? out.text.trim() : '';
    return text;
  };

  try {
    const text = await runWithPipe(loaded.pipe);
    return {
      text, looped,
      language: options.language || language,
      device: loaded.device,
      modelId: loaded.modelId
    };
  } catch (err) {
    // If WebGPU execution fails on an unsupported GPU shader at runtime, fall back to WASM once
    if (loaded.device === 'webgpu' && devicePref === 'auto') {
      const fallback = await ensureLoaded({ modelId, devicePreference: 'wasm', onProgress });
      const text = await runWithPipe(fallback.pipe);
      return {
        text, looped,
        language: options.language || language,
        device: fallback.device,
        modelId: fallback.modelId
      };
    }
    throw err;
  }
}

function getStatus() {
  return {
    loaded: Boolean(activeState.pipe),
    modelId: activeState.modelId,
    device: activeState.device
  };
}

const bridge = {
  DEFAULT_BROWSER_MODEL,
  ensureLoaded,
  transcribe,
  dispose,
  getStatus
};

globalThis.ZynoBrowserWhisper = bridge;
export default bridge;
