import whisper from './browser_whisper.js';

let options;
let lastStatus = '';
function onProgress({ stage, device, progress, file }) {
  const engine = device === 'webgpu' ? 'WebGPU' : 'CPU';
  const status = stage === 'ready' ? 'Whisper · ' + engine
    : stage === 'downloading' && file.endsWith('.onnx') && progress > 0 && progress < 100
      ? 'Đang tải Whisper · ' + progress + '%'
      : 'Đang nạp Whisper · ' + engine;
  if (status !== lastStatus) {
    lastStatus = status;
    self.postMessage({ status });
  }
}

// The capture queue sends one request at a time. Keep the session warm.
self.onmessage = async ({ data }) => {
  try {
    if (data.init) {
      options = { ...data.init, onProgress };
      await whisper.ensureLoaded(options);
      self.postMessage({ ready: true });
    } else {
      const result = await whisper.transcribe(data.pcm, { ...options, language: data.language });
      self.postMessage({ result });
    }
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
