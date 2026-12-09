/**
 * Offscreen Document for Tab Audio Capture, Energy-based VAD, WAV Encoding,
 * and Serialized Local Whisper (localhost) Transcription Requests.
 */
(function () {
  'use strict';

  const Utils = self.ZynoAudioUtils;
  const TARGET_RATE = Utils.TARGET_SAMPLE_RATE; // 16000 Hz
  const PRE_ROLL_MAX_SAMPLES = Math.floor(TARGET_RATE * 0.28); // 280ms pre-roll
  const MIN_SPEECH_SAMPLES = Math.floor(TARGET_RATE * 0.45);   // 450ms minimum speech
  const SILENCE_CUT_SAMPLES = Math.floor(TARGET_RATE * 0.52);  // 520ms silence to end utterance
  const SOFT_PAUSE_SAMPLES = Math.floor(TARGET_RATE * 0.16);   // 160ms brief pause after 3.8s
  const SOFT_SPLIT_MIN_SAMPLES = Math.floor(TARGET_RATE * 3.8);
  const MAX_QUEUE_LENGTH = 3;

  let isCapturing = false;
  let isPaused = false;
  let activeConfig = {};

  let mediaStream = null;
  let audioCtx = null;
  let sourceNode = null;
  let workletNode = null;
  let scriptNode = null;
  let muteGainNode = null;

  // VAD state
  let preRollChunks = [];
  let preRollSamples = 0;
  let speechChunks = [];
  let speechSamples = 0;
  let silenceSamples = 0;
  let isSpeaking = false;
  let maxSpeechRms = 0;
  let lastLevelEmitAt = 0;

  // Transcription queue state
  let pendingQueue = [];
  let isProcessingQueue = false;
  let activeFetchController = null;
  let captureGeneration = 0;

  function resetVadState() {
    preRollChunks = [];
    preRollSamples = 0;
    speechChunks = [];
    speechSamples = 0;
    silenceSamples = 0;
    isSpeaking = false;
    maxSpeechRms = 0;
  }

  function pushPreRoll(frame) {
    preRollChunks.push(frame);
    preRollSamples += frame.length;
    while (preRollSamples > PRE_ROLL_MAX_SAMPLES && preRollChunks.length > 1) {
      const removed = preRollChunks.shift();
      preRollSamples -= removed.length;
    }
  }

  function flushSpeechBuffer() {
    if (speechChunks.length === 0 || speechSamples < MIN_SPEECH_SAMPLES) {
      resetVadState();
      return;
    }

    const threshold = Number(activeConfig.whisperSilenceThreshold) || 0.012;
    if (maxSpeechRms < threshold) {
      resetVadState();
      return;
    }

    const pcm = Utils.concatFloat32Arrays(speechChunks);
    const durationMs = Math.round((pcm.length / TARGET_RATE) * 1000);
    resetVadState();

    const wavBytes = Utils.encodeWavPcm16(pcm, TARGET_RATE);
    const wavBlob = new Blob([wavBytes], { type: 'audio/wav' });

    enqueueTranscription({
      blob: wavBlob,
      durationMs,
      capturedAt: Date.now(),
      generation: captureGeneration
    });
  }

  function processAudioFrame(rawFrame, inputSampleRate) {
    if (!isCapturing || isPaused) return;
    if (!rawFrame || rawFrame.length === 0) return;

    const pcm16k = Utils.downsampleFloat32(rawFrame, inputSampleRate, TARGET_RATE);
    if (pcm16k.length === 0) return;

    const rms = Utils.computeRms(pcm16k);
    const now = Date.now();
    if (now - lastLevelEmitAt >= 120) {
      lastLevelEmitAt = now;
      chrome.runtime.sendMessage({
        action: 'OFFSCREEN_AUDIO_LEVEL',
        level: Math.min(1, rms * 8),
        isSpeaking
      }).catch(() => {});
    }

    const silenceThreshold = Math.max(0.003, Math.min(0.1, Number(activeConfig.whisperSilenceThreshold) || 0.012));
    const maxChunkSec = Math.max(2.5, Math.min(10, Number(activeConfig.whisperMaxChunkSec) || 5.0));
    const maxChunkSamples = Math.floor(TARGET_RATE * maxChunkSec);

    if (!isSpeaking) {
      if (rms >= silenceThreshold) {
        isSpeaking = true;
        speechChunks = [...preRollChunks, pcm16k];
        speechSamples = preRollSamples + pcm16k.length;
        preRollChunks = [];
        preRollSamples = 0;
        silenceSamples = 0;
        maxSpeechRms = rms;
      } else {
        pushPreRoll(pcm16k);
      }
      return;
    }

    speechChunks.push(pcm16k);
    speechSamples += pcm16k.length;
    if (rms > maxSpeechRms) maxSpeechRms = rms;

    if (rms < silenceThreshold) {
      silenceSamples += pcm16k.length;
    } else if (speechSamples >= SOFT_SPLIT_MIN_SAMPLES && rms < silenceThreshold * 1.6) {
      silenceSamples += pcm16k.length;
    } else {
      silenceSamples = 0;
    }

    if (silenceSamples >= SILENCE_CUT_SAMPLES) {
      flushSpeechBuffer();
      return;
    }

    if (speechSamples >= SOFT_SPLIT_MIN_SAMPLES && silenceSamples >= SOFT_PAUSE_SAMPLES) {
      flushSpeechBuffer();
      return;
    }

    if (speechSamples >= maxChunkSamples) {
      flushSpeechBuffer();
    }
  }

  function enqueueTranscription(job) {
    while (pendingQueue.length >= MAX_QUEUE_LENGTH) {
      pendingQueue.shift();
    }
    pendingQueue.push(job);
    drainQueue();
  }

  function getWhisperLanguageCode(direction) {
    if (direction === 'ja-vi') return 'ja';
    if (direction === 'vi-ja') return 'vi';
    return ''; // auto detect
  }

  async function sendToLocalWhisper(job, responseFormatOverride = null) {
    const resolved = Utils.resolveWhisperConfig(activeConfig);
    const langCode = getWhisperLanguageCode(resolved.direction);
    const formData = new FormData();
    formData.append('file', job.blob, 'chunk.wav');

    if (resolved.isWhisperCpp) {
      formData.append('temperature', '0.0');
      formData.append('response_format', 'json');
      if (langCode) {
        formData.append('language', langCode);
      }
    } else {
      if (resolved.model) {
        formData.append('model', resolved.model);
      }
      if (langCode) {
        formData.append('language', langCode);
      }
      formData.append('temperature', '0');
      formData.append('response_format', responseFormatOverride || 'verbose_json');
    }

    const controller = new AbortController();
    activeFetchController = controller;
    const timeoutId = setTimeout(() => controller.abort(), 25000);

    try {
      const res = await fetch(resolved.endpoint, {
        method: 'POST',
        body: formData,
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        // Some custom OpenAI-compatible local servers only accept response_format=json
        if (!resolved.isWhisperCpp && !responseFormatOverride && (res.status === 400 || res.status === 422)) {
          return await sendToLocalWhisper(job, 'json');
        }
        throw new Error(`Whisper HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`);
      }

      const contentType = res.headers.get('content-type') || '';
      const rawData = contentType.includes('application/json')
        ? await res.json()
        : await res.text();
      return Utils.parseWhisperResponse(rawData);
    } catch (err) {
      clearTimeout(timeoutId);
      throw err;
    } finally {
      if (activeFetchController === controller) {
        activeFetchController = null;
      }
    }
  }

  async function drainQueue() {
    if (isProcessingQueue) return;
    isProcessingQueue = true;

    while (pendingQueue.length > 0 && isCapturing) {
      const job = pendingQueue.shift();
      if (!job || job.generation !== captureGeneration) continue;

      const startedAt = Date.now();
      try {
        const parsed = await sendToLocalWhisper(job);
        if (!isCapturing || job.generation !== captureGeneration) continue;

        if (!Utils.isLikelyWhisperHallucination(parsed.text, parsed)) {
          chrome.runtime.sendMessage({
            action: 'OFFSCREEN_TRANSCRIPTION_RESULT',
            text: parsed.text,
            detectedLanguage: parsed.language,
            durationMs: job.durationMs,
            latencyMs: Date.now() - startedAt,
            capturedAt: job.capturedAt
          }).catch(() => {});
        }
      } catch (err) {
        if (err && err.name === 'AbortError') continue;
        if (!isCapturing || job.generation !== captureGeneration) continue;
        chrome.runtime.sendMessage({
          action: 'OFFSCREEN_CAPTURE_ERROR',
          error: err && err.message ? err.message : 'Không thể kết nối tới máy chủ Whisper cục bộ.'
        }).catch(() => {});
      }
    }

    isProcessingQueue = false;
  }

  async function startCapture(streamId, config = {}) {
    await stopCapture();

    activeConfig = { ...(config || {}) };
    captureGeneration += 1;
    isCapturing = true;
    isPaused = false;
    resetVadState();

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          mandatory: {
            chromeMediaSource: 'tab',
            chromeMediaSourceId: streamId
          }
        },
        video: false
      });

      const audioTrack = mediaStream.getAudioTracks()[0];
      if (!audioTrack) {
        throw new Error('Không tìm thấy luồng âm thanh trên tab này.');
      }

      audioTrack.addEventListener('ended', () => {
        if (isCapturing) {
          stopCapture().then(() => {
            chrome.runtime.sendMessage({ action: 'OFFSCREEN_STREAM_ENDED' }).catch(() => {});
          });
        }
      });

      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      sourceNode = audioCtx.createMediaStreamSource(mediaStream);
      // Keep tab audio audible to the user while capturing
      sourceNode.connect(audioCtx.destination);

      muteGainNode = audioCtx.createGain();
      muteGainNode.gain.value = 0;
      muteGainNode.connect(audioCtx.destination);

      let workletAttached = false;
      if (audioCtx.audioWorklet && typeof audioCtx.audioWorklet.addModule === 'function') {
        try {
          await audioCtx.audioWorklet.addModule(chrome.runtime.getURL('offscreen/vad_processor.js'));
          workletNode = new AudioWorkletNode(audioCtx, 'zyno-vad-processor');
          workletNode.port.onmessage = (event) => {
            if (event && event.data && audioCtx) {
              processAudioFrame(event.data, audioCtx.sampleRate);
            }
          };
          sourceNode.connect(workletNode);
          workletNode.connect(muteGainNode);
          workletAttached = true;
        } catch (_) {
          workletAttached = false;
        }
      }

      if (!workletAttached) {
        scriptNode = audioCtx.createScriptProcessor(4096, 1, 1);
        scriptNode.onaudioprocess = (event) => {
          if (!event || !event.inputBuffer || !audioCtx) return;
          const channel = event.inputBuffer.getChannelData(0);
          processAudioFrame(new Float32Array(channel), audioCtx.sampleRate);
        };
        sourceNode.connect(scriptNode);
        scriptNode.connect(muteGainNode);
      }

      return { success: true };
    } catch (err) {
      await stopCapture();
      return {
        success: false,
        error: err && err.message ? err.message : 'Không thể thu âm tab hiện tại.'
      };
    }
  }

  async function stopCapture() {
    isCapturing = false;
    isPaused = false;
    captureGeneration += 1;
    pendingQueue = [];
    resetVadState();

    if (activeFetchController) {
      try {
        activeFetchController.abort();
      } catch (_) {}
      activeFetchController = null;
    }

    if (workletNode) {
      try {
        workletNode.port.onmessage = null;
        workletNode.disconnect();
      } catch (_) {}
      workletNode = null;
    }

    if (scriptNode) {
      try {
        scriptNode.onaudioprocess = null;
        scriptNode.disconnect();
      } catch (_) {}
      scriptNode = null;
    }

    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch (_) {}
      sourceNode = null;
    }

    if (muteGainNode) {
      try {
        muteGainNode.disconnect();
      } catch (_) {}
      muteGainNode = null;
    }

    if (mediaStream) {
      try {
        mediaStream.getTracks().forEach(track => track.stop());
      } catch (_) {}
      mediaStream = null;
    }

    if (audioCtx) {
      try {
        await audioCtx.close();
      } catch (_) {}
      audioCtx = null;
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.target !== 'offscreen') return false;

    if (msg.action === 'OFFSCREEN_START_CAPTURE') {
      startCapture(msg.streamId, msg.config).then(sendResponse);
      return true;
    }

    if (msg.action === 'OFFSCREEN_STOP_CAPTURE') {
      stopCapture().then(() => sendResponse({ success: true }));
      return true;
    }

    if (msg.action === 'OFFSCREEN_SET_PAUSED') {
      isPaused = Boolean(msg.paused);
      if (isPaused) {
        resetVadState();
        pendingQueue = [];
      }
      sendResponse({ success: true, paused: isPaused });
      return false;
    }

    if (msg.action === 'OFFSCREEN_UPDATE_CONFIG') {
      activeConfig = { ...activeConfig, ...(msg.config || {}) };
      sendResponse({ success: true });
      return false;
    }

    return false;
  });
})();
