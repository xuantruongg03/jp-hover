/**
 * Offscreen Document for Tab Audio Capture, Energy-based VAD, WAV Encoding,
 * and serialized Whisper transcription in a worker or on a configured server.
 */
(function () {
  'use strict';

  const Utils = self.ZynoAudioUtils;
  const TARGET_RATE = Utils.TARGET_SAMPLE_RATE; // 16000 Hz
  const PRE_ROLL_MAX_SAMPLES = Math.floor(TARGET_RATE * 0.28); // 280ms pre-roll
  const MIN_SPEECH_SAMPLES = Math.floor(TARGET_RATE * 0.45);   // 450ms minimum speech
  const SILENCE_CUT_SAMPLES = Math.floor(TARGET_RATE * 0.30);
  const SOFT_PAUSE_SAMPLES = Math.floor(TARGET_RATE * 0.16);
  const SOFT_SPLIT_MIN_SAMPLES = Math.floor(TARGET_RATE * 1.9);

  let isCapturing = false;
  let isPaused = false;
  let activeConfig = {};
  let browserCaption = null;
  let sentenceTranslator = null;
  let sentenceIdleTimer;
  let browserReady = false;
  let modelStartTimer = null;
  let modelStarted = false;
  let warmTranslation = false;
  let inferenceMs = 0;
  let fastInferences = 0;
  let timelineActive = false;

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
  let heartbeat = null;

  // Transcription queue state
  let pendingQueue = [];
  let isProcessingQueue = false;
  let activeFetchController = null;
  let captureGeneration = 0;

  function warmLocalTranslator() {
    if (!browserCaption || warmTranslation || activeConfig.whisperShowTranslation === false ||
        activeConfig.whisperBrowserTranslation === 'online') return;
    warmTranslation = true;
    browserCaption.prepareTranslation(activeConfig.whisperDirection);
  }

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

    enqueueTranscription({
      pcm,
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

    if (timelineActive || (modelStartTimer !== null && !modelStarted)) return;
    const silenceThreshold = Math.max(0.003, Math.min(0.1, Number(activeConfig.whisperSilenceThreshold) || 0.012));
    if (rms >= silenceThreshold) warmLocalTranslator();
    if (browserCaption && !browserReady) return;
    // Allow a little headroom on slower CPUs so smaller chunks do not build a backlog.
    const ceiling = Math.max(2.5, Math.min(10, Number(activeConfig.whisperMaxChunkSec) || 5));
    // Shorten continuous speech only after two fast passes. On a slow CPU
    // another Whisper invocation can cost more than the saved audio time.
    const minChunkSec = fastInferences >= 2 ? 2 : 2.6;
    const maxChunkSec = Math.min(ceiling, Math.max(minChunkSec, inferenceMs / 850));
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
    // Keep one waiting batch. Merge short phrases while the worker is busy,
    // dropping stale audio if recognition can't keep up with playback.
    const previous = pendingQueue.pop();
    if (previous && previous.generation === job.generation &&
        job.capturedAt - previous.capturedAt < 3500 && previous.durationMs + job.durationMs <= 5000) {
      job.pcm = Utils.concatFloat32Arrays([previous.pcm, job.pcm]);
      job.durationMs += previous.durationMs;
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
    const wav = Utils.encodeWavPcm16(job.pcm, TARGET_RATE);
    formData.append('file', new Blob([wav], { type: 'audio/wav' }), 'chunk.wav');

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
      if (err && err.name !== 'AbortError' && /Failed to fetch|NetworkError|ECONNREFUSED/i.test(String(err.message || ''))) {
        throw new Error(`Không kết nối được tới máy chủ Whisper (${resolved.endpoint}). Hãy chạy Whisper server trên máy và kiểm tra đúng cổng/CORS.`);
      }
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
        const parsed = browserCaption
          ? await browserCaption.transcribe(job.pcm, getWhisperLanguageCode(activeConfig.whisperDirection))
          : await sendToLocalWhisper(job);
        if (job.respond) {
          if (job.generation !== captureGeneration) job.respond({ cancelled: true });
          else job.respond({
            text: Utils.isLikelyWhisperHallucination(parsed.text, parsed) ? '' : parsed.text,
            language: parsed.language
          });
          continue;
        }
        if (!isCapturing || job.generation !== captureGeneration) continue;
        const latencyMs = Date.now() - startedAt;
        inferenceMs = inferenceMs ? inferenceMs * 0.7 + latencyMs * 0.3 : latencyMs;
        fastInferences = browserCaption && latencyMs < 1000 && !pendingQueue.length
          ? Math.min(2, fastInferences + 1) : 0;

        if (!Utils.isLikelyWhisperHallucination(parsed.text, parsed)) {
          chrome.runtime.sendMessage({
            action: 'OFFSCREEN_TRANSCRIPTION_RESULT',
            text: parsed.text,
            detectedLanguage: parsed.language,
            durationMs: job.durationMs,
            latencyMs,
            capturedAt: job.capturedAt
          }).catch(() => {});
        }
      } catch (err) {
        if (job.respond) {
          job.respond({ error: err.message || 'Lỗi nhận diện âm thanh.' });
          continue;
        }
        if (err && err.name === 'AbortError') continue;
        if (!isCapturing || job.generation !== captureGeneration) continue;
        chrome.runtime.sendMessage({
          action: 'OFFSCREEN_CAPTURE_ERROR',
          fatal: Boolean(browserCaption),
          error: err && err.message ? err.message : 'Không thể kết nối tới máy chủ Whisper cục bộ.'
        }).catch(() => {});
        if (browserCaption) {
          browserReady = false;
          pendingQueue = [];
        }
      }
    }

    isProcessingQueue = false;
  }

  function startWhisper() {
    if (!browserCaption || modelStarted) return;
    const instance = browserCaption;
    modelStarted = true;
    instance.load().then(() => {
      if (browserCaption === instance) browserReady = true;
    }).catch(error => {
      if (browserCaption !== instance) return;
      chrome.runtime.sendMessage({
        action: 'OFFSCREEN_CAPTURE_ERROR',
        error: 'Không nạp được Whisper. Kiểm tra mạng và dung lượng, rồi bật lại. ' + error.message,
        fatal: true
      }).catch(() => {});
    });
  }

  async function startCapture(streamId, config = {}) {
    await stopCapture();

    activeConfig = { ...(config || {}) };
    warmTranslation = false;
    inferenceMs = 0;
    fastInferences = 0;
    timelineActive = false;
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

      // Preserve the service worker's session state across long pauses or
      // silent tracks where the worklet isn't producing audio-level messages.
      heartbeat = setInterval(() => {
        if (isCapturing && Date.now() - lastLevelEmitAt > 15000) {
          chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_GET_STATE' }).catch(() => {});
        }
      }, 20000);
      if (activeConfig.whisperPreset === 'browser') {
        const instance = new BrowserCaption(activeConfig, status => {
          if (browserCaption === instance) {
            chrome.runtime.sendMessage({ action: 'OFFSCREEN_MODEL_STATUS', status }).catch(() => {});
          }
        }, status => {
          if (browserCaption === instance && isCapturing) {
            chrome.runtime.sendMessage({ action: 'OFFSCREEN_TRANSLATION_STATUS', status }).catch(() => {});
          }
        });
        browserCaption = instance;
        // Give the page one chance to supply timed text before allocating
        // the speech model. Scans can start it immediately.
        if (activeConfig.whisperUseTimeline) {
          modelStartTimer = setTimeout(() => {
            modelStartTimer = null;
            if (!timelineActive) startWhisper();
          }, 250);
        } else startWhisper();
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
    clearInterval(heartbeat);
    heartbeat = null;
    browserCaption?.close();
    browserCaption = null;
    browserReady = false;
    if (modelStartTimer !== null) clearTimeout(modelStartTimer);
    modelStartTimer = null;
    modelStarted = false;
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

    if (msg.action === 'OFFSCREEN_LOCAL_SENTENCE') {
      // Use only an installed Chrome pack. Do not start tab capture, Whisper,
      // an M2M100 download or a network translation for a dictionary query.
      sentenceTranslator ??= new BrowserCaption({});
      const [source, target] = msg.direction.split('-');
      clearTimeout(sentenceIdleTimer);
      sentenceTranslator.translateWithChrome(msg.text, source, target)
        .then(sendResponse, () => sendResponse('')).finally(() => {
          clearTimeout(sentenceIdleTimer);
          sentenceIdleTimer = setTimeout(() => {
            sentenceTranslator?.close();
            sentenceTranslator = null;
          }, 60000);
        });
      return true;
    }

    if (msg.action === 'OFFSCREEN_TRANSLATE' && browserCaption) {
      browserCaption.translate(msg.text, msg.sourceLang, msg.targetLang)
        .then(sendResponse, error => sendResponse({ error: error.message }));
      return true;
    }

    if (msg.action === 'OFFSCREEN_STOP_CAPTURE') {
      stopCapture().then(() => sendResponse({ success: true }));
      return true;
    }

    if (msg.action === 'OFFSCREEN_SCAN_PART') {
      if (!timelineActive || !browserCaption || isPaused || !isCapturing) {
        sendResponse({ cancelled: true });
        return false;
      }
      // Wait for model loading or the previous live inference. Never put
      // pre-recorded speech in the live queue that drops old utterances.
      if (!browserReady || isProcessingQueue) {
        sendResponse({ retry: true });
        return false;
      }
      const bytes = Uint8Array.from(atob(msg.pcm), ch => ch.charCodeAt(0));
      const pcm = Float32Array.from(new Int16Array(bytes.buffer), sample => sample / 32768);
      pendingQueue.push({ pcm, generation: captureGeneration, respond: sendResponse });
      drainQueue();
      return true;
    }

    if (msg.action === 'OFFSCREEN_TIMELINE') {
      timelineActive = Boolean(msg.active);
      if (!timelineActive || msg.scanning) startWhisper();
      if (timelineActive && msg.scanning) warmLocalTranslator();
      captureGeneration++;
      resetVadState();
      pendingQueue = [];
      sendResponse({ success: true });
      return false;
    }

    if (msg.action === 'OFFSCREEN_SET_PAUSED') {
      isPaused = Boolean(msg.paused);
      if (isPaused) {
        captureGeneration++;
        resetVadState();
        pendingQueue = [];
      }
      sendResponse({ success: true, paused: isPaused });
      return false;
    }

    if (msg.action === 'OFFSCREEN_UPDATE_CONFIG') {
      if (msg.config?.whisperShowTranslation === false || msg.config?.whisperBrowserTranslation === 'online' ||
          (browserCaption?.translationFailed && msg.config?.whisperDirection !== activeConfig.whisperDirection)) {
        browserCaption?.resetTranslation();
        warmTranslation = false;
      }
      if (msg.config?.whisperDirection && msg.config.whisperDirection !== activeConfig.whisperDirection) {
        captureGeneration++;
        pendingQueue = [];
        resetVadState();
      }
      activeConfig = { ...activeConfig, ...(msg.config || {}) };
      sendResponse({ success: true });
      return false;
    }

    return false;
  });
})();
