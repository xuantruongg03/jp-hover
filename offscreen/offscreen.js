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
  let bufferedOnly = false;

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
  let speechOnset = 0;
  let lastVoiceAt = 0;
  let lastLevelEmitAt = 0;
  let heartbeat = null;

  // Transcription queue state
  let pendingQueue = [];
  let isProcessingQueue = false;
  let activeFetchController = null;
  let captureGeneration = 0;

  function warmLocalTranslator() {
    if (!browserCaption || warmTranslation || activeConfig.whisperShowTranslation === false ||
        ['online', 'phrases'].includes(activeConfig.whisperBrowserTranslation)) return;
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
    speechOnset = lastVoiceAt = 0;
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
    const speechEndedAt = lastVoiceAt;
    resetVadState();

    enqueueTranscription({
      speechEndedAt,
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

    if (timelineActive) return;
    if (browserCaption?.denoise) {
      const generation = captureGeneration;
      browserCaption.filterLive(pcm16k, now, generation, (samples, energy, captured) => {
        if (generation === captureGeneration) processVoice(samples, energy, captured);
      }, error => {
        if (generation === captureGeneration) chrome.runtime.sendMessage({
          action: 'OFFSCREEN_CAPTURE_ERROR', error: error.message, fatal: true
        }).catch(() => {});
      });
      return;
    }
    processVoice(pcm16k, rms, now);
  }

  function processVoice(pcm16k, rms, now) {
    const silenceThreshold = Math.max(0.003, Math.min(0.1, Number(activeConfig.whisperSilenceThreshold) || 0.012));
    // Japanese endings and short particles can fall well below the onset
    // threshold. Keep following quiet syllables once the speaker starts.
    const sense = browserCaption && (activeConfig.whisperBrowserModel === 'sense-ja' ||
      globalThis.JPConstants?.nativeCaption?.(activeConfig.whisperBrowserModel));
    const release = sense && isSpeaking ? silenceThreshold * 0.23 : silenceThreshold;
    if (rms >= release) {
      lastVoiceAt = now;
      if (modelStarted) warmLocalTranslator();
    }
    // Allow a little headroom on slower CPUs so smaller chunks do not build a backlog.
    const ceiling = Math.max(2.5, Math.min(10, Number(activeConfig.whisperMaxChunkSec) || 5));
    // Shorten continuous speech only after two fast passes. On a slow CPU
    // another Whisper invocation can cost more than the saved audio time.
    const minChunkSec = sense ? 3.8 : !browserCaption ? 2.6 : fastInferences >= 2 ? 1.8 : 2.4;
    const maxChunkSec = Math.min(ceiling, Math.max(minChunkSec, inferenceMs / 850));
    const maxChunkSamples = Math.floor(TARGET_RATE * maxChunkSec);

    if (!isSpeaking) {
      if (rms >= silenceThreshold) {
        isSpeaking = true;
        speechChunks = [...preRollChunks, pcm16k];
        speechOnset = preRollSamples;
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

    if (rms < release) {
      silenceSamples += pcm16k.length;
    } else if (speechSamples >= SOFT_SPLIT_MIN_SAMPLES && rms < release * 1.6) {
      silenceSamples += pcm16k.length;
    } else {
      silenceSamples = 0;
    }

    // Real pauses can be cut earlier than soft ones. Do not count the
    // pre-roll toward the minimum utterance length or split on every plosive.
    const voicedSpan = speechSamples - speechOnset - silenceSamples;
    const silenceCut = sense
      ? TARGET_RATE * (voicedSpan < TARGET_RATE * 0.6 ? 0.54 : voicedSpan < TARGET_RATE * 0.9 ? 0.36 : 0.22)
      : browserCaption && voicedSpan >= TARGET_RATE * 0.45 && !pendingQueue.length
        ? TARGET_RATE * 0.18 : SILENCE_CUT_SAMPLES;
    if (silenceSamples >= silenceCut) {
      flushSpeechBuffer();
      return;
    }

    // A short valley near the hard limit is preferable to a cut in a word.
    const softPause = sense && voicedSpan >= TARGET_RATE * 2.5 ? TARGET_RATE * 0.10 : SOFT_PAUSE_SAMPLES;
    if (speechSamples >= SOFT_SPLIT_MIN_SAMPLES && silenceSamples >= softPause) {
      flushSpeechBuffer();
      return;
    }

    if (speechSamples - (browserCaption ? speechOnset : 0) >= maxChunkSamples) {
      flushSpeechBuffer();
    }
  }

  function enqueueTranscription(job) {
    // Keep one waiting batch. Merge short phrases while the worker is busy,
    // dropping stale audio if recognition can't keep up with playback.
    const previous = pendingQueue.pop();
    if (previous && previous.generation === job.generation &&
        job.capturedAt - previous.capturedAt < 3500 &&
        previous.durationMs + job.durationMs <= (browserCaption ? 3400 : 5000) &&
        (!browserCaption || job.capturedAt - previous.capturedAt <= job.durationMs + 350)) {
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
    if (isProcessingQueue || (browserCaption && !browserReady)) return;
    isProcessingQueue = true;

    while (pendingQueue.length > 0 && isCapturing) {
      const job = pendingQueue.shift();
      if (!job || job.generation !== captureGeneration) continue;

      const startedAt = Date.now();
      // A download can take minutes. Never replay an old sentence as live.
      if (browserCaption && !job.respond && startedAt - job.capturedAt > 2500) continue;
      try {
        const parsed = browserCaption
          ? await browserCaption.transcribe(job.pcm, getWhisperLanguageCode(activeConfig.whisperDirection))
          : await sendToLocalWhisper(job);
        if (job.respond) {
          if (job.generation !== captureGeneration) job.respond({ cancelled: true });
          else job.respond({
            text: Utils.isLikelyWhisperHallucination(parsed.text, parsed) ? '' : parsed.text,
            language: parsed.language, boundaries: parsed.boundaries, offsets: parsed.offsets, recoveredBy: parsed.recoveredBy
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
            recoveredBy: parsed.recoveredBy,
            durationMs: job.durationMs,
            latencyMs,
            speechEndedAt: job.speechEndedAt,
            queueMs: startedAt - job.capturedAt,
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

  // SenseVoice is import-only. Prepare the worker while the learner browses
  // YouTube, without asking for a media stream or downloading another model.
  let standby = null;
  let standbyTimer;
  function createBrowserCaption(config) {
    const Engine = globalThis.JPConstants?.nativeCaption?.(config.whisperBrowserModel) ? NativeCaption : BrowserCaption;
    const instance = new Engine(config, status => {
      if (browserCaption === instance) {
        chrome.runtime.sendMessage({ action: 'OFFSCREEN_MODEL_STATUS', status }).catch(() => {});
      }
    }, status => {
      if (browserCaption === instance && isCapturing) {
        chrome.runtime.sendMessage({ action: 'OFFSCREEN_TRANSLATION_STATUS', status }).catch(() => {});
      }
    });
    return instance;
  }

  function preparationKey(config) {
    return [config.whisperBrowserModel, config.whisperBrowserDevice, config.whisperDirection].join('|');
  }

  function releaseStandby() {
    clearTimeout(standbyTimer);
    standby?.close();
    standby = null;
  }

  function prepareYouTube(config, prepareTranslation, extended) {
    if (isCapturing) return;
    if (standby && standby.preparationKey !== preparationKey(config)) releaseStandby();
    clearTimeout(standbyTimer);
    standbyTimer = setTimeout(releaseStandby, extended ? 600000 : 90000);
    if (standby) return;
    const instance = standby = createBrowserCaption(config);
    instance.preparationKey = preparationKey(config);
    // No Hub downloads on the home page. Reuse the same worker on /watch.
    if (prepareTranslation) {
      import('./local_models.js').then(async ({ installed }) => {
        const localModel = await installed('m2m100');
        if (standby === instance) await instance.prepareTranslation(config.whisperDirection, true, localModel);
      }).catch(() => {}); // Active sessions still initialize on demand.
    }
    // Only SenseVoice is guaranteed to be import-only. Never initiate a
    // Whisper download for someone browsing the YouTube home page.
    if (config.whisperBrowserModel === 'sense-ja') {
      instance.startup = instance.load().then(async () => {
        // Avoid competing with real speech when the player has already
        // claimed this worker. A new owner waits for any in-flight prime.
        if (extended && standby === instance) await instance.primeSenseVoice?.();
        instance.speechReady = true;
      });
      instance.startup.catch(() => {
        if (standby === instance) {
          standby = null;
          instance.close();
        }
      });
    }
  }

  function startWhisper() {
    if (!browserCaption || modelStarted) return;
    const instance = browserCaption;
    modelStarted = true;
    if (isSpeaking || pendingQueue.length || activeConfig.whisperPreloadTranslation) warmLocalTranslator();
    else if (activeConfig.whisperShowTranslation !== false && !['online', 'phrases'].includes(activeConfig.whisperBrowserTranslation)) {
      // Only initialize already-installed language packs before the first sound.
      instance.warmChrome(activeConfig.whisperDirection);
    }
    (instance.startup || instance.load()).then(() => {
      if (browserCaption !== instance) return;
      if (instance.startup) instance.onStatus('SenseVoice · Nhật · CPU');
      browserReady = true;
      drainQueue();
    }).catch(error => {
      if (browserCaption !== instance) return;
      chrome.runtime.sendMessage({
        action: 'OFFSCREEN_CAPTURE_ERROR',
        error: 'Không nạp được mô hình nghe. ' + error.message,
        fatal: true
      }).catch(() => {});
    });
  }

  async function attachTabAudio(streamId) {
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

    const stream = mediaStream;
    audioTrack.addEventListener('ended', () => {
      if (isCapturing && mediaStream === stream) {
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
  }

  async function startCapture(streamId, config = {}, timelineOnly = false) {
    await stopCapture();

    activeConfig = { ...(config || {}) };
    warmTranslation = false;
    inferenceMs = 0;
    fastInferences = 0;
    timelineActive = false;
    bufferedOnly = timelineOnly;
    captureGeneration += 1;
    isCapturing = true;
    isPaused = false;
    resetVadState();

    try {
      if (!timelineOnly) await attachTabAudio(streamId);

      // Preserve the service worker's session state across long pauses or
      // silent tracks where the worklet isn't producing audio-level messages.
      heartbeat = setInterval(() => {
        if (isCapturing && Date.now() - lastLevelEmitAt > 15000) {
          chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_GET_STATE' }).catch(() => {});
        }
      }, 20000);
      if (activeConfig.whisperPreset === 'browser') {
        const instance = standby?.preparationKey === preparationKey(activeConfig) ? standby : null;
        if (instance && (activeConfig.whisperShowTranslation === false ||
            ['online', 'phrases'].includes(activeConfig.whisperBrowserTranslation))) instance.resetTranslation();
        clearTimeout(standbyTimer);
        if (!instance) standby?.close();
        standby = null;
        browserCaption = instance || createBrowserCaption(activeConfig);
        // Give the page one chance to supply timed text before allocating
        // the speech model. Scans can start it immediately.
        if (timelineOnly) {
          // OFFSCREEN_TIMELINE starts the model only for an actual scan.
          return { success: true };
        }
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

  // Preserve only an idle, already-loaded SenseVoice worker across
  // automatic navigations. Never transfer queued audio or pending requests.
  function retainIdleEngine() {
    if (!bufferedOnly || !isCapturing || !browserReady || !browserCaption ||
        activeConfig.whisperBrowserModel !== 'sense-ja' || activeConfig.whisperPreset !== 'browser' ||
        isProcessingQueue || pendingQueue.length || browserCaption.pendingTranslations || browserCaption.currentLine ||
        browserCaption.waitingLine || browserCaption.translationFailed) return false;
    releaseStandby();
    standby = browserCaption;
    browserCaption = null;
    standby.preparationKey = preparationKey(activeConfig);
    standby.speechReady = true;
    standby.startup = Promise.resolve();
    standbyTimer = setTimeout(releaseStandby, 600000);
    return true;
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
      const previous = audioCtx;
      audioCtx = null;
      try {
        await previous.close();
      } catch (_) {}
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.target !== 'offscreen') return false;

    if (msg.action === 'OFFSCREEN_PREPARE_YOUTUBE') {
      prepareYouTube(msg.config, msg.prepareTranslation, msg.extended);
      sendResponse({ success: true });
      return false;
    }

    if (msg.action === 'OFFSCREEN_STANDBY_STATUS') {
      sendResponse({ preparing: Boolean(standby), speech: standby?.speechReady === true,
        translation: standby?.translationReady === true });
      return false;
    }

    if (msg.action === 'OFFSCREEN_RELEASE_STANDBY') {
      releaseStandby();
      sendResponse({ success: true });
      return false;
    }

    if (msg.action === 'OFFSCREEN_START_CAPTURE') {
      startCapture(msg.streamId, msg.config, msg.timelineOnly).then(sendResponse);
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
      const generation = captureGeneration;
      const onPartial = msg.live ? text => {
        if (generation !== captureGeneration || !isCapturing || isPaused || timelineActive) return;
        chrome.runtime.sendMessage({
          action: 'OFFSCREEN_TRANSLATION_PARTIAL', id: msg.live.id, session: msg.live.session, text
        }).catch(() => {});
      } : undefined;
      // Native Chrome translations have no M2M worker queue. Track them as
      // well, and discard completions that belong to the previous video.
      const instance = browserCaption;
      instance.pendingTranslations = (instance.pendingTranslations || 0) + 1;
      const finish = result => {
        instance.pendingTranslations--;
        // Finishing a scan changes the live-audio generation, but the
        // pending subtitle still belongs to this video's prepared timeline.
        const current = instance === browserCaption && (!msg.live || generation === captureGeneration);
        sendResponse(current ? result : { skipped: true });
      };
      instance.translate(msg.text, msg.sourceLang, msg.targetLang, onPartial, msg.phrasesOnly)
        .then(finish, error => finish({ error: error.message }));
      return true;
    }

    if (msg.action === 'OFFSCREEN_STOP_CAPTURE') {
      const retained = msg.keepWarm === true && retainIdleEngine();
      if (!retained) releaseStandby();
      stopCapture().then(() => sendResponse({ success: true, retained }));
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
      if (msg.clean) {
        if (!browserCaption.denoise || !bytes.length || bytes.length % 2) {
          sendResponse({ cancelled: true });
          return false;
        }
        const generation = captureGeneration;
        browserCaption.clean(new Int16Array(bytes.buffer), msg.wasMusic).then(samples => {
          if (generation !== captureGeneration) return sendResponse({ cancelled: true });
          if (!samples) return sendResponse({ bypass: true });
          const data = new Uint8Array(samples.buffer);
          let binary = '';
          for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
          sendResponse({ pcm: btoa(binary) });
        }, err => sendResponse({ error: err.message }));
        return true;
      }
      const pcm = Float32Array.from(new Int16Array(bytes.buffer), sample => sample / 32768);
      pendingQueue.push({ pcm, generation: captureGeneration, respond: sendResponse });
      drainQueue();
      return true;
    }

    if (msg.action === 'OFFSCREEN_TIMELINE') {
      timelineActive = Boolean(msg.active);
      captureGeneration++;
      resetVadState();
      pendingQueue = [];
      if ((!timelineActive && !bufferedOnly) || msg.scanning) startWhisper();
      if (timelineActive && msg.scanning) warmLocalTranslator();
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
      if (msg.config?.whisperShowTranslation === false || ['online', 'phrases'].includes(msg.config?.whisperBrowserTranslation) ||
          (browserCaption?.translationFailed && msg.config?.whisperDirection !== activeConfig.whisperDirection)) {
        browserCaption?.resetTranslation();
        warmTranslation = false;
      }
      if (msg.config?.whisperDirection && msg.config.whisperDirection !== activeConfig.whisperDirection) {
        warmTranslation = false;
        captureGeneration++;
        pendingQueue = [];
        resetVadState();
      }
      activeConfig = { ...activeConfig, ...(msg.config || {}) };
      if (modelStarted && !timelineActive && activeConfig.whisperPreloadTranslation) warmLocalTranslator();
      sendResponse({ success: true });
      return false;
    }

    return false;
  });
})();
