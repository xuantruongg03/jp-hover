// Background Service Worker (Manifest V3 - v1.4.0)
// Quản lý phím tắt Alt+J, Alt+F, Alt+S, AnkiConnect Proxy, Badge icon trạng thái và đồng bộ cài đặt

try {
  importScripts('constant.js');
} catch (e) {}
if (typeof importScripts === 'function') importScripts('utils/lexicon.js', 'data/dictionary_expanded.js', 'data/dictionary.js', 'utils/phrase_translation.js', 'offscreen/audio_utils.js');
const lookupOffline = globalThis.JpLexicon?.createReader();

const DEFAULT_SETTINGS = (typeof JPConstants !== 'undefined' && JPConstants.DEFAULT_SETTINGS)
  ? JPConstants.DEFAULT_SETTINGS
  : {
    enabled: true,
    allowQuickSearchWhenDisabled: true,
    activationMode: 'always',
    showReading: true,
    showKatakana: true,
    readingFormat: 'hiragana',
    showRomaji: true,
    showHanViet: true,
    showMeaning: true,
    showKanjiBreakdown: true,
    showOnKunRule: true,
    showPitchAccent: true,
    showAnkiBtn: false,
    showCopyBtn: false,
    showLookupBtn: false,
    showPinBtn: true,
    enableVisualHighlight: true,
    enableSelectionTranslate: true,
    enableOnlineFallback: true,
    autoPlayAudio: false,
    speechRate: 0.95,
    speechPitch: 1.0,
    voiceUri: '',
    translationEngine: 'google',
    geminiApiKey: '',
    aiProvider: 'gemini',
    aiApiKey: '',
    aiModel: 'gemini-flash-latest',
    aiCustomEndpoint: '',
    aiEnableSentenceTranslate: true,
    aiEnableGrammarAnalysis: true,
    aiEnableWordExplain: true,
    ankiEnabled: true,
    ankiHost: 'http://127.0.0.1:8765',
    ankiDeckName: 'JP Hover Notebook',
    ankiModelName: 'Basic',
    enableSubtitleHover: true,
    autoPauseVideoOnHover: false,
    whisperPreset: 'browser',
    whisperBrowserModel: 'tiny',
    whisperBrowserDevice: 'auto',
    whisperBrowserTranslation: 'local',
    whisperUseTimeline: true,
    whisperAutoYouTube: true,
    whisperStandby: false,
    whisperYouTubeTranslation: false,
    whisperPreloadTranslation: false,
    whisperEndpoint: 'http://127.0.0.1:8000/v1/audio/transcriptions',
    whisperModel: 'Systran/faster-whisper-small',
    whisperDirection: 'ja-vi',
    whisperShowTranslation: true,
    whisperShowFurigana: true,
    whisperShowRomaji: false,
    whisperUseAiTranslation: false,
    whisperSilenceThreshold: 0.012,
    whisperMaxChunkSec: 5.0,
    feedbackWebhookUrl: '',
    activeDeck: 'Mặc định'
  };

const LIVE_TRANSLATION_CACHE = new Map();
const liveCaptionState = {
  active: false,
  paused: false,
  tabId: null,
  tabTitle: '',
  startedAt: 0,
  lastError: '',
  modelStatus: '',
  translationStatus: '',
  timeline: false,
  scanning: false,
  prepared: false,
  segmentSeq: 0,
  invalidThrough: 0,
  config: null
};

function hasJapaneseCharacters(text) {
  return /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/.test(String(text || ''));
}

function hasVietnameseCharacters(text) {
  return /[àáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđ]/i.test(String(text || ''));
}

function setLiveTranslationCache(key, value, maxSize = 150) {
  if (LIVE_TRANSLATION_CACHE.has(key)) {
    LIVE_TRANSLATION_CACHE.delete(key);
  } else if (LIVE_TRANSLATION_CACHE.size >= maxSize) {
    const firstKey = LIVE_TRANSLATION_CACHE.keys().next().value;
    if (firstKey !== undefined) LIVE_TRANSLATION_CACHE.delete(firstKey);
  }
  LIVE_TRANSLATION_CACHE.set(key, value);
}

function getLiveCaptionSnapshot() {
  return {
    active: liveCaptionState.active,
    paused: liveCaptionState.paused,
    tabId: liveCaptionState.tabId,
    tabTitle: liveCaptionState.tabTitle,
    startedAt: liveCaptionState.startedAt,
    lastError: liveCaptionState.lastError,
    modelStatus: liveCaptionState.modelStatus,
    translationStatus: liveCaptionState.translationStatus,
    timeline: liveCaptionState.timeline,
    timelineOnly: Boolean(liveCaptionState.timelineOnly),
    scanning: liveCaptionState.scanning,
    prepared: liveCaptionState.prepared,
    config: liveCaptionState.config
  };
}

function broadcastLiveCaptionState(extraTabId = null) {
  const payload = { action: 'LIVE_CAPTION_STATE', state: getLiveCaptionSnapshot() };
  const targetIds = new Set();
  if (liveCaptionState.tabId) targetIds.add(liveCaptionState.tabId);
  if (extraTabId) targetIds.add(extraTabId);
  targetIds.forEach((tid) => {
    chrome.tabs.sendMessage(tid, payload).catch(() => {});
  });
  chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_STATUS_BROADCAST', state: getLiveCaptionSnapshot() }).catch(() => {});
}

async function ensureOffscreenDocument() {
  if (chrome.runtime && typeof chrome.runtime.getContexts === 'function') {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT']
    });
    if (existing && existing.length > 0) return;
  }

  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen/offscreen.html',
      reasons: ['USER_MEDIA', 'WORKERS'],
      justification: 'Dịch văn bản bằng gói Chrome trên máy và chạy Whisper khi người dùng bật phụ đề âm thanh.'
    });
  } catch (err) {
    if (!err || !/single offscreen/i.test(String(err.message || ''))) {
      throw err;
    }
  }
}

async function closeOffscreenDocumentIfOpen() {
  if (!chrome.offscreen || typeof chrome.offscreen.closeDocument !== 'function') return;
  try {
    if (chrome.runtime && typeof chrome.runtime.getContexts === 'function') {
      const existing = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT']
      });
      if (!existing || existing.length === 0) return;
    }
    await chrome.offscreen.closeDocument();
  } catch (_) {}
}

function getTabCaptureStreamId(targetTabId) {
  return new Promise((resolve, reject) => {
    if (!chrome.tabCapture || typeof chrome.tabCapture.getMediaStreamId !== 'function') {
      reject(new Error('Trình duyệt không hỗ trợ chrome.tabCapture.getMediaStreamId.'));
      return;
    }
    try {
      chrome.tabCapture.getMediaStreamId({ targetTabId }, (streamId) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (!streamId) {
          reject(new Error('Không lấy được MediaStreamId cho tab này.'));
        } else {
          resolve(streamId);
        }
      });
    } catch (err) {
      reject(err);
    }
  });
}

// One offscreen document serves every tab. Serialize player changes with
// manual starts/stops so a late auto-start cannot tear down a capture.
let captionTransition = Promise.resolve();
function changeCaptionSession(operation) {
  const result = captionTransition.then(operation);
  captionTransition = result.catch(() => {});
  return result;
}

function stopLiveCaption(error = '') {
  return changeCaptionSession(() => stopSession(error));
}

function releaseAutoDocument(documentId) {
  return changeCaptionSession(() => {
    if (documentId && liveCaptionState.autoDocument === documentId) return stopSession('', true);
  });
}

