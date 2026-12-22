import './audio_utils.js';
import { installed } from './local_models.js';
import { loadSenseVoice } from './sense_voice.js';
import whisper from './browser_whisper.js';
import { loadShortWhisper } from './short_whisper.js';

let cpuTranscribe;
let options;
let lastStatus = '';
function onProgress({ stage, device, progress, file }) {
  const engine = device === 'webgpu' ? 'WebGPU' : 'CPU';
  const status = stage === 'ready' ? 'Whisper ' + (options?.modelId?.endsWith('base') ? 'Base' : 'Tiny') + ' · ' + engine
    : stage === 'downloading' && file.endsWith('.onnx') && progress > 0 && progress < 100
      ? 'Đang tải Whisper · ' + progress + '%'
      : 'Đang nạp Whisper · ' + engine;
  if (status !== lastStatus) {
    lastStatus = status;
    self.postMessage({ status });
  }
}

// Recover a Japanese utterance from the original PCM once, using a
// different decoder only if the user has already installed it locally.
let recovery;
async function recoverLoop(result, pcm, language) {
  if (!result.looped && !self.ZynoAudioUtils.isCaptionLoop(result.text)) return result;
  const failed = { text: '', looped: true, language: language || result.language };
  if (options.sense || !['ja', 'japanese'].includes(failed.language)) return failed;
  try {
    if (!recovery && !await installed('sense-ja')) return failed;
    recovery ??= await loadSenseVoice(() => {});
    const recovered = await recovery(pcm);
    if (self.ZynoAudioUtils.isLikelyWhisperHallucination(recovered.text)) return failed;
    return { ...recovered, recoveredBy: 'SenseVoice' };
  } catch (_) {
    // A missing/corrupt optional pack must not invalidate the primary model.
    return failed;
  }
}

// The capture queue sends one request at a time. Keep the session warm.
self.onmessage = async ({ data }) => {
  try {
    if (data.init) {
      options = { ...data.init, onProgress };
      if (options.sense) {
        cpuTranscribe = await loadSenseVoice(status => self.postMessage({ status }));
      } else if (options.short) {
        cpuTranscribe = await loadShortWhisper(options.modelId, status => self.postMessage({ status }));
      } else {
        await whisper.ensureLoaded(options);
      }
      self.postMessage({ ready: true });
    } else {
      const result = cpuTranscribe ? await cpuTranscribe(data.pcm, data.language)
        : await whisper.transcribe(data.pcm, { ...options, language: data.language });
      self.postMessage({ result: await recoverLoop(result, data.pcm, data.language) });
    }
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
