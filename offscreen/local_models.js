// The model files are data. The extension only executes its bundled JS and ORT.
export const MODELS = {
  'sense-ja': {
    name: 'SenseVoice · Nhật',
    archive: 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17',
    files: {
      'model.int8.onnx': 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51',
      'tokens.txt': 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc'
    }
  },
  'short-tiny': {
    name: 'Whisper Tiny nhanh',
    archive: 'sherpa-onnx-whisper-tiny',
    files: {
      'tiny-encoder.int8.onnx': 'd24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434',
      'tiny-decoder.int8.onnx': 'd2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925',
      'tiny-tokens.txt': 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126'
    }
  },
  'short-base': {
    name: 'Whisper Base nhanh',
    archive: 'sherpa-onnx-whisper-base',
    files: {
      'base-encoder.int8.onnx': '0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11',
      'base-decoder.int8.onnx': '9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d',
      'base-tokens.txt': 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126'
    }
  },
};

const cacheName = 'zyno-short-whisper-v1';

function urlFor(id, name) {
  if (id === 'sense-ja') return 'https://models.invalid/sense-ja/2024-07-17/' + name; // Cache key only
  return 'https://huggingface.co/csukuangfj/' + MODELS[id].archive + '/resolve/main/' + name;
}

async function verify(id, name, bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
  if (hex !== MODELS[id].files[name]) throw new Error('Sai phiên bản hoặc tệp bị hỏng: ' + name);
}

export async function modelFile(id, name) {
  const url = urlFor(id, name);
  const cache = await globalThis.caches?.open(cacheName).catch(() => null);
  const hit = await cache?.match(url);
  if (!hit && id === 'sense-ja') throw new Error('Hãy nhập gói SenseVoice trong cài đặt phụ đề.');
  const response = hit || await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const bytes = await response.arrayBuffer();
  try {
    await verify(id, name, bytes);
  } catch (error) {
    if (hit) await cache.delete(url);
    throw error;
  }
  if (!hit && cache) await cache.put(url, new Response(bytes)).catch(() => {});
  return bytes;
}

// Validate the complete selection before changing any existing cache entries.
export async function importModel(id, files) {
  const selected = Object.keys(MODELS[id].files).map(name => {
    const file = Array.from(files).find(f => f.name === name);
    if (!file) throw new Error('Thiếu tệp ' + name);
    if (file.size > 250000000) throw new Error('Tệp quá lớn: ' + name);
    return file;
  });
  for (const file of selected) await verify(id, file.name, await file.arrayBuffer());
  const cache = await caches.open(cacheName);
  for (const file of selected) await cache.put(urlFor(id, file.name), new Response(file));
}

export async function installed(id) {
  const cache = await caches.open(cacheName);
  const keys = new Set((await cache.keys()).map(req => req.url));
  return Object.keys(MODELS[id].files).every(name => keys.has(urlFor(id, name)));
}

export async function removeModel(id) {
  const cache = await caches.open(cacheName);
  for (const name of Object.keys(MODELS[id].files)) await cache.delete(urlFor(id, name));
}