async function stopSession(error = '', leavingVideo = false) {
  const previousTabId = liveCaptionState.tabId;
  let retained = false;
  try {
    // A manual stop or a failed capture must always release the engine.
    const keepWarm = Boolean(leavingVideo && liveCaptionState.autoDocument && liveCaptionState.timelineOnly &&
      !error && shouldStandBy((await chrome.storage.local.get('jpSettings')).jpSettings));
    const stopped = await chrome.runtime.sendMessage({ target: 'offscreen', action: 'OFFSCREEN_STOP_CAPTURE', keepWarm });
    retained = keepWarm && stopped?.retained === true;
  } catch (_) {}
  if (!retained) await closeOffscreenDocumentIfOpen();

  liveCaptionState.active = false;
  liveCaptionState.autoDocument = null;
  liveCaptionState.timelineOnly = false;
  liveCaptionState.timeline = false;
  liveCaptionState.scanning = liveCaptionState.prepared = false;
  LIVE_TRANSLATION_CACHE.clear();
  liveCaptionState.paused = false;
  liveCaptionState.tabId = null;
  liveCaptionState.tabTitle = '';
  liveCaptionState.startedAt = 0;
  liveCaptionState.modelStatus = '';
  liveCaptionState.translationStatus = '';
  liveCaptionState.lastError = error;

  broadcastLiveCaptionState(previousTabId);
  if (error && previousTabId) {
    chrome.tabs.sendMessage(previousTabId, { action: 'LIVE_CAPTION_ERROR', error }).catch(() => {});
  }
  return { success: true, state: getLiveCaptionSnapshot() };
}

function japaneseOnly(config) {
  return config.whisperPreset === 'browser' &&
    (config.whisperBrowserModel === 'sense-ja' || globalThis.JPConstants?.nativeCaption?.(config.whisperBrowserModel) ||
      config.whisperBrowserTranslation === 'phrases');
}

function startLiveCaptionForTab(tabId, overrideConfig = {}, auto = null) {
  return changeCaptionSession(() => startSession(tabId, overrideConfig, auto));
}

