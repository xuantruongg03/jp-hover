/**
 * ZYNO Nihon v2.0.0
 * Part of the ZYNO Digital Product Ecosystem (https://zyno.top)
 * Centralized Settings, Constants, Storage Keys & Configuration
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        const exp = factory();
        root.ZynoNihonConstants = exp;
        root.JPConstants = exp;
        root.JP_STORAGE_KEYS = exp.STORAGE_KEYS;
        root.JP_DEFAULT_SETTINGS = exp.DEFAULT_SETTINGS;
        root.JP_CONFIG = exp.CONFIG;
        root.OFFICIAL_DOMAINS = exp.OFFICIAL_DOMAINS;
        root.isOfficialDomain = exp.isOfficialDomain;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const OFFICIAL_DOMAINS = [
        'zyno.top'
    ];

    function isOfficialDomain(urlOrHost) {
        if (!urlOrHost) return false;
        try {
            let host = urlOrHost;
            if (host.includes('://')) {
                host = new URL(host).hostname;
            } else {
                host = host.split('/')[0].split(':')[0];
            }
            host = host.toLowerCase().replace(/^www\./i, '');
            return OFFICIAL_DOMAINS.some(d => host === d || host.endsWith('.' + d));
        } catch (e) {
            return false;
        }
    }

    const STORAGE_KEYS = {
        SETTINGS: 'jpSettings',
        FLASHCARDS: 'jpFlashcards',
        DECKS: 'jpDecks',
        STUDY_STATS: 'jpStudyStats',
        HISTORY: 'jpHistory'
    };

    const CONFIG = {
        APP_NAME: 'ZYNO Nihon',
        APP_VERSION: '2.0.0',
        ECOSYSTEM_URL: 'https://zyno.top/products/zyno-nihon',
        DEFAULT_ANKI_HOST: 'http://127.0.0.1:8765',
        DEFAULT_ANKI_DECK: 'JP Hover Notebook',
        DEFAULT_ANKI_MODEL: 'Basic',
        DEFAULT_SPEECH_RATE: 0.95,
        DEFAULT_SPEECH_PITCH: 1.0,
        DEFAULT_AI_PROVIDER: 'gemini',
        DEFAULT_AI_MODEL: 'gemini-flash-latest',
        DEFAULT_WHISPER_PRESET: 'browser',
        DEFAULT_WHISPER_ENDPOINT: 'http://127.0.0.1:8000/v1/audio/transcriptions',
        DEFAULT_WHISPER_MODEL: 'Systran/faster-whisper-small',
        DEFAULT_DECKS: ['Mặc định', 'Từ vựng JLPT', 'IT & Công nghệ', 'Đời sống & Manga']
    };

    const DEFAULT_SETTINGS = {
        enabled: true,
        allowQuickSearchWhenDisabled: true,
        activationMode: 'always', // 'always' | 'shift' | 'alt'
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
        speechRate: CONFIG.DEFAULT_SPEECH_RATE,
        speechPitch: CONFIG.DEFAULT_SPEECH_PITCH,
        voiceUri: '',
        translationEngine: 'google',
        geminiApiKey: '',

        // === AI Engine ===
        aiProvider: CONFIG.DEFAULT_AI_PROVIDER,
        aiApiKey: '',
        aiModel: CONFIG.DEFAULT_AI_MODEL,
        aiCustomEndpoint: '',
        aiEnableSentenceTranslate: true,
        aiEnableGrammarAnalysis: true,
        aiEnableWordExplain: true,

        // === AnkiConnect Settings ===
        ankiEnabled: true,
        ankiHost: CONFIG.DEFAULT_ANKI_HOST,
        ankiDeckName: CONFIG.DEFAULT_ANKI_DECK,
        ankiModelName: CONFIG.DEFAULT_ANKI_MODEL,

        // === Video Subtitle Hover Settings ===
        enableSubtitleHover: true,
        autoPauseVideoOnHover: false,

        // === Live Audio Recognition (Local Whisper + TabCapture) ===
        whisperPreset: CONFIG.DEFAULT_WHISPER_PRESET,
        whisperBrowserModel: 'tiny',
        whisperBrowserDevice: 'auto',
        whisperBrowserTranslation: 'local',
        whisperUseTimeline: true,
        whisperAutoYouTube: true,
        whisperStandby: false,
        whisperYouTubeTranslation: false,
        whisperPreloadTranslation: false,
        whisperEndpoint: CONFIG.DEFAULT_WHISPER_ENDPOINT,
        whisperModel: CONFIG.DEFAULT_WHISPER_MODEL,
        whisperDirection: 'ja-vi', // 'ja-vi' | 'vi-ja' | 'auto'
        whisperShowTranslation: true,
        whisperShowFurigana: true,
        whisperShowRomaji: false,
        whisperUseAiTranslation: false,
        whisperSilenceThreshold: 0.012,
        whisperMaxChunkSec: 5.0,

        // === Feedback / Báo lỗi ===
        feedbackWebhookUrl: '',

        // === SRS & Decks ===
        activeDeck: 'Mặc định',
        decks: [...CONFIG.DEFAULT_DECKS]
    };

    function nativeCaption(model) {
        return model === 'native-ja' || model === 'native-clean' || model === 'native-raw';
    }

    // Automatic sessions must never send a video's audio or text to a remote service.
    function autoYouTubeEnabled(settings = {}) {
        return settings.enabled !== false && settings.whisperUseTimeline !== false &&
            settings.whisperAutoYouTube !== false && (settings.whisperPreset || 'browser') === 'browser' &&
            ['local', 'phrases'].includes(settings.whisperBrowserTranslation || 'local');
    }

    function youtubeWatchId(url) {
        try {
            const page = new URL(url);
            if (page.protocol === 'https:' && /(^|\.)youtube\.com$/.test(page.hostname) && page.pathname === '/watch') {
                return page.searchParams.get('v') || '';
            }
        } catch (_) {}
        return '';
    }

    return {
        nativeCaption,
        autoYouTubeEnabled,
        youtubeWatchId,
        OFFICIAL_DOMAINS,
        isOfficialDomain,
        STORAGE_KEYS,
        CONFIG,
        DEFAULT_SETTINGS
    };
});
