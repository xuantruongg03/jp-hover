/**
 * Pure audio resampling, WAV encoding, and Whisper response/hallucination utilities
 * Shared by offscreen.js (browser) and Node unit tests.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ZynoAudioUtils = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const TARGET_SAMPLE_RATE = 16000;

  const HALLUCINATION_PATTERNS = [
    /^ご視聴ありがとうございました[。!！]*$/i,
    /^ご視聴ありがとうございます[。!！]*$/i,
    /^チャンネル登録(よろしく)?お願いします[。!！]*$/i,
    /^高評価(とチャンネル登録)?お願いします[。!！]*$/i,
    /^最後までご視聴(いただき)?ありがとうございました[。!！]*$/i,
    /^おやすみなさい[。!！]*$/,
    /^字幕作成.*$/,
    /^MBC\s*뉴스.*$/i,
    /^Thank you( very much)? for watching[.!]*$/i,
    /^Thanks for watching[.!]*$/i,
    /^Please subscribe[.!]*$/i,
    /^Subtitles by.*$/i,
    /^Amara\.org.*$/i,
    /^\s*[\[(（【].*(音楽|拍手|笑|効果音|無音|music|applause|laughter|silence).*[\])）】]\s*$/i,
    /^[\s.。,、・…!?！？ー\-~♪♫]+$/
  ];

  /**
   * Compute root-mean-square energy of a Float32 PCM buffer.
   */
  function computeRms(samples) {
    if (!samples || samples.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      sum += s * s;
    }
    return Math.sqrt(sum / samples.length);
  }

  /**
   * Downsample Float32 PCM samples from sourceRate to targetRate using linear interpolation.
   */
  function downsampleFloat32(samples, sourceRate, targetRate = TARGET_SAMPLE_RATE) {
    if (!samples || samples.length === 0) return new Float32Array(0);
    if (!sourceRate || sourceRate === targetRate) {
      return samples instanceof Float32Array ? samples : new Float32Array(samples);
    }

    const ratio = sourceRate / targetRate;
    const newLength = Math.max(1, Math.floor(samples.length / ratio));
    const result = new Float32Array(newLength);

    for (let i = 0; i < newLength; i++) {
      const srcIndex = i * ratio;
      const idx0 = Math.floor(srcIndex);
      const idx1 = Math.min(idx0 + 1, samples.length - 1);
      const frac = srcIndex - idx0;
      result[i] = samples[idx0] * (1 - frac) + samples[idx1] * frac;
    }
    return result;
  }

  /**
   * Concatenate an array of Float32Array chunks into one Float32Array.
   */
  function concatFloat32Arrays(chunks) {
    if (!chunks || chunks.length === 0) return new Float32Array(0);
    let total = 0;
    for (let i = 0; i < chunks.length; i++) {
      total += chunks[i].length;
    }
    const out = new Float32Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].length;
    }
    return out;
  }

  /**
   * Encode Float32 mono PCM samples (-1.0..1.0) into a 16-bit RIFF/WAVE Uint8Array.
   */
  function encodeWavPcm16(samples, sampleRate = TARGET_SAMPLE_RATE) {
    const numSamples = samples ? samples.length : 0;
    const dataByteLength = numSamples * 2;
    const buffer = new ArrayBuffer(44 + dataByteLength);
    const view = new DataView(buffer);

    function writeAscii(offset, str) {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    }

    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + dataByteLength, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true);           // Subchunk1Size (PCM)
    view.setUint16(20, 1, true);            // AudioFormat (1 = PCM)
    view.setUint16(22, 1, true);            // NumChannels (1 = Mono)
    view.setUint32(24, sampleRate, true);   // SampleRate
    view.setUint32(28, sampleRate * 2, true); // ByteRate
    view.setUint16(32, 2, true);            // BlockAlign
    view.setUint16(34, 16, true);           // BitsPerSample
    writeAscii(36, 'data');
    view.setUint32(40, dataByteLength, true);

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
      let s = samples[i];
      if (s > 1) s = 1;
      else if (s < -1) s = -1;
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }

    return new Uint8Array(buffer);
  }

  // Shared by audio, timed tracks and translation. Token IDs vary across
  // backends. Ignore punctuation, zero-width characters and width variants.
  function isCaptionLoop(value) {
    const clean = String(value || '').normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu, '');
    const compact = clean.replace(/[\s\p{P}]+/gu, '');
    if (/(\p{L}.{1,39}?)\1{3,}/u.test(compact)) return true;
    // A decoder may alternate endings or insert a filler every few copies.
    const parts = clean.split(/[、。！？!?…,，\n]+/u).map(t => t.replace(/\s+/gu, '')).filter(Boolean);
    if (parts.length < 5) return false;
    const counts = new Map();
    for (const part of parts) {
      if (part.length < 3 || !/\p{L}/u.test(part)) continue;
      const n = (counts.get(part) || 0) + 1;
      if (n >= 4 && n / parts.length >= 0.65) return true;
      counts.set(part, n);
    }
    return false;
  }

  /**
   * Check if Whisper output is empty, repetitive garbage, or a known silence hallucination.
   */
  function isLikelyWhisperHallucination(text, meta = {}) {
    const clean = String(text || '').trim();
    if (!clean || clean.length < 1) return true;

    if (typeof meta.avgNoSpeechProb === 'number' && meta.avgNoSpeechProb > 0.85) {
      return true;
    }

    for (let i = 0; i < HALLUCINATION_PATTERNS.length; i++) {
      if (HALLUCINATION_PATTERNS[i].test(clean)) return true;
    }

    if (isCaptionLoop(clean)) return true;

    // Detect degenerate single-character/syllable loops (e.g. "ああああああああ" or "wwwwwwww")
    if (/^(.)\1{7,}$/u.test(clean.replace(/\s+/g, ''))) {
      return true;
    }

    return false;
  }

  /**
   * Normalize responses from faster-whisper-server / Speaches / OpenAI / whisper.cpp / custom servers.
   */
  function parseWhisperResponse(payload) {
    if (payload == null) {
      return { text: '', language: '', avgNoSpeechProb: null };
    }

    if (typeof payload === 'string') {
      const trimmed = payload.trim();
      if (trimmed.startsWith('{')) {
        try {
          return parseWhisperResponse(JSON.parse(trimmed));
        } catch (_) {}
      }
      return { text: trimmed, language: '', avgNoSpeechProb: null };
    }

    const text = String(payload.text || payload.transcript || '').trim();
    const language = String(payload.language || '').trim().toLowerCase();

    let avgNoSpeechProb = null;
    if (Array.isArray(payload.segments) && payload.segments.length > 0) {
      const probs = payload.segments
        .map(seg => seg && typeof seg.no_speech_prob === 'number' ? seg.no_speech_prob : null)
        .filter(v => v !== null);
      if (probs.length > 0) {
        avgNoSpeechProb = probs.reduce((a, b) => a + b, 0) / probs.length;
      }
    }

    return { text, language, avgNoSpeechProb };
  }

  /**
   * Build the Whisper request endpoint & mode from preset + user endpoint string.
   */
  function resolveWhisperConfig(config = {}) {
    const preset = config.whisperPreset || 'openai';
    let endpoint = String(config.whisperEndpoint || '').trim();

    if (!endpoint) {
      endpoint = preset === 'whispercpp'
        ? 'http://127.0.0.1:8080/inference'
        : 'http://127.0.0.1:8000/v1/audio/transcriptions';
    }

    const isWhisperCpp = preset === 'whispercpp' || /\/inference\/?$/i.test(endpoint);
    return {
      preset,
      endpoint,
      isWhisperCpp,
      model: String(config.whisperModel || '').trim(),
      direction: config.whisperDirection || 'ja-vi'
    };
  }

  return {
    TARGET_SAMPLE_RATE,
    computeRms,
    downsampleFloat32,
    concatFloat32Arrays,
    encodeWavPcm16,
    isCaptionLoop,
    isLikelyWhisperHallucination,
    parseWhisperResponse,
    resolveWhisperConfig
  };
});