async function startSession(tabId, overrideConfig, auto) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || !tab.id) {
    return { success: false, error: 'Không tìm thấy tab đang mở để thu âm.' };
  }

  const tabUrl = String(tab.url || '');
  if (/^(chrome|edge|about|devtools|view-source|chrome-extension):/i.test(tabUrl) || /chromewebstore\.google\.com|chrome\.google\.com\/webstore/i.test(tabUrl)) {
    return { success: false, error: 'Không thể thu âm trên trang hệ thống của trình duyệt. Hãy mở trang có video (YouTube, Netflix, web học tập...).' };
  }

  const settingsRes = await new Promise(r => chrome.storage.local.get(['jpSettings'], r));
  const savedSettings = settingsRes?.jpSettings || DEFAULT_SETTINGS;
  if (auto) {
    if (!tab.active || JPConstants.youtubeWatchId(tabUrl) !== auto.videoId ||
        !JPConstants.autoYouTubeEnabled(savedSettings)) return { success: false };
    if (liveCaptionState.active) {
      // A foreground player can take over another automatic session only.
      if (!liveCaptionState.autoDocument) return { success: false };
      if (liveCaptionState.autoDocument === auto.documentId) {
        return { success: true, state: getLiveCaptionSnapshot() };
      }
    }
  }
  if (liveCaptionState.active) await stopSession('', Boolean(auto));
  const config = {
    whisperPreset: savedSettings.whisperPreset || 'browser',
    whisperBrowserModel: savedSettings.whisperBrowserModel || 'tiny',
    whisperBrowserDevice: savedSettings.whisperBrowserDevice || 'auto',
    whisperBrowserTranslation: savedSettings.whisperBrowserTranslation || 'local',
    whisperUseTimeline: savedSettings.whisperUseTimeline !== false,
    whisperYouTubeTranslation: savedSettings.whisperYouTubeTranslation === true,
    whisperPreloadTranslation: savedSettings.whisperPreloadTranslation === true,
    whisperEndpoint: savedSettings.whisperEndpoint || 'http://127.0.0.1:8000/v1/audio/transcriptions',
    whisperModel: savedSettings.whisperModel || 'Systran/faster-whisper-small',
    whisperDirection: savedSettings.whisperDirection || 'ja-vi',
    whisperShowTranslation: savedSettings.whisperShowTranslation !== false,
    whisperShowFurigana: savedSettings.whisperShowFurigana !== false,
    whisperShowRomaji: savedSettings.whisperShowRomaji === true,
    whisperUseAiTranslation: savedSettings.whisperUseAiTranslation === true,
    whisperSilenceThreshold: savedSettings.whisperSilenceThreshold || 0.012,
    whisperMaxChunkSec: savedSettings.whisperMaxChunkSec || 5.0,
    ...(overrideConfig || {})
  };

  try {
    if (config.whisperPreset === 'browser' && JPConstants.nativeCaption(config.whisperBrowserModel)) {
      config.whisperBrowserTranslation = 'local';
    }
    if (japaneseOnly(config)) {
      config.whisperDirection = 'ja-vi';
    }
    const hasBufferedSource = async () => {
      if (config.whisperPreset !== 'browser' || !config.whisperUseTimeline || !JPConstants.youtubeWatchId(tabUrl)) return false;
      const result = await chrome.tabs.sendMessage(tab.id, {
        action: 'LIVE_CAPTION_CHECK_SOURCE', direction: config.whisperDirection
      }, { frameId: 0 }).catch(() => null);
      return result?.ready === true;
    };
    // Automatic playback has no user gesture granting tabCapture access.
    // The popup can also use the buffered source without claiming the tab.
    let timelineOnly = Boolean(auto) || await hasBufferedSource();
    await ensureOffscreenDocument();
    for (let attempt = 0; ; attempt++) {
      try {
        // Chrome stream IDs are short-lived and single-use. Create each ID
        // only after the receiver is ready, including after a device error.
        const streamId = timelineOnly ? null : await getTabCaptureStreamId(tab.id);
        const response = await chrome.runtime.sendMessage({
          target: 'offscreen', action: 'OFFSCREEN_START_CAPTURE', timelineOnly, streamId, config
        });
        if (!response?.success) throw new Error(response?.error || 'Không thể khởi động luồng thu âm.');
        break;
      } catch (error) {
        if (timelineOnly) throw error;
        if (await hasBufferedSource()) {
          timelineOnly = true;
          continue;
        }
        if (attempt || !/starting tab capture|could not start audio source|notreadable|active stream/i.test(error.message)) throw error;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    liveCaptionState.timelineOnly = timelineOnly;
    liveCaptionState.active = true;
    liveCaptionState.autoDocument = auto?.documentId;
    liveCaptionState.paused = false;
    liveCaptionState.tabId = tab.id;
    liveCaptionState.tabTitle = tab.title || '';
    liveCaptionState.startedAt = Date.now();
    liveCaptionState.lastError = '';
    liveCaptionState.modelStatus = config.whisperPreset === 'browser'
      ? (JPConstants.nativeCaption(config.whisperBrowserModel) ? 'Đang kết nối ZYNO Local…' :
        config.whisperBrowserModel === 'sense-ja' ? 'Đang nạp SenseVoice…' : 'Đang nạp Whisper…') : '';
    liveCaptionState.segmentSeq = 0;
    liveCaptionState.timeline = false;
    liveCaptionState.translationStatus = '';
    LIVE_TRANSLATION_CACHE.clear();
    liveCaptionState.invalidThrough = 0;
    liveCaptionState.config = config;

    broadcastLiveCaptionState();
    return { success: true, state: getLiveCaptionSnapshot() };
  } catch (err) {
    await closeOffscreenDocumentIfOpen();
    const rawMsg = err && err.message ? err.message : String(err || '');
    const friendlyMsg = /invoked|activeTab|permission/i.test(rawMsg)
      ? 'Hãy bấm mở Popup ZYNO Nihon hoặc nhấn phím tắt Alt+L trên tab video để cấp quyền thu âm tab.'
      : /starting tab capture|could not start audio source|notreadable|active stream/i.test(rawMsg)
        ? 'Chrome không mở được âm thanh tab. Dừng phiên thu tab khác nếu có, tải lại trang rồi nhấn Alt+L. Trên YouTube, bật tự quét để dùng âm thanh đã nạp.'
        : (rawMsg || 'Không thể bắt đầu thu âm tab.');
    return { success: false, error: friendlyMsg };
  }
}

function buildSilentWavBlob(durationMs = 250, sampleRate = 16000) {
  const numSamples = Math.floor((sampleRate * durationMs) / 1000);
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  return new Blob([buffer], { type: 'audio/wav' });
}

async function testLocalWhisperConnection(cfg = {}) {
  const preset = cfg.whisperPreset || 'openai';
  let endpoint = String(cfg.whisperEndpoint || '').trim();
  if (!endpoint) {
    endpoint = preset === 'whispercpp'
      ? 'http://127.0.0.1:8080/inference'
      : 'http://127.0.0.1:8000/v1/audio/transcriptions';
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(endpoint);
  } catch (_) {
    return { success: false, error: 'URL Whisper endpoint không hợp lệ.' };
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { success: false, error: 'Chỉ hỗ trợ giao thức HTTP/HTTPS.' };
  }

  const origin = parsedUrl.origin;
  const isWhisperCpp = preset === 'whispercpp' || /\/inference\/?$/i.test(endpoint);

  // 1. Check /health or /v1/models first for fast status
  for (const probePath of (isWhisperCpp ? ['/health', '/'] : ['/health', '/v1/models'])) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${origin}${probePath}`, { method: 'GET', signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        if (probePath === '/v1/models') {
          const data = await res.json().catch(() => null);
          const models = Array.isArray(data?.data) ? data.data.map(m => m.id).filter(Boolean) : [];
          return {
            success: true,
            message: models.length > 0
              ? `Sẵn sàng (${models.slice(0, 2).join(', ')})`
              : 'Đã kết nối máy chủ Whisper cục bộ!',
            models
          };
        }
        return { success: true, message: 'Đã kết nối máy chủ Whisper cục bộ!' };
      }
    } catch (err) {
      if (err && err.name !== 'AbortError' && /Failed to fetch|NetworkError|ECONNREFUSED/i.test(String(err.message || ''))) {
        return {
          success: false,
          error: `Không kết nối được tới ${origin}. Hãy chạy Whisper server trên máy trước.`
        };
      }
    }
  }

  // 2. Fallback: send a tiny 250ms silent WAV to verify the transcription endpoint directly
  try {
    const formData = new FormData();
    formData.append('file', buildSilentWavBlob(250), 'probe.wav');
    if (isWhisperCpp) {
      formData.append('temperature', '0.0');
      formData.append('response_format', 'json');
    } else {
      if (cfg.whisperModel) formData.append('model', String(cfg.whisperModel).trim());
      formData.append('response_format', 'json');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(endpoint, { method: 'POST', body: formData, signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      return { success: true, message: 'Whisper endpoint phản hồi tốt!' };
    }
    const errText = await res.text().catch(() => '');
    return { success: false, error: `HTTP ${res.status}${errText ? `: ${errText.slice(0, 80)}` : ''}` };
  } catch (err) {
    return {
      success: false,
      error: `Không kết nối được tới ${endpoint}. Hãy kiểm tra cổng và CORS của server.`
    };
  }
}

// Cập nhật Badge trên biểu tượng Extension
function updateBadge(enabled) {
  if (enabled) {
    // Kiểm tra xem có bao nhiêu từ đến hạn ôn tập hôm nay
    chrome.storage.local.get(['jpSavedWords'], (res) => {
      const words = Array.isArray(res.jpSavedWords) ? res.jpSavedWords : [];
      const now = Date.now();
      const dueCount = words.filter(w => w.srs && w.srs.nextReview && w.srs.nextReview <= now).length;

      if (dueCount > 0) {
        chrome.action.setBadgeText({ text: `${dueCount}` });
        chrome.action.setBadgeBackgroundColor({ color: '#f59e0b' }); // Màu cam báo có từ cần ôn
      } else {
        chrome.action.setBadgeText({ text: 'ON' });
        chrome.action.setBadgeBackgroundColor({ color: '#10b981' }); // Màu xanh lục tươi
      }
    });
  } else {
    chrome.action.setBadgeText({ text: 'OFF' });
    chrome.action.setBadgeBackgroundColor({ color: '#64748b' }); // Màu xám
  }
}

// Khi cài đặt hoặc cập nhật Extension
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['jpSettings'], (res) => {
    if (!res || !res.jpSettings) {
      chrome.storage.local.set({ jpSettings: DEFAULT_SETTINGS });
      updateBadge(true);
    } else {
      updateBadge(res.jpSettings.enabled !== false);
    }
  });
});

// Lắng nghe khi khởi động Chrome
chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(['jpSettings'], (res) => {
    const enabled = res && res.jpSettings ? res.jpSettings.enabled !== false : true;
    updateBadge(enabled);
    if (shouldStandBy(res?.jpSettings)) prepareLocalModels(true);
  });
});

// Lắng nghe thay đổi storage để cập nhật badge kịp thời
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    if (changes.jpSettings && liveCaptionState.autoDocument &&
        !JPConstants.autoYouTubeEnabled(changes.jpSettings.newValue)) {
      releaseAutoDocument(liveCaptionState.autoDocument);
    }
    if (changes.jpSettings) {
      const { oldValue, newValue } = changes.jpSettings;
      if (shouldStandBy(newValue) && !shouldStandBy(oldValue)) prepareLocalModels(true);
      if (shouldStandBy(oldValue) && !shouldStandBy(newValue)) {
        chrome.runtime.sendMessage({ target: 'offscreen', action: 'OFFSCREEN_RELEASE_STANDBY' }).catch(() => {});
      }
    }
    if (changes.jpSettings || changes.jpSavedWords) {
      chrome.storage.local.get(['jpSettings'], (res) => {
        const enabled = res && res.jpSettings ? res.jpSettings.enabled !== false : true;
        updateBadge(enabled);
      });
    }
  }
});

// Lắng nghe phím tắt toàn cục
chrome.commands.onCommand.addListener((command) => {
  chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
    if (!tabs || !tabs[0] || !tabs[0].id) return;
    const tabId = tabs[0].id;

    // Chrome commands can bypass DOM keyboard events, including remapped keys.
    if (command !== 'quick-search') {
      const state = await chrome.tabs.sendMessage(tabId, { action: 'GET_STATUS' }).catch(() => null);
      if (state?.quickSearchOpen) return;
    }

    if (command === 'toggle-hover') {
      chrome.storage.local.get(['jpSettings'], (res) => {
        const current = res && res.jpSettings ? res.jpSettings : DEFAULT_SETTINGS;
        const newEnabled = current.enabled === false ? true : false;
        const updated = { ...current, enabled: newEnabled };

        chrome.storage.local.set({ jpSettings: updated }, () => {
          updateBadge(newEnabled);
          chrome.tabs.sendMessage(tabId, { action: 'SET_STATE', enabled: newEnabled, showToggleToast: true }).catch(() => {});
        });
      });
    } else if (command === 'quick-search') {
      chrome.storage.local.get(['jpSettings'], (res) => {
        const s = res && res.jpSettings ? res.jpSettings : DEFAULT_SETTINGS;
        const isEnabled = s.enabled !== false;
        const allowWhenDisabled = s.allowQuickSearchWhenDisabled !== false;
        if (!isEnabled && !allowWhenDisabled) return; // Tiện ích đang TẮT và không bật chế độ mở độc lập
        chrome.tabs.sendMessage(tabId, {
          action: 'TOGGLE_QUICK_SEARCH',
          allowWhenDisabled
        }).catch(() => {});
      });
    } else if (command === 'toggle-live-caption') {
      if (liveCaptionState.active && liveCaptionState.tabId === tabId) {
        stopLiveCaption();
      } else {
        startLiveCaptionForTab(tabId).then((res) => {
          if (!res || !res.success) {
            chrome.tabs.sendMessage(tabId, {
              action: 'LIVE_CAPTION_ERROR',
              error: (res && res.error) || 'Không thể bật nhận diện âm thanh.'
            }).catch(() => {});
          }
        });
      }
    }
  });
});

chrome.tabs.onUpdated?.addListener((tabId, change, tab) => {
  if (tabId === liveCaptionState.tabId && liveCaptionState.timelineOnly && change.url &&
      !JPConstants.youtubeWatchId(change.url)) {
    if (liveCaptionState.autoDocument) releaseAutoDocument(liveCaptionState.autoDocument);
    else stopLiveCaption();
  }
  // Start reading the installed model while the page itself is loading.
  // This does not create a caption session or access media in the tab.
  if (!tab.active || (!change.url && change.status !== 'loading') ||
      !/^https:\/\/([a-z0-9-]+\.)*youtube\.com\/(?:watch|results)?(?:[?#]|$)/i.test(change.url || tab.url)) return;
  prepareLocalModels(false);
});

function shouldStandBy(config) {
  return config?.whisperStandby === true && config.whisperBrowserModel === 'sense-ja' &&
    JPConstants.autoYouTubeEnabled(config);
}

function prepareLocalModels(requireOptIn) {
  return changeCaptionSession(async () => {
    const { jpSettings } = await chrome.storage.local.get('jpSettings');
    if (liveCaptionState.active || !jpSettings || !JPConstants.autoYouTubeEnabled(jpSettings)) return;
    if (JPConstants.nativeCaption(jpSettings.whisperBrowserModel)) return;
    if (requireOptIn && !shouldStandBy(jpSettings)) return;
    const prepareTranslation = jpSettings.whisperShowTranslation !== false &&
      !['online', 'phrases'].includes(jpSettings.whisperBrowserTranslation);
    if (jpSettings.whisperBrowserModel !== 'sense-ja' &&
        (!prepareTranslation || !await globalThis.caches?.has('transformers-cache'))) return;
    await ensureOffscreenDocument();
    await chrome.runtime.sendMessage({
      target: 'offscreen', action: 'OFFSCREEN_PREPARE_YOUTUBE', prepareTranslation,
      extended: shouldStandBy(jpSettings),
      config: {
        whisperBrowserModel: jpSettings.whisperBrowserModel || 'tiny',
        whisperBrowserDevice: jpSettings.whisperBrowserDevice || 'auto',
        whisperDirection: jpSettings.whisperBrowserModel === 'sense-ja' ? 'ja-vi' : jpSettings.whisperDirection || 'ja-vi'
      }
    });
  }).catch(() => {}); // The regular startup path can retry.
}

chrome.tabs.onRemoved.addListener((tabId) => {
  if (liveCaptionState.active && liveCaptionState.tabId === tabId) {
    if (liveCaptionState.autoDocument) releaseAutoDocument(liveCaptionState.autoDocument);
    else stopLiveCaption();
  }
});

async function performGoogleTranslate(text, sl = 'ja', tl = 'vi') {
  const clean = String(text || '').trim();
  if (!clean) return { success: false, error: 'Empty query' };

  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=bd&dt=rm&q=${encodeURIComponent(clean)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return { success: true, data };
  } catch (err) {
    clearTimeout(timer);
    return { success: false, error: err.message };
  }
}

function extractGoogleTranslatePlainText(data) {
  if (!data || !Array.isArray(data[0])) return '';
  return data[0].map(item => (item && item[0]) || '').filter(Boolean).join('').trim();
}

function resolveLiveCaptionLanguages(text, detectedLanguage, directionSetting) {
  if (directionSetting === 'ja-vi') {
    return { sourceLang: 'ja', targetLang: 'vi' };
  }
  if (directionSetting === 'vi-ja') {
    return { sourceLang: 'vi', targetLang: 'ja' };
  }
  const det = String(detectedLanguage || '').toLowerCase();
  if (hasJapaneseCharacters(text) || det === 'ja' || det === 'japanese') {
    return { sourceLang: 'ja', targetLang: 'vi' };
  }
  if (hasVietnameseCharacters(text) || det === 'vi' || det === 'vietnamese') {
    return { sourceLang: 'vi', targetLang: 'ja' };
  }
  if (det && det !== 'ja' && det !== 'vi') {
    return { sourceLang: det, targetLang: 'vi' };
  }
  return { sourceLang: 'ja', targetLang: 'vi' };
}

// Only use a whole, unambiguous dictionary entry when the full translator
// is unavailable. Do not treat a bag of word glosses as a translation.
async function standaloneGloss(text) {
  const word = text.normalize('NFKC').replace(/[。.!！]+$/u, '');
  if (!lookupOffline || !/^[ァ-ヿー一-龯]{2,24}$/u.test(word)) return '';
  const rows = (await lookupOffline([word])).filter(row => row[0] === word);
  if (rows.length !== 1 || rows[0][3] !== 'n') return '';
  const glosses = JpLexicon.glosses(rows[0][2]);
  return glosses.length === 1 ? glosses[0] : '';
}

async function translateLiveCaptionText(text, sourceLang, targetLang, config = {}, live) {
  const clean = String(text || '').trim();
  if (!clean) return { translatedText: '', provider: '' };

  if (config.whisperPreset === 'browser' && config.whisperBrowserTranslation !== 'online') {
    const phrasesOnly = config.whisperBrowserTranslation === 'phrases';
    const native = globalThis.JPConstants?.nativeCaption?.(config.whisperBrowserModel);
    const engine = native ? 'native' : phrasesOnly ? 'phrases' : 'local';
    const cacheKey = `${engine}:${sourceLang}->${targetLang}:${clean}`;
    if (LIVE_TRANSLATION_CACHE.has(cacheKey)) return LIVE_TRANSLATION_CACHE.get(cacheKey);
    const session = liveCaptionState.startedAt;
    try {
      const jaVi = sourceLang === 'ja' && targetLang === 'vi';
      let phrase = jaVi && globalThis.translatePhrase?.(clean);
      if (!phrase && jaVi && lookupOffline && globalThis.translatePhrase?.nounQuestion && /は\s*(?:どこですか[。?？]?|[?？])$/u.test(clean)) {
        phrase = await globalThis.translatePhrase.nounQuestion(clean, standaloneGloss).catch(() => '');
      }
      if (phrase) {
        const out = { translatedText: phrase, provider: 'Mẫu câu' };
        setLiveTranslationCache(cacheKey, out);
        return out;
      }
      const result = await chrome.runtime.sendMessage({
        target: 'offscreen', action: 'OFFSCREEN_TRANSLATE',
        text: clean, sourceLang, targetLang, live, phrasesOnly
      });
      if (jaVi && (result?.error || result?.empty)) {
        const gloss = await standaloneGloss(clean);
        if (gloss) return { translatedText: gloss, provider: 'Từ điển' };
      }
      if (phrasesOnly && !result?.translatedText) {
        return { warning: 'Ngoài phạm vi mẫu câu. Chọn dịch tự động để dịch câu tự do.' };
      }
      if (result?.skipped) return result;
      if (result?.empty) return { warning: 'Bộ dịch không trả về nội dung cho câu này.' };
      if (result?.lineError) return { warning: 'Không dịch được câu này. Đang tiếp tục với câu sau.' };
      if (result?.translatedText && globalThis.ZynoAudioUtils?.isCaptionLoop(result.translatedText)) {
        return { warning: 'Bản dịch lặp bất thường. Hãy kiểm tra câu gốc.' };
      }
      if (result?.translatedText) {
        const out = { translatedText: result.translatedText, provider: result.provider };
        if (liveCaptionState.startedAt === session) setLiveTranslationCache(cacheKey, out);
        return out;
      }
      if (result?.error) {
        if (native) return { warning: 'Kiểm tra kết nối ZYNO Local.' };
        console.warn('M2M100', result.error);
        if (result.retryPending) return { warning: 'Tải gói dịch bị gián đoạn. Sẽ thử lại khi có lời thoại sau 15 giây và đã có mạng.' };
        if (/memory|allocation|quota|storage/i.test(result.error)) {
          return { warning: 'Thiếu bộ nhớ hoặc dung lượng cho gói dịch. Hãy giải phóng bộ nhớ hoặc chọn dịch trực tuyến.' };
        }
      }
    } catch (_) {}
    if (native) return { warning: 'Kiểm tra kết nối ZYNO Local.' };
    return { warning: 'Không nạp được gói dịch. Mở cài đặt phụ đề → Cài bộ dịch M2M100 rồi bật lại phụ đề.' };
  }

  const useAi = Boolean(config.whisperUseAiTranslation);
  const cacheKey = `${sourceLang}->${targetLang}:${useAi ? 'ai' : 'google'}:${clean}`;
  if (LIVE_TRANSLATION_CACHE.has(cacheKey)) {
    return LIVE_TRANSLATION_CACHE.get(cacheKey);
  }

  if (useAi && (sourceLang === 'ja' || sourceLang === 'vi')) {
    const aiRes = await performAiChatRequest({
      task: 'translate',
      text: clean,
      direction: sourceLang === 'vi' ? 'vi-ja' : 'ja-vi'
    });
    if (aiRes && aiRes.success && aiRes.result) {
      const out = {
        translatedText: aiRes.result.trim(),
        provider: aiRes.providerName || 'AI'
      };
      setLiveTranslationCache(cacheKey, out);
      return out;
    }
  }

  const gRes = await performGoogleTranslate(clean, sourceLang, targetLang);
  if (gRes && gRes.success && gRes.data) {
    const translatedText = extractGoogleTranslatePlainText(gRes.data);
    if (translatedText) {
      const out = { translatedText, provider: 'Google Translate' };
      setLiveTranslationCache(cacheKey, out);
      return out;
    }
  }

  return { translatedText: '', provider: '' };
}

// Lắng nghe yêu cầu từ Content Scripts & Popups
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target === 'offscreen') return false;
  if (msg.action === 'LOOKUP_JAVI' && lookupOffline && Array.isArray(msg.keys)) {
    const keys = msg.keys.slice(0, 1200).filter(k => typeof k === 'string' && k.length <= 72);
    lookupOffline(keys).then(sendResponse, () => sendResponse(null));
    return true;
  }
  if (msg.action === 'TRANSLATE_LOCAL_SENTENCE' && typeof msg.text === 'string' &&
      msg.text.length <= 4000 && ['ja-vi', 'vi-ja'].includes(msg.direction)) {
    ensureOffscreenDocument().then(() => chrome.runtime.sendMessage({
      target: 'offscreen', action: 'OFFSCREEN_LOCAL_SENTENCE', text: msg.text, direction: msg.direction
    })).then(sendResponse, () => sendResponse(null));
    return true;
  }
  // 1. Mở trang Flashcards & Sổ tay toàn màn hình
  if (msg.action === 'OPEN_FLASHCARDS') {
    chrome.tabs.create({ url: chrome.runtime.getURL('flashcards.html') });
    sendResponse({ success: true });
    return true;
  }

  // 2. AnkiConnect Proxy Request (vượt qua CORS và Mixed Content)
  if (msg.action === 'ANKI_PROXY_REQUEST') {
    const host = msg.host || 'http://127.0.0.1:8765';
    fetch(host, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg.payload)
    })
      .then(res => res.json())
      .then(data => {
        if (data.error) {
          sendResponse({ success: false, error: data.error });
        } else {
          sendResponse({ success: true, result: data.result });
        }
      })
      .catch(err => {
        sendResponse({ success: false, error: err.message });
      });
    return true; // Cho biết phản hồi bất đồng bộ
  }

  // 3. Tải SVG Nét viết Kanji (Vượt CSP trên ChatGPT, GitHub, X...)
  if (msg.action === 'FETCH_KANJI_SVG') {
    const hex = msg.hex;
    const cdnUrls = [
      `https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg/kanji/${hex}.svg`,
      `https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/${hex}.svg`
    ];

    (async () => {
      for (const url of cdnUrls) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          const res = await fetch(url, { signal: controller.signal });
          clearTimeout(timer);
          if (res.ok) {
            const svgText = await res.text();
            sendResponse({ success: true, svg: svgText });
            return;
          }
        } catch (_) {}
      }
      sendResponse({ success: false });
    })();
    return true;
  }

  // 4. Google Translate Proxy (Vượt CSP & CORS trên ChatGPT, YouTube, Facebook, Twitter...)
  if (msg.action === 'GOOGLE_TRANSLATE_API') {
    const text = (msg.text || '').trim();
    const sl = msg.sl || 'ja';
    const tl = msg.tl || 'vi';

    if (!text) {
      sendResponse({ success: false, error: 'Empty query' });
      return false;
    }

    performGoogleTranslate(text, sl, tl).then(sendResponse);
    return true;
  }

  // 5. Universal AI Chat Request Proxy (Hỗ trợ Gemini, OpenAI, Claude, DeepSeek, Groq, Custom API)
  // Xử lý vượt CORS và Content Security Policy trên mọi trang web
  if (msg.action === 'AI_CHAT_REQUEST') {
    performAiChatRequest(msg).then(sendResponse);
    return true;
  }

  // 6. Gửi báo cáo lỗi / góp ý tới Webhook ngoài (Discord, Slack, Formspree, Google Script)
  if (msg.action === 'SUBMIT_FEEDBACK_WEBHOOK') {
    (async () => {
      try {
        const targetUrl = (msg.url || '').trim();
        let parsed;
        try {
          parsed = new URL(targetUrl);
        } catch (_) {
          sendResponse({ success: false, error: 'Webhook URL không hợp lệ.' });
          return;
        }
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          sendResponse({ success: false, error: 'Chỉ hỗ trợ giao thức HTTP/HTTPS.' });
          return;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(parsed.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify(msg.payload || {}),
          signal: controller.signal
        });
        clearTimeout(timer);

        if (!res.ok) {
          sendResponse({ success: false, error: `Webhook trả về HTTP ${res.status}` });
          return;
        }
        sendResponse({ success: true });
      } catch (err) {
        sendResponse({ success: false, error: err.message || 'Lỗi kết nối tới Webhook.' });
      }
    })();
    return true;
  }

  // 7. Live Audio Video Subtitles (TabCapture + Local Whisper + Ja<->Vi Translation)
  if (msg.action === 'WHISPER_TEST_CONNECTION') {
    testLocalWhisperConnection(msg.config || {}).then(sendResponse);
    return true;
  }

  if (msg.action === 'LIVE_CAPTION_AUTO_START') {
    // sender.url can be the original document URL after YouTube's pushState.
    // Check the live tab URL here and again when the queued start runs.
    if (!sender.tab?.id || sender.frameId !== 0 || !sender.documentId || !msg.videoId ||
        JPConstants.youtubeWatchId(sender.tab.url) !== msg.videoId ||
        sender.origin !== new URL(sender.tab.url).origin) return false;
    startLiveCaptionForTab(sender.tab.id, {}, { documentId: sender.documentId, videoId: msg.videoId })
      .then(sendResponse, () => sendResponse({ success: false }));
    return true;
  }

  if (msg.action === 'LIVE_CAPTION_AUTO_LEAVE') {
    if (sender.tab?.id && sender.documentId) releaseAutoDocument(sender.documentId);
    return false;
  }

  if (msg.action === 'LIVE_CAPTION_GET_STATE') {
    // A new document after a reload may never have received the old player's
    // pagehide. Resume live capture until this page supplies its own cues.
    if (!liveCaptionState.autoDocument && liveCaptionState.timeline && sender.tab?.id === liveCaptionState.tabId &&
        sender.documentId !== liveCaptionState.timelineDocument) {
      liveCaptionState.timeline = false;
      liveCaptionState.scanning = liveCaptionState.prepared = false;
      chrome.runtime.sendMessage({ target: 'offscreen', action: 'OFFSCREEN_TIMELINE', active: false }).catch(() => {});
    }
    const state = getLiveCaptionSnapshot();
    const popup = sender.tab && sender.url === chrome.runtime.getURL('popup/popup.html');
    if (!popup && sender.tab && (sender.tab.id !== state.tabId ||
        (liveCaptionState.autoDocument && sender.documentId !== liveCaptionState.autoDocument))) state.active = false;
    sendResponse({ success: true, state });
    return false;
  }

  if (msg.action === 'LIVE_CAPTION_START') {
    (async () => {
      let targetTabId = msg.tabId || (sender && sender.tab && sender.tab.id);
      if (!targetTabId) {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        targetTabId = tabs && tabs[0] && tabs[0].id;
      }
      const res = await startLiveCaptionForTab(targetTabId, msg.config || {});
      sendResponse(res);
    })();
    return true;
  }

  if (msg.action === 'LIVE_CAPTION_STOP') {
    stopLiveCaption().then(sendResponse);
    return true;
  }

  if (['LIVE_CAPTION_TIMELINE', 'LIVE_CAPTION_CUE', 'LIVE_CAPTION_SCAN_PART'].includes(msg.action)) {
    const state = liveCaptionState;
    const cfg = state.config;
    if (!state.active || sender.tab?.id !== state.tabId || msg.session !== state.startedAt ||
        cfg?.whisperPreset !== 'browser') return false;
    if (state.autoDocument && state.autoDocument !== sender.documentId) return false;
    if (msg.action === 'LIVE_CAPTION_TIMELINE') {
      state.scanning = msg.active === true && msg.scanning === true;
      state.prepared = msg.active === true && msg.prepared === true;
      state.timeline = msg.active === true && (cfg.whisperUseTimeline !== false || state.scanning || state.prepared);
      state.timelineDocument = sender.documentId;
      state.invalidThrough = state.segmentSeq;
      state.lastError = '';
      chrome.runtime.sendMessage({
        target: 'offscreen', action: 'OFFSCREEN_TIMELINE', active: state.timeline, scanning: state.scanning
      }).then(sendResponse, () => sendResponse({ success: false }));
      return true;
    }
    if (!state.timeline || state.timelineDocument !== sender.documentId || state.paused) return false;
    if (msg.action === 'LIVE_CAPTION_SCAN_PART') {
      // Only the active video can send bounded PCM. The selected model,
      // never the page, decides between a worker and the loopback helper.
      if (msg.clean && !['native-ja', 'native-clean'].includes(cfg.whisperBrowserModel)) return false;
      if (!state.scanning || typeof msg.pcm !== 'string' || msg.pcm.length > 300000) return false;
      chrome.runtime.sendMessage({
        target: 'offscreen', action: 'OFFSCREEN_SCAN_PART', pcm: msg.pcm, clean: msg.clean === true, wasMusic: msg.wasMusic === true
      }).then(sendResponse, () => sendResponse({ error: 'Không liên lạc được với Whisper.' }));
      return true;
    }
    const source = msg.language;
    if ((!state.scanning && !state.prepared && cfg.whisperUseTimeline === false) || cfg.whisperShowTranslation === false ||
        !['ja', 'vi'].includes(source) || typeof msg.text !== 'string' || msg.text.length > 500 ||
        (cfg.whisperDirection !== 'auto' && !(cfg.whisperDirection || 'ja-vi').startsWith(source + '-'))) return false;
    translateLiveCaptionText(msg.text, source, source === 'ja' ? 'vi' : 'ja', cfg)
      .then(sendResponse, () => sendResponse({ skipped: true }));
    return true;
  }

  if (msg.action === 'LIVE_CAPTION_SET_PAUSED') {
    const nextPaused = Boolean(msg.paused);
    liveCaptionState.paused = nextPaused;
    if (nextPaused) liveCaptionState.invalidThrough = liveCaptionState.segmentSeq;
    chrome.runtime.sendMessage({
      target: 'offscreen',
      action: 'OFFSCREEN_SET_PAUSED',
      paused: nextPaused
    }).catch(() => {});
    broadcastLiveCaptionState();
    sendResponse({ success: true, state: getLiveCaptionSnapshot() });
    return false;
  }

  if (msg.action === 'LIVE_CAPTION_UPDATE_CONFIG') {
    const nextCfg = { ...(liveCaptionState.config || {}), ...(msg.config || {}) };
    if (liveCaptionState.autoDocument && !JPConstants.autoYouTubeEnabled(nextCfg)) {
      releaseAutoDocument(liveCaptionState.autoDocument).then(() => sendResponse({ success: true }));
      return true;
    }
    // Never redirect audio already captured in browser mode to a server.
    if (liveCaptionState.active) {
      for (const key of ['whisperPreset', 'whisperBrowserModel', 'whisperBrowserDevice', 'whisperEndpoint', 'whisperModel']) {
        nextCfg[key] = liveCaptionState.config[key];
      }
      if (japaneseOnly(nextCfg)) nextCfg.whisperDirection = 'ja-vi';
      if (nextCfg.whisperPreset === 'browser' && JPConstants.nativeCaption(nextCfg.whisperBrowserModel)) {
        nextCfg.whisperBrowserTranslation = 'local';
        nextCfg.whisperDirection = 'ja-vi';
      }
      if (['whisperDirection', 'whisperShowTranslation', 'whisperBrowserTranslation'].some(
        key => nextCfg[key] !== liveCaptionState.config[key])) {
        liveCaptionState.invalidThrough = liveCaptionState.segmentSeq;
        liveCaptionState.lastError = '';
        liveCaptionState.translationStatus = '';
      }
    }
    liveCaptionState.config = nextCfg;
    if (liveCaptionState.active) {
      chrome.runtime.sendMessage({
        target: 'offscreen',
        action: 'OFFSCREEN_UPDATE_CONFIG',
        config: nextCfg
      }).catch(() => {});
      broadcastLiveCaptionState();
    }
    sendResponse({ success: true, state: getLiveCaptionSnapshot() });
    return false;
  }

  if (msg.action === 'OFFSCREEN_AUDIO_LEVEL') {
    if (liveCaptionState.active && liveCaptionState.tabId) {
      chrome.tabs.sendMessage(liveCaptionState.tabId, {
        action: 'LIVE_CAPTION_AUDIO_LEVEL',
        level: msg.level,
        isSpeaking: msg.isSpeaking
      }).catch(() => {});
    }
    return false;
  }

  if (msg.action === 'OFFSCREEN_TRANSLATION_STATUS') {
    if (liveCaptionState.active && liveCaptionState.translationStatus !== msg.status) {
      liveCaptionState.translationStatus = msg.status;
      broadcastLiveCaptionState();
    }
    return false;
  }

  if (msg.action === 'OFFSCREEN_MODEL_STATUS') {
    if (liveCaptionState.active && liveCaptionState.config?.whisperPreset === 'browser') {
      liveCaptionState.modelStatus = msg.status;
      broadcastLiveCaptionState();
    }
    return false;
  }

  if (msg.action === 'OFFSCREEN_CAPTURE_ERROR') {
    if (msg.fatal) {
      stopLiveCaption(msg.error);
      return false;
    }
    liveCaptionState.lastError = msg.error || 'Lỗi Whisper cục bộ.';
    if (liveCaptionState.tabId) {
      chrome.tabs.sendMessage(liveCaptionState.tabId, {
        action: 'LIVE_CAPTION_ERROR',
        error: liveCaptionState.lastError
      }).catch(() => {});
    }
    chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_STATUS_BROADCAST', state: getLiveCaptionSnapshot() }).catch(() => {});
    return false;
  }

  if (msg.action === 'OFFSCREEN_STREAM_ENDED') {
    stopLiveCaption();
    return false;
  }

  if (msg.action === 'OFFSCREEN_TRANSLATION_PARTIAL') {
    const state = liveCaptionState;
    if (state.active && !state.paused && !state.timeline && state.startedAt === msg.session &&
        msg.id === state.segmentSeq && msg.id > state.invalidThrough && state.config.whisperShowTranslation !== false) {
      chrome.tabs.sendMessage(state.tabId, {
        action: 'LIVE_CAPTION_PARTIAL', session: msg.session, id: msg.id, text: msg.text
      }).catch(() => {});
    }
    return false;
  }

  if (msg.action === 'OFFSCREEN_TRANSCRIPTION_RESULT') {
    if (!liveCaptionState.active || !liveCaptionState.tabId || liveCaptionState.paused || liveCaptionState.timeline) return false;
    (async () => {
      const targetTabId = liveCaptionState.tabId;
      const cfg = liveCaptionState.config || {};
      const session = liveCaptionState.startedAt;
      const seq = ++liveCaptionState.segmentSeq;
      const cleanText = String(msg.text || '').trim();
      if (!cleanText || globalThis.ZynoAudioUtils?.isCaptionLoop(cleanText)) return;

      const { sourceLang, targetLang } = resolveLiveCaptionLanguages(
        cleanText,
        msg.detectedLanguage,
        cfg.whisperDirection || 'ja-vi'
      );

      let translatedText = '';
      let translationProvider = '';
      let warning = '';
      const preview = cfg.whisperShowTranslation !== false;
      const baseSegment = {
        id: seq,
        session,
        sourceText: cleanText,
        sourceLang,
        targetLang,
        direction: `${sourceLang}-${targetLang}`,
        detectedLanguage: msg.detectedLanguage || '',
        recoveredBy: msg.recoveredBy,
        durationMs: msg.durationMs || 0,
        latencyMs: msg.latencyMs || 0,
        speechEndedAt: msg.speechEndedAt,
        queueMs: msg.queueMs || 0,
        capturedAt: msg.capturedAt || Date.now()
      };
      const translationStart = Date.now();
      if (preview) {
        chrome.tabs.sendMessage(targetTabId, {
          action: 'LIVE_CAPTION_SUBTITLE',
          segment: {
            ...baseSegment, pending: true,
            japaneseText: sourceLang === 'ja' ? cleanText : '',
            vietnameseText: sourceLang === 'vi' ? cleanText : ''
          }
        }).catch(() => {});
      }
      if (cfg.whisperShowTranslation !== false) {
        const tr = await translateLiveCaptionText(cleanText, sourceLang, targetLang, cfg, { session, id: seq });
        if (tr.skipped) return;
        translatedText = tr.translatedText || '';
        translationProvider = tr.provider || '';
        warning = tr.warning || '';
      }

      if (!liveCaptionState.active || liveCaptionState.paused || liveCaptionState.tabId !== targetTabId ||
          liveCaptionState.startedAt !== session || seq <= liveCaptionState.invalidThrough) return;
      // A cache hit can finish before a previous inference. Keep the older
      // translation for history without changing the current line or warning.
      if (seq === liveCaptionState.segmentSeq && liveCaptionState.lastError !== warning) {
        liveCaptionState.lastError = warning;
        broadcastLiveCaptionState();
      }

      const segment = {
        ...baseSegment,
        update: preview,
        translationMs: preview ? Date.now() - translationStart : 0,
        warning,
        translatedText,
        japaneseText: sourceLang === 'ja' ? cleanText : (targetLang === 'ja' ? translatedText : ''),
        vietnameseText: sourceLang === 'vi' ? cleanText : (targetLang === 'vi' ? translatedText : ''),
        translationProvider
      };

      chrome.tabs.sendMessage(targetTabId, {
        action: 'LIVE_CAPTION_SUBTITLE',
        segment
      }).catch(() => {});
    })();
    return false;
  }
});

// Helpers chuẩn hóa & tự phục hồi mô hình Google Gemini qua ModelService.ListModels
const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';
const DEPRECATED_GEMINI_MODEL_MAP = {
  'gemini-1.5-flash': DEFAULT_GEMINI_MODEL,
  'gemini-1.5-flash-001': DEFAULT_GEMINI_MODEL,
  'gemini-1.5-flash-002': DEFAULT_GEMINI_MODEL,
  'gemini-1.5-flash-latest': DEFAULT_GEMINI_MODEL,
  'gemini-1.5-flash-8b': 'gemini-2.5-flash-lite',
  'gemini-1.5-pro': 'gemini-2.5-pro',
  'gemini-1.5-pro-001': 'gemini-2.5-pro',
  'gemini-1.5-pro-002': 'gemini-2.5-pro',
  'gemini-1.5-pro-latest': 'gemini-pro-latest',
  'gemini-1.0-pro': 'gemini-pro-latest',
  'gemini-pro': 'gemini-pro-latest'
};

function normalizeGeminiModelId(rawModel) {
  const clean = String(rawModel || '').trim().replace(/^models\//i, '');
  if (!clean) return DEFAULT_GEMINI_MODEL;
  return DEPRECATED_GEMINI_MODEL_MAP[clean.toLowerCase()] || clean;
}

function isGeminiModelNotFoundError(status, errMsg) {
  return status === 404 || /not found|not supported for generateContent|ListModels/i.test(String(errMsg || ''));
}

function scoreGeminiModel(id, requestedModel = '') {
  const lower = id.toLowerCase();
  const wantsPro = /\bpro\b|-pro/i.test(requestedModel);
  const wantsLite = /lite/i.test(requestedModel);
  const verMatch = lower.match(/^gemini-(\d+(?:\.\d+)?)/);
  const verScore = verMatch ? Math.round(parseFloat(verMatch[1]) * 100) : 0;
  const isExp = /-(exp|experimental|preview|thinking)/.test(lower);

  if (wantsPro) {
    if (lower === 'gemini-pro-latest') return 2000;
    if (lower.includes('-pro') && !isExp) return 1500 + verScore;
  } else if (wantsLite) {
    if (lower === 'gemini-flash-lite-latest') return 2000;
    if (lower.includes('flash-lite') && !isExp) return 1500 + verScore;
  } else {
    if (lower === 'gemini-flash-latest') return 2000;
    if (lower.includes('flash') && !lower.includes('lite') && !isExp) return 1500 + verScore;
  }

  if (lower.includes('flash-lite') && !isExp) return 1200 + verScore;
  if (lower.includes('flash') && !isExp) return 1100 + verScore;
  if (lower.includes('pro') && !isExp) return 900 + verScore;
  if (lower.includes('flash')) return 700 + verScore;
  return 500 + verScore;
}

async function fetchAvailableGeminiModels(apiKey, requestedModel = '') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`;
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    const rawModels = Array.isArray(data?.models) ? data.models : [];

    const textModels = rawModels
      .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map(m => ({
        id: String(m.name || '').replace(/^models\//i, ''),
        displayName: m.displayName || ''
      }))
      .filter(m => m.id && !/embedding|imagen|veo|aqa|tts|audio|live|robotics|computer-use|image|banana|gemma/i.test(m.id));

    textModels.sort((a, b) => scoreGeminiModel(b.id, requestedModel) - scoreGeminiModel(a.id, requestedModel));
    return textModels;
  } catch (_) {
    clearTimeout(timer);
    return [];
  }
}

async function callGeminiGenerateContent(apiKey, targetModel, fullText, maxOutputTokens) {
  const cleanModel = String(targetModel || DEFAULT_GEMINI_MODEL).replace(/^models\//i, '');
  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: fullText }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens
        }
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        ok: false,
        status: res.status,
        errMsg: errData?.error?.message || `HTTP ${res.status}`,
        model: cleanModel
      };
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map(p => p?.text || '')
      .join('')
      .trim() || '';
    return { ok: true, status: res.status, text, model: cleanModel };
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

async function performAiChatRequest(msg = {}) {
  let providerName = 'AI API';
  let targetEndpoint = '';
  try {
    const settingsRes = await new Promise(r => chrome.storage.local.get(['jpSettings'], r));
    const currentSettings = settingsRes?.jpSettings || DEFAULT_SETTINGS;

    const provider = (msg.provider || currentSettings.aiProvider || (currentSettings.translationEngine === 'gemini' ? 'gemini' : 'gemini')).toLowerCase();
    const apiKey = (msg.apiKey !== undefined ? msg.apiKey : (currentSettings.aiApiKey || currentSettings.geminiApiKey || '')).trim();
    let model = (msg.model || currentSettings.aiModel || '').trim();
    const customEndpoint = (msg.customEndpoint !== undefined ? msg.customEndpoint : (currentSettings.aiCustomEndpoint || '')).trim();
    const task = msg.task || 'translate';
    const text = (msg.text || '').trim();
    const direction = msg.direction || 'auto';

    if (!model) {
      if (provider === 'gemini') model = DEFAULT_GEMINI_MODEL;
      else if (provider === 'openai') model = 'gpt-4o-mini';
      else if (provider === 'claude') model = 'claude-3-5-haiku-20241022';
      else if (provider === 'deepseek') model = 'deepseek-chat';
      else if (provider === 'groq') model = 'llama-3.3-70b-versatile';
      else model = 'qwen2.5:7b';
    }

    const isLocalHost = provider === 'custom' && (customEndpoint.includes('localhost') || customEndpoint.includes('127.0.0.1'));
    if (!apiKey && !isLocalHost) {
      return {
        success: false,
        error: `Chưa cấu hình API Key cho ${provider.toUpperCase()}. Vui lòng vào Cài đặt để nhập key.`
      };
    }

    let systemPrompt = '';
    let userPrompt = '';

    if (task === 'test_connection') {
      systemPrompt = 'You are an AI assistant in ZYNO Nihon Chrome Extension.';
      userPrompt = 'Respond with "OK: Connection successful" in 6 words or less.';
    } else if (task === 'translate') {
      const isVi = direction === 'vi-ja' || (direction !== 'ja-vi' && hasVietnameseCharacters(text));
      systemPrompt = 'Bạn là chuyên gia dịch thuật Nhật - Việt xuất sắc, am hiểu sâu sắc văn hóa Nhật, sắc thái trợ từ và kính ngữ (Sonkeigo, Kenjougo, Teineigo).';
      userPrompt = isVi
        ? `Hãy dịch chính xác câu/đoạn tiếng Việt sau sang tiếng Nhật tự nhiên, chuẩn xác và đúng ngữ cảnh nhất. Chỉ trả về duy nhất nội dung câu dịch tiếng Nhật, không kèm giải thích hay thêm dấu ngoặc kép:\n\n${text}`
        : `Hãy dịch chính xác câu tiếng Nhật sau sang tiếng Việt tự nhiên và chuẩn nghĩa nhất (chú ý số đếm, lượng từ, Hiragana/Katakana và kính ngữ). Chỉ trả về duy nhất nội dung câu dịch tiếng Việt, không kèm giải thích hay thêm dấu ngoặc kép:\n\n${text}`;
    } else if (task === 'grammar') {
      systemPrompt = 'Bạn là giảng viên chuyên ngữ tiếng Nhật và chuyên gia luyện thi JLPT hàng đầu.';
      userPrompt = `Hãy phân tích chi tiết ngữ pháp, cấu trúc và sắc thái cho câu tiếng Nhật sau:\n"${text}"\n\nĐịnh dạng trả về rõ ràng bằng tiếng Việt theo các phần sau:\n1. 🎯 Dịch nghĩa hoàn chỉnh\n2. 🧩 Bóc tách thành phần & Trợ từ (Chủ ngữ, Vị ngữ, phân tích vai trò từng trợ từ は, が, を, に, で, と, も...)\n3. 📚 Điểm ngữ pháp JLPT trọng tâm (Nêu tên mẫu ngữ pháp, cấp độ JLPT nếu có, và thể chia của động từ/tính từ)\n4. 💡 Sắc thái văn phong (Lịch sự Desu/Masu, thân mật Tameguchi, hay kính ngữ...)`;
    } else if (task === 'explain_word') {
      systemPrompt = 'Bạn là từ điển sống tiếng Nhật chuyên sâu JLPT.';
      userPrompt = `Hãy giải thích chi tiết từ vựng/cụm từ tiếng Nhật sau: "${text}"\n\nĐịnh dạng trả về súc tích bằng tiếng Việt:\n1. 🎌 Cách đọc (Hiragana/Katakana) & Âm Hán-Việt & Cấp độ JLPT (nếu có)\n2. 💡 Ý nghĩa chính xác & Sắc thái sử dụng (Khi nào nên dùng, từ đồng nghĩa hoặc phân biệt nếu có)\n3. 🔗 Cụm từ thông dụng đi kèm (Collocations)\n4. 📝 2 câu ví dụ thực tế kèm cách đọc Hiragana và dịch tiếng Việt`;
    } else if (task === 'proofread') {
      systemPrompt = 'Bạn là chuyên gia hiệu đính tiếng Nhật bản xứ.';
      userPrompt = `Hãy kiểm tra, sửa lỗi ngữ pháp, trợ từ và tối ưu hóa câu tiếng Nhật sau để tự nhiên nhất như người Nhật bản xứ:\n"${text}"\n\nĐịnh dạng trả về:\n1. ✅ Câu chuẩn tự nhiên\n2. 🔍 Nhận xét & Sửa lỗi cụ thể\n3. 💡 Cách diễn đạt thay thế (Lịch sự hoặc Thân mật)`;
    } else {
      systemPrompt = msg.systemPrompt || 'Bạn là trợ lý AI học tiếng Nhật thông minh.';
      userPrompt = msg.prompt || text;
    }

    let resultText = '';
    providerName = provider;
    let availableModels = null;

    if (provider === 'gemini') {
      providerName = 'Google Gemini';
      targetEndpoint = 'https://generativelanguage.googleapis.com';
      const requestedRawModel = model;
      model = normalizeGeminiModelId(model);
      const wasDeprecatedNormalized = model !== requestedRawModel.replace(/^models\//i, '');
      const fullText = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;
      const maxTokens = task === 'test_connection' ? 512 : (task === 'translate' ? 1024 : 2048);

      let geminiRes = await callGeminiGenerateContent(apiKey, model, fullText, maxTokens);
      let resolvedViaFallback = false;

      if (!geminiRes.ok && isGeminiModelNotFoundError(geminiRes.status, geminiRes.errMsg)) {
        availableModels = await fetchAvailableGeminiModels(apiKey, requestedRawModel);
        for (const candidate of availableModels.slice(0, 4)) {
          if (candidate.id === model) continue;
          const retryRes = await callGeminiGenerateContent(apiKey, candidate.id, fullText, maxTokens);
          if (retryRes.ok && retryRes.text) {
            geminiRes = retryRes;
            model = retryRes.model;
            resolvedViaFallback = true;
            break;
          }
        }
      } else if (task === 'test_connection' && geminiRes.ok) {
        availableModels = await fetchAvailableGeminiModels(apiKey, model);
      }

      if (!geminiRes.ok) {
        throw new Error(`Gemini: ${geminiRes.errMsg}`);
      }
      resultText = geminiRes.text;

      if (
        (wasDeprecatedNormalized || resolvedViaFallback) &&
        currentSettings &&
        currentSettings.aiModel !== model
      ) {
        chrome.storage.local.set({ jpSettings: { ...currentSettings, aiModel: model } }, () => {});
      }
    } else if (provider === 'claude') {
      providerName = 'Anthropic Claude';
      targetEndpoint = 'https://api.anthropic.com/v1/messages';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({
          model: model,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
          max_tokens: task === 'translate' ? 400 : 1200,
          temperature: 0.2
        }),
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg = errData?.error?.message || `HTTP ${res.status}`;
        throw new Error(`Claude: ${errMsg}`);
      }
      const data = await res.json();
      resultText = data?.content?.[0]?.text?.trim() || '';
    } else {
      let endpoint = '';
      if (provider === 'openai') {
        providerName = 'OpenAI';
        endpoint = 'https://api.openai.com/v1/chat/completions';
      } else if (provider === 'deepseek') {
        providerName = 'DeepSeek';
        endpoint = 'https://api.deepseek.com/chat/completions';
      } else if (provider === 'groq') {
        providerName = 'Groq';
        endpoint = 'https://api.groq.com/openai/v1/chat/completions';
      } else {
        providerName = 'Custom AI';
        endpoint = customEndpoint || 'https://openrouter.ai/api/v1/chat/completions';
        if (endpoint.endsWith('/')) endpoint = endpoint.slice(0, -1);
        if (!endpoint.endsWith('/chat/completions')) {
          endpoint += endpoint.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions';
        }
      }
      targetEndpoint = endpoint;

      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
      if (endpoint.includes('openrouter.ai')) {
        headers['HTTP-Referer'] = 'https://zyno.top/products/zyno-nihon';
        headers['X-Title'] = 'ZYNO Nihon';
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          model: model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: 0.2,
          max_tokens: task === 'translate' ? 400 : 1200
        }),
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg = errData?.error?.message || errData?.message || `HTTP ${res.status}`;
        throw new Error(`${providerName}: ${errMsg}`);
      }
      const data = await res.json();
      resultText = data?.choices?.[0]?.message?.content?.trim() || data?.response?.trim() || '';
    }

    if (!resultText) {
      throw new Error('Mô hình AI không trả về phản hồi hoặc nội dung rỗng.');
    }

    return {
      success: true,
      result: resultText,
      provider: provider,
      providerName: providerName,
      model: model,
      task: task,
      ...(Array.isArray(availableModels) && availableModels.length > 0 ? { availableModels } : {})
    };
  } catch (err) {
    const rawMsg = String((err && err.message) || '');
    if (/Failed to fetch|NetworkError|ECONNREFUSED/i.test(rawMsg)) {
      const targetLabel = targetEndpoint ? `${providerName} (${targetEndpoint})` : (providerName || 'AI API');
      return {
        success: false,
        error: `Không kết nối được tới ${targetLabel}. Hãy kiểm tra kết nối mạng, URL endpoint hoặc server AI cục bộ.`
      };
    }
    return {
      success: false,
      error: rawMsg || 'Lỗi không xác định khi kết nối với AI API.'
    };
  }
}
