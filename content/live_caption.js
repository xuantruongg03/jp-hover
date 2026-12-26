/**
 * Interactive Video Live Caption Overlay (Local Whisper + Bidirectional Ja <-> Vi + Vocabulary/Sentence Study)
 * Renders inside an isolated open Shadow DOM mounted cleanly on document.fullscreenElement || document.body.
 */
(function () {
  'use strict';

  if (typeof window !== 'undefined' && window.__ZYNO_LIVE_CAPTION_INJECTED__) return;
  if (typeof window !== 'undefined') window.__ZYNO_LIVE_CAPTION_INJECTED__ = true;

  class LiveCaptionOverlay {
    constructor() {
      this.host = null;
      this.shadow = null;
      this.wrapper = null;
      this.statusDot = null;
      this.statusLabel = null;
      this.vuBars = [];
      this.primaryBox = null;
      this.secondaryBox = null;
      this.metaLine = null;
      this.errorBanner = null;
      this.historyDrawer = null;
      this.historyListEl = null;

      this.isActive = false;
      this.isPaused = false;
      this.showHistory = false;
      this.autoPauseOnHover = false;
      this.wasPausedByHover = false;
      this.hoveredVideo = null;

      this.config = {
        whisperDirection: 'ja-vi',
        whisperShowTranslation: true,
        whisperShowFurigana: true,
        whisperShowRomaji: false
      };

      this.currentSegment = null;
      this.history = [];
      this.maxHistory = 40;
      this.positions = new WeakMap(); // Fractions of the space available inside each player.
      this.anchorFrame = null;
      this.anchorTimer = null;
      this.timeline = new CaptionTimeline(this);
      this.drag = null;

      this.youtube = typeof location !== 'undefined' && /(^|\.)youtube\.com$/.test(location.hostname);
      if (this.youtube && typeof YouTubeCaptions !== 'undefined') {
        this.youtubeCaptions = new YouTubeCaptions(() => this.scheduleYouTube());
      }
      this.loadSettings();
      this.initListeners();
    }

    escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    hasJapanese(text) {
      return /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/.test(String(text || ''));
    }

    hasKanji(text) {
      return /[\u4E00-\u9FAF]/.test(String(text || ''));
    }

    loadSettings() {
      const apply = (s) => {
        if (!s || typeof s !== 'object') return;
        if (this.youtube) {
          const enabled = JPConstants.autoYouTubeEnabled(s);
          if (enabled && !this.autoEnabled) this.dismissedVideo = null;
          this.autoEnabled = enabled;
          if (!enabled && !this.isActive) this.youtubeCaptions?.reset();
          if (enabled) this.scheduleYouTube();
        }
        this.autoPauseOnHover = s.autoPauseVideoOnHover === true;
        this.config = {
          ...this.config,
          whisperYouTubeTranslation: s.whisperYouTubeTranslation === true,
          whisperDirection: s.whisperDirection || this.config.whisperDirection,
          whisperShowTranslation: s.whisperShowTranslation !== false,
          whisperShowFurigana: s.whisperShowFurigana !== false,
          whisperShowRomaji: s.whisperShowRomaji === true
        };
        this.syncControlsUI();
      };

      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['jpSettings'], (res) => {
          apply(res?.jpSettings || {});
        });
        if (chrome.storage.onChanged) {
          chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes.jpSettings && changes.jpSettings.newValue) {
              apply(changes.jpSettings.newValue);
              if (this.currentSegment) this.renderSegment(this.currentSegment, false);
            }
          });
        }
      }
    }

    persistConfigPatch(patch) {
      this.config = { ...this.config, ...patch };
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['jpSettings'], (res) => {
          const prev = (res && res.jpSettings) || {};
          chrome.storage.local.set({ jpSettings: { ...prev, ...patch } }, () => {});
        });
      }
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({
          action: 'LIVE_CAPTION_UPDATE_CONFIG',
          config: patch
        }).catch(() => {});
      }
      this.syncControlsUI();
      if (this.currentSegment) this.renderSegment(this.currentSegment, false);
      if (this.showHistory) this.renderHistoryList();
    }

    // No tab capture or synthetic clicks. Only request a session if this
    // document can already supply timed subtitles or a playable audio packet.
    youtubeSource(direction = this.config.whisperDirection) {
      if (!this.youtube || document.hidden || !JPConstants.youtubeWatchId(location.href)) return null;
      const video = this.findActiveVideo();
      if (!video?.closest('#movie_player') || !AudioTranscriptScan.eligible(video) ||
          video.ended || video.seeking || video.duration - video.currentTime < 1) return null;
      const track = Array.from(video.textTracks).some(t => {
        const lang = t.language.split('-')[0];
        return ['captions', 'subtitles'].includes(t.kind) && ['ja', 'vi'].includes(lang) &&
          (direction === 'auto' || direction.startsWith(lang + '-')) && (t.cues?.length || t.mode === 'disabled');
      });
      if (track || document.querySelector('transcript-segment-view-model, ytd-transcript-segment-renderer')) return video;
      if (this.youtubeCaptions?.get(video, direction, this.config.whisperShowTranslation !== false,
          this.config.whisperYouTubeTranslation)) return video;
      const packet = AudioTranscriptScan.packet(video, video.currentTime);
      return packet && packet.start <= video.currentTime + 0.05 && video.currentTime - packet.start < 11 ? video : null;
    }

    scheduleYouTube() {
      if (this.youtubeQueued || document.hidden) return;
      this.youtubeQueued = true;
      queueMicrotask(() => {
        this.youtubeQueued = false;
        const id = JPConstants.youtubeWatchId(location.href);
        if (this.lastVideo !== id) {
          this.lastVideo = id;
          this.youtubeCaptions?.reset();
          this.dismissedVideo = null;
        }
        if (!id) {
          if (this.timelineOnly) this.leaveYouTube();
          return;
        }
        if (this.isActive) {
          this.timeline.sync(this.findActiveVideo());
          return;
        }
        if (!this.autoEnabled || this.dismissedVideo === id || this.startingAuto ||
            !chrome.runtime?.id || !this.youtubeSource()) return;
        this.startingAuto = true;
        chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_AUTO_START', videoId: id })
          .then(response => {
            if (!response?.success) this.dismissedVideo = id;
            else if (!JPConstants.youtubeWatchId(location.href)) this.leaveYouTube();
          }).catch(() => { this.dismissedVideo = id; })
          .finally(() => { this.startingAuto = false; });
      });
    }

    leaveYouTube() {
      chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_AUTO_LEAVE' }).catch(() => {});
    }

    findActiveVideo() {
      if (typeof document === 'undefined') return null;
      const fullscreen = document.fullscreenElement || document.webkitFullscreenElement;
      if (fullscreen?.tagName === 'VIDEO') return fullscreen;
      let best = null;
      let bestScore = 0;
      for (const video of (fullscreen || document).querySelectorAll('video')) {
        const rect = this.visibleBounds(video);
        if (rect.width < 240 || rect.height < 135) continue;
        const style = getComputedStyle(video);
        if (style.visibility === 'hidden' || style.opacity === '0') continue;
        // Ignore off-screen players and prefer the main playing video to previews.
        const score = rect.width * rect.height * (video.paused || video.ended ? 1 : 2);
        if (score > bestScore) {
          best = video;
          bestScore = score;
        }
      }
      return best;
    }

    visibleBounds(video) {
      const rect = video?.getBoundingClientRect();
      const left = Math.max(0, rect?.left ?? 0);
      const top = Math.max(0, rect?.top ?? 0);
      const right = Math.min(window.innerWidth, rect?.right ?? window.innerWidth);
      const bottom = Math.min(window.innerHeight, rect?.bottom ?? window.innerHeight);
      return { left, top, width: right - left, height: bottom - top };
    }

    getMountParent() {
      return document.fullscreenElement || document.webkitFullscreenElement || document.body || document.documentElement;
    }

    repositionInsideMount() {
      if (!this.host) return;
      const parent = this.getMountParent();
      if (parent && this.host.parentNode !== parent) {
        parent.appendChild(this.host);
      }
    }

    ensureDOM() {
      if (this.host && this.shadow && document.contains(this.host)) {
        this.repositionInsideMount();
        return true;
      }
      if (typeof document === 'undefined') return false;
      if (document.contentType && !document.contentType.includes('html') && !document.contentType.includes('xhtml')) {
        return false;
      }

      const parent = this.getMountParent();
      if (!parent || !(parent instanceof Element)) return false;

      const existing = document.getElementById('jp-live-caption-root');
      if (existing && existing !== this.host) existing.remove();

      const host = document.createElement('div');
      host.id = 'jp-live-caption-root';
      host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645;';
      parent.appendChild(host);

      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = this.getStyles();
      shadow.appendChild(style);

      const wrapper = document.createElement('div');
      wrapper.className = 'jp-lc-wrapper';
      wrapper.setAttribute('hidden', '');
      wrapper.innerHTML = `
        <div class="jp-lc-history-drawer" id="jp-lc-history-drawer" hidden>
          <div class="jp-lc-history-head">
            <span>📜 Câu đã nhận diện (<span id="jp-lc-history-count">0</span>)</span>
            <div class="jp-lc-history-actions">
              <button type="button" class="jp-lc-mini-btn" id="jp-lc-copy-all-btn" title="Sao chép toàn bộ hội thoại">📋 Copy tất cả</button>
              <button type="button" class="jp-lc-mini-btn" id="jp-lc-clear-history-btn" title="Xóa lịch sử phiên">🗑️</button>
            </div>
          </div>
          <div class="jp-lc-history-list" id="jp-lc-history-list"></div>
        </div>

        <div class="jp-lc-card" id="jp-lc-card">
          <div class="jp-lc-topbar" id="jp-lc-drag-handle" title="Kéo để di chuyển. Nhấp đúp để đặt lại ở giữa phía dưới video.">
            <div class="jp-lc-status-group">
              <span class="jp-lc-dot" id="jp-lc-dot"></span>
              <span class="jp-lc-status-text" id="jp-lc-status-text">Whisper Local</span>
              <span class="jp-lc-vu" aria-hidden="true">
                <i class="jp-lc-vu-bar"></i>
                <i class="jp-lc-vu-bar"></i>
                <i class="jp-lc-vu-bar"></i>
              </span>
            </div>

            <div class="jp-lc-dir-group" role="group" aria-label="Hướng dịch">
              <button type="button" class="jp-lc-dir-btn" data-dir="ja-vi" title="Nghe tiếng Nhật ➔ Dịch tiếng Việt">JP➔VN</button>
              <button type="button" class="jp-lc-dir-btn" data-dir="vi-ja" title="Nghe tiếng Việt ➔ Dịch tiếng Nhật">VN➔JP</button>
              <button type="button" class="jp-lc-dir-btn" data-dir="auto" title="Tự động nhận diện Nhật ⇄ Việt">Auto</button>
            </div>

            <div class="jp-lc-controls">
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-scan-btn" hidden>Quét nền</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-furi-btn" title="Bật/Tắt Furigana trên phụ đề">ふり</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-trans-btn" title="Hiện/Ẩn bản dịch">Dịch</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-autopause-btn" title="Tự dừng video khi rê chuột học từ">⏸ Hover</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-history-btn" title="Xem lịch sử các câu đã nói">📜</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-pause-btn" title="Tạm dừng / Tiếp tục thu âm">⏸</button>
              <button type="button" class="jp-lc-ctrl-btn danger" id="jp-lc-stop-btn" title="Tắt phụ đề âm thanh (Alt+L)">✕</button>
            </div>
          </div>

          <div class="jp-lc-body" id="jp-lc-body">
            <div class="jp-lc-primary-text" id="jp-lc-primary">
              <span class="jp-lc-placeholder">Đang chờ lời thoại…</span>
            </div>
            <div class="jp-lc-secondary-text" id="jp-lc-secondary" hidden></div>
            <div class="jp-lc-error" id="jp-lc-error" role="status" hidden></div>
            <div class="jp-lc-footer">
              <div class="jp-lc-meta-line" id="jp-lc-meta" hidden></div>
              <div class="jp-lc-row-actions" id="jp-lc-row-actions" hidden>
                <button type="button" class="jp-lc-act-btn" id="jp-lc-replay-btn" title="Nghe lại từ đầu câu bằng giọng gốc trong video" hidden>↺ Nghe lại</button>
                <button type="button" class="jp-lc-act-btn" id="jp-lc-speak-btn" title="Nghe phát âm câu tiếng Nhật">🔊</button>
                <button type="button" class="jp-lc-act-btn" id="jp-lc-study-btn" title="Phân tích ngữ pháp JLPT & học câu">📖 Học câu</button>
                <button type="button" class="jp-lc-act-btn" id="jp-lc-copy-btn" title="Sao chép câu song ngữ">📋</button>
              </div>
            </div>
          </div>
        </div>
      `;

      shadow.appendChild(wrapper);

      this.host = host;
      this.shadow = shadow;
      this.wrapper = wrapper;
      this.statusDot = shadow.getElementById('jp-lc-dot');
      this.statusLabel = shadow.getElementById('jp-lc-status-text');
      this.vuBars = Array.from(shadow.querySelectorAll('.jp-lc-vu-bar'));
      this.primaryBox = shadow.getElementById('jp-lc-primary');
      this.secondaryBox = shadow.getElementById('jp-lc-secondary');
      this.metaLine = shadow.getElementById('jp-lc-meta');
      this.errorBanner = shadow.getElementById('jp-lc-error');
      this.historyDrawer = shadow.getElementById('jp-lc-history-drawer');
      this.historyListEl = shadow.getElementById('jp-lc-history-list');

      this.bindShadowEvents();
      this.syncControlsUI();
      this.sizeObserver?.disconnect();
      this.sizeObserver = new ResizeObserver(() => this.scheduleAnchor());
      this.sizeObserver.observe(wrapper);
      return true;
    }

    bindShadowEvents() {
      const s = this.shadow;

      // Auto-pause video while mouse is over subtitle box
      s.getElementById('jp-lc-body').addEventListener('mouseenter', () => {
        if (!this.autoPauseOnHover || !this.isActive || this.timeline.scanner) return;
        const video = this.findActiveVideo();
        if (video && !video.paused) {
          this.hoveredVideo = video;
          this.wasPausedByHover = true;
          video.pause();
        }
      });

      s.getElementById('jp-lc-body').addEventListener('mouseleave', () => {
        if (this.wasPausedByHover && this.hoveredVideo && this.hoveredVideo.paused) {
          this.wasPausedByHover = false;
          this.hoveredVideo.play().catch(() => {});
        }
        this.hoveredVideo = null;
      });

      // Direction buttons
      s.querySelectorAll('.jp-lc-dir-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const dir = btn.getAttribute('data-dir');
          if (dir) this.persistConfigPatch({ whisperDirection: dir });
        });
      });

      // Feature toggles
      s.getElementById('jp-lc-scan-btn').addEventListener('click', e => {
        e.stopPropagation();
        if (e.isTrusted) this.timeline.toggleScan();
      });
      s.getElementById('jp-lc-furi-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        this.persistConfigPatch({ whisperShowFurigana: !this.config.whisperShowFurigana });
      });

      s.getElementById('jp-lc-trans-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        this.persistConfigPatch({ whisperShowTranslation: !this.config.whisperShowTranslation });
      });

      s.getElementById('jp-lc-autopause-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        const next = !this.autoPauseOnHover;
        this.autoPauseOnHover = next;
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(['jpSettings'], (res) => {
            const prev = (res && res.jpSettings) || {};
            chrome.storage.local.set({ jpSettings: { ...prev, autoPauseVideoOnHover: next } }, () => {});
          });
        }
        this.syncControlsUI();
      });

      s.getElementById('jp-lc-history-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        this.showHistory = !this.showHistory;
        this.historyDrawer.hidden = !this.showHistory;
        if (this.showHistory) this.renderHistoryList();
        this.syncControlsUI();
      });

      s.getElementById('jp-lc-pause-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        const nextPaused = !this.isPaused;
        this.isPaused = nextPaused;
        this.syncControlsUI();
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({
            action: 'LIVE_CAPTION_SET_PAUSED',
            paused: nextPaused
          }).catch(() => {});
        }
      });

      s.getElementById('jp-lc-stop-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        this.setInactive();
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_STOP' }).catch(() => {});
        }
      });

      s.getElementById('jp-lc-replay-btn').addEventListener('click', e => {
        e.stopPropagation();
        if (e.isTrusted) this.replaySentence(this.currentSegment);
      });
      s.getElementById('jp-lc-speak-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.currentSegment) return;
        const target = this.currentSegment.japaneseText || this.currentSegment.sourceText;
        this.speakJapanese(target);
      });

      s.getElementById('jp-lc-study-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.currentSegment) return;
        const target = this.currentSegment.japaneseText || this.currentSegment.sourceText;
        this.openSentenceStudy(target, e.clientX, e.clientY);
      });

      s.getElementById('jp-lc-copy-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.currentSegment) return;
        const lines = [this.currentSegment.sourceText];
        if (this.currentSegment.translatedText) lines.push(this.currentSegment.translatedText);
        this.copyText(lines.join('\n'), '📋 Đã sao chép câu phụ đề');
      });

      s.getElementById('jp-lc-copy-all-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.history.length) return;
        const text = this.history
          .slice()
          .reverse()
          .map(item => item.translatedText ? `${item.sourceText}\n→ ${item.translatedText}` : item.sourceText)
          .join('\n\n');
        this.copyText(text, '📋 Đã sao chép toàn bộ lịch sử phụ đề');
      });

      s.getElementById('jp-lc-clear-history-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        this.history = [];
        this.renderHistoryList();
      });

      // Click on any Japanese word token opens Sentence Study (if not dragging/selecting)
      this.shadow.addEventListener('click', (e) => {
        const wordEl = e.target && e.target.closest ? e.target.closest('.jp-lc-word') : null;
        if (!wordEl) return;
        const sel = window.getSelection ? window.getSelection() : null;
        if (sel && sel.toString().trim().length > 0) return;

        e.stopPropagation();
        const sentence = wordEl.getAttribute('data-jp-sentence') || wordEl.getAttribute('data-jp-word') || '';
        if (sentence) {
          this.openSentenceStudy(sentence, e.clientX, e.clientY);
        }
      });

      // Draggable header
      const handle = s.getElementById('jp-lc-drag-handle');
      handle.addEventListener('pointerdown', e => {
        if (e.button !== 0 || e.target.closest('button')) return;
        const rect = this.wrapper.getBoundingClientRect();
        this.drag = { id: e.pointerId, dx: e.clientX - rect.left, dy: e.clientY - rect.top };
        handle.setPointerCapture(e.pointerId);
      });
      handle.addEventListener('pointermove', e => {
        if (e.pointerId !== this.drag?.id) return;
        this.applyAnchorPosition({ left: e.clientX - this.drag.dx, top: e.clientY - this.drag.dy });
      });
      handle.addEventListener('lostpointercapture', () => { this.drag = null; });
      handle.addEventListener('dblclick', e => {
        if (e.target.closest('button')) return;
        this.positions.delete(this.findActiveVideo() || document);
        this.applyAnchorPosition();
      });
    }

    scheduleAnchor() {
      if (!this.wrapper || this.wrapper.hidden || document.hidden || this.anchorFrame !== null) return;
      this.anchorFrame = requestAnimationFrame(() => {
        this.anchorFrame = null;
        this.applyAnchorPosition();
      });
    }

    applyAnchorPosition(dragged = null) {
      if (!this.wrapper || this.wrapper.hidden || document.hidden) return;
      this.repositionInsideMount();
      const video = this.findActiveVideo();
      const key = video || document;
      const bounds = this.visibleBounds(video);
      const style = this.wrapper.style;
      const inset = 8;
      const width = Math.min(840, Math.max(0, bounds.width - 2 * inset));
      const height = Math.max(0, bounds.height - 2 * inset);
      style.width = width + 'px';
      style.maxHeight = height + 'px';
      const freeX = Math.max(0, bounds.width - width - 2 * inset);
      const freeY = Math.max(0, height - this.wrapper.offsetHeight);
      const left = bounds.left + inset;
      const top = bounds.top + inset;
      if (dragged) {
        const fraction = (distance, range, fallback) =>
          range > 0 ? Math.min(1, Math.max(0, distance / range)) : fallback;
        this.positions.set(key, {
          x: fraction(dragged.left - left, freeX, 0.5),
          y: fraction(dragged.top - top, freeY, 1)
        });
      }
      const saved = this.positions.get(key);
      const x = freeX * (saved?.x ?? 0.5);
      const y = saved ? freeY * saved.y : Math.max(0, freeY - (video ? 46 : 40));
      const host = this.host.getBoundingClientRect();
      style.left = Math.round(left + x - host.left) + 'px';
      style.top = Math.round(top + y - host.top) + 'px';
    }

    syncControlsUI() {
      if (!this.shadow) return;
      const dir = this.config.whisperDirection || 'ja-vi';
      this.shadow.querySelectorAll('.jp-lc-dir-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-dir') === dir);
      });

      this.shadow.getElementById('jp-lc-furi-btn').classList.toggle('active', this.config.whisperShowFurigana !== false);
      this.shadow.getElementById('jp-lc-trans-btn').classList.toggle('active', this.config.whisperShowTranslation !== false);
      this.shadow.getElementById('jp-lc-autopause-btn').classList.toggle('active', this.autoPauseOnHover);
      this.shadow.getElementById('jp-lc-history-btn').classList.toggle('active', this.showHistory);

      const pauseBtn = this.shadow.getElementById('jp-lc-pause-btn');
      const scanBtn = this.shadow.getElementById('jp-lc-scan-btn');
      const scanning = Boolean(this.timeline.scanner);
      scanBtn.hidden = this.config.whisperPreset !== 'browser' || this.isPaused;
      scanBtn.classList.toggle('active', scanning || !!this.timeline.prepared);
      scanBtn.textContent = scanning ? 'Dừng quét' : this.timeline.prepared ? 'Xóa bản quét' : 'Quét nền';
      scanBtn.title = scanning ? 'Dừng đọc âm thanh trong nền' : this.timeline.prepared
        ? 'Bỏ bản chép lời đã tạo và trở lại chế độ tự động'
        : 'Đọc âm thanh đã nạp sẵn trong lúc xem, tối đa 60 phút. Video vẫn phát bình thường.';
      const fixed = this.config.whisperPreset === 'browser' &&
        (this.config.whisperBrowserModel === 'sense-ja' || JPConstants.nativeCaption(this.config.whisperBrowserModel) || this.config.whisperBrowserTranslation === 'phrases');
      for (const button of this.shadow.querySelectorAll('.jp-lc-dir-btn, #jp-lc-trans-btn, #jp-lc-pause-btn')) {
        button.disabled = (scanning && !this.timeline.scanner.automatic) || (fixed && button.hasAttribute('data-dir'));
      }
      pauseBtn.textContent = this.isPaused ? '▶' : '⏸';
      pauseBtn.classList.toggle('active', this.isPaused);

      if (this.statusDot && this.statusLabel) {
        if (!this.isActive) {
          this.statusDot.className = 'jp-lc-dot';
          this.statusLabel.textContent = 'Đã tắt';
        } else if (this.isPaused) {
          this.statusDot.className = 'jp-lc-dot paused';
          this.statusLabel.textContent = 'Đang tạm dừng';
        } else {
          this.statusDot.className = 'jp-lc-dot live';
          const tracks = this.timeline.youtubeTrack;
          this.statusLabel.textContent = this.translationStatus || (tracks
            ? (tracks.automatic ? 'YouTube · CC tự động' : 'YouTube · CC gốc')
            : scanning
            ? (this.modelStatus?.startsWith('Đang') ? this.modelStatus : 'Quét nền · ' + this.timeline.rows.length + ' câu')
            : this.timeline.active ? (this.timeline.prepared ? 'Bản quét · ' + this.timeline.rows.length + ' câu'
              : 'Đọc trước · 15 giây') : this.timelineOnly ? 'Chờ dữ liệu video · Alt+L để tắt' : this.modelStatus || 'Đang nghe Whisper');
        }
        const version = chrome.runtime.getManifest?.().version;
        this.statusLabel.title = this.statusLabel.textContent + (version ? ' · v' + version : '');
      }
    }

    updateAudioLevel(level = 0, isSpeaking = false) {
      if (!this.vuBars || this.vuBars.length === 0) return;
      const clamped = this.isPaused ? 0 : Math.max(0, Math.min(1, Number(level) || 0));
      const scales = [0.7, 1.0, 0.85];
      this.vuBars.forEach((bar, i) => {
        const h = Math.max(3, Math.round(3 + clamped * 11 * scales[i]));
        bar.style.height = `${h}px`;
        bar.style.background = isSpeaking ? '#10b981' : '#38bdf8';
      });
    }

    analyzeWordForRuby(word, sentence, offset) {
      if (!word || !this.hasKanji(word)) return '';
      const eng = (typeof window !== 'undefined' && window.japaneseEngine)
        || (typeof japaneseEngine !== 'undefined' ? japaneseEngine : null);
      if (!eng || typeof eng.analyze !== 'function') return '';
      try {
        const res = eng.analyze(word, sentence, offset);
        if (res && res.reading && res.reading !== word && !this.hasKanji(res.reading)) {
          return res.reading;
        }
      } catch (_) {}
      return '';
    }

    buildInteractiveJapaneseHtml(japaneseText) {
      const clean = String(japaneseText || '').trim();
      if (!clean) return '';

      const eng = (typeof window !== 'undefined' && window.japaneseEngine)
        || (typeof japaneseEngine !== 'undefined' ? japaneseEngine : null);

      let tokens = [];
      if (eng && typeof eng.tokenizeJapanese === 'function') {
        tokens = eng.tokenizeJapanese(clean);
      } else if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        try {
          const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
          tokens = Array.from(segmenter.segment(clean)).map(s => ({
            word: s.segment,
            start: s.index,
            end: s.index + s.segment.length,
            isJapanese: this.hasJapanese(s.segment)
          }));
        } catch (_) {}
      }
      if (tokens.length === 0) {
        tokens = [{ word: clean, start: 0, end: clean.length, isJapanese: this.hasJapanese(clean) }];
      }

      const showFuri = this.config.whisperShowFurigana !== false;
      const escapedSentence = this.escapeHtml(clean);

      return tokens.map(tok => {
        const seg = tok.word;
        if (!this.hasJapanese(seg)) {
          return `<span class="jp-lc-punct">${this.escapeHtml(seg)}</span>`;
        }
        const reading = showFuri ? this.analyzeWordForRuby(seg, clean, tok.start) : '';
        const escapedWord = this.escapeHtml(seg);
        const offsetAttr = typeof tok.start === 'number' ? ` data-jp-offset="${tok.start}"` : '';
        if (reading) {
          return `<span class="jp-lc-word" data-jp-word="${escapedWord}"${offsetAttr} data-jp-sentence="${escapedSentence}" data-jp-reading="${this.escapeHtml(reading)}"><ruby>${escapedWord}<rt>${this.escapeHtml(reading)}</rt></ruby></span>`;
        }
        return `<span class="jp-lc-word" data-jp-word="${escapedWord}"${offsetAttr} data-jp-sentence="${escapedSentence}">${escapedWord}</span>`;
      }).join('');
    }

    clearSegment() {
      this.currentSegment = null;
      this.primaryBox.textContent = 'Đang chờ lời thoại…';
      this.primaryBox.classList.add('jp-lc-placeholder');
      this.secondaryBox.hidden = true;
      this.metaLine.hidden = true;
      this.metaLine.dataset.pending = 'false';
      this.errorBanner.hidden = true;
      this.shadow.getElementById('jp-lc-row-actions').hidden = true;
    }

    rememberSegment(segment) {
      if (segment.mediaKey && this.history[0]?.mediaKey === segment.mediaKey &&
          this.history[0].start === segment.start) {
        this.history[0] = segment;
        if (this.showHistory) this.renderHistoryList();
        return;
      }
      const duplicate = !segment.id && this.history[0]?.sourceText === segment.sourceText &&
        Date.now() - this.history[0].capturedAt < 2500;
      if (duplicate) return;
      this.history.unshift(segment);
      if (this.history.length > this.maxHistory) this.history.pop();
      if (this.showHistory) this.renderHistoryList();
    }

    updateHistoryTranslation(segment, result) {
      if (!this.history.includes(segment)) return;
      segment.pending = false;
      segment.translatedText = result.translatedText;
      segment.translationProvider = result.provider;
      if (segment.direction === 'ja-vi') segment.vietnameseText = result.translatedText;
      else segment.japaneseText = result.translatedText;
      if (this.showHistory) this.renderHistoryList();
    }

    renderSegment(segment, pushToHistory = true) {
      if (!segment || !this.ensureDOM()) return;
      const reuseSource = segment.direction === 'ja-vi' && this.currentSegment?.direction === 'ja-vi' &&
        this.currentSegment.sourceText === segment.sourceText && this.lastFurigana === this.config.whisperShowFurigana;
      this.lastFurigana = this.config.whisperShowFurigana;
      this.currentSegment = segment;
      this.primaryBox.classList.remove('jp-lc-placeholder');
      if (!reuseSource) this.primaryBox.scrollTop = 0;
      this.secondaryBox.scrollTop = 0;
      if (this.errorBanner) this.errorBanner.hidden = true;
      if (segment.warning) this.showError(segment.warning);

      if (pushToHistory) this.rememberSegment(segment);

      const rowActions = this.shadow.getElementById('jp-lc-row-actions');
      if (rowActions) rowActions.hidden = false;
      this.shadow.getElementById('jp-lc-replay-btn').hidden = !this.canReplay(segment);

      const isViToJa = segment.direction === 'vi-ja';
      const showTrans = this.config.whisperShowTranslation !== false;

      if (isViToJa) {
        // Vietnamese spoken -> show Vietnamese prompt above/secondary, Japanese learning sentence interactive!
        if (segment.japaneseText && showTrans) {
          this.primaryBox.innerHTML = this.buildInteractiveJapaneseHtml(segment.japaneseText);
          this.secondaryBox.textContent = segment.sourceText;
          this.secondaryBox.hidden = false;
        } else {
          this.primaryBox.textContent = segment.sourceText;
          this.secondaryBox.hidden = true;
        }
      } else {
        // Japanese (or other) spoken -> Japanese interactive line on top, Vietnamese below
        const jpStr = segment.japaneseText || (this.hasJapanese(segment.sourceText) ? segment.sourceText : '');
        if (jpStr && !reuseSource) {
          this.primaryBox.innerHTML = this.buildInteractiveJapaneseHtml(jpStr);
        } else if (!jpStr) {
          this.primaryBox.innerHTML = `<span class="jp-lc-plain">${this.escapeHtml(segment.sourceText)}</span>`;
        }

        if (showTrans && segment.translatedText) {
          this.secondaryBox.textContent = segment.translatedText;
          this.secondaryBox.hidden = false;
        } else {
          this.secondaryBox.hidden = true;
        }
      }

      if (this.metaLine) {
        const parts = segment.recovered ? ['Câu đến muộn'] : [];
        if (segment.recoveredBy) parts.push('Nghe lại bằng ' + segment.recoveredBy);
        this.metaLine.dataset.segment = segment.id || '';
        this.metaLine.dataset.direction = segment.direction || '';
        this.metaLine.dataset.provider = segment.translationProvider || '';
        this.metaLine.dataset.recovered = String(Boolean(segment.recovered));
        this.metaLine.dataset.start = segment.start ?? '';
        this.metaLine.dataset.end = segment.end ?? '';
        this.metaLine.dataset.pending = String(Boolean(segment.pending));
        if (segment.latencyMs) parts.push(`${(this.config.whisperBrowserModel === 'sense-ja' || JPConstants.nativeCaption(this.config.whisperBrowserModel)) && this.config.whisperPreset === 'browser' ? 'SenseVoice' : 'Whisper'} ${segment.latencyMs} ms`);
        if (segment.speechEndedAt) {
          segment.displayMs ??= Math.max(0, Date.now() - segment.speechEndedAt);
          parts.push(`Trễ từ cuối đoạn ${segment.displayMs} ms`);
          this.metaLine.title = `Chờ nhận diện ${segment.queueMs} ms · Dịch ${segment.translationMs ?? '…'} ms`;
        } else if (showTrans && Number.isFinite(segment.cueDelayMs)) {
          this.metaLine.title = 'Bản dịch hiện sau mốc đầu câu ' + segment.cueDelayMs +
            ' ms theo đồng hồ video. Khi tua, số này gồm cả phần đã bỏ qua.';
        } else this.metaLine.title = '';
        if (segment.translationProvider && showTrans) parts.push(segment.translationProvider);
        if (parts.length > 0) {
          this.metaLine.textContent = `${parts.join(' • ')} • Rê chuột vào từ để tra hoặc bấm để học câu`;
          this.metaLine.hidden = false;
        } else {
          this.metaLine.hidden = true;
        }
      }
    }

    canReplay(segment) {
      const video = this.timeline.video;
      return Number.isFinite(segment?.start) && segment.mediaKey === this.timeline.scanKey &&
        video?.isConnected && Number.isFinite(video.duration) && video.seekable.length > 0;
    }

    replaySentence(segment) {
      if (!this.canReplay(segment)) return;
      const video = this.timeline.video;
      this.wasPausedByHover = false;
      this.hoveredVideo = null;
      video.currentTime = segment.start;
      if (video.paused) video.play().catch(() => {});
    }

    renderHistoryList() {
      if (!this.historyListEl) return;
      const countEl = this.shadow.getElementById('jp-lc-history-count');
      if (countEl) countEl.textContent = String(this.history.length);

      if (this.history.length === 0) {
        this.historyListEl.innerHTML = '<div class="jp-lc-history-empty">Chưa có câu thoại nào được nhận diện trong phiên này.</div>';
        return;
      }

      this.historyListEl.innerHTML = this.history.map((item, idx) => {
        const jp = item.japaneseText || (this.hasJapanese(item.sourceText) ? item.sourceText : '');
        const vi = item.vietnameseText || (item.direction === 'ja-vi' ? item.translatedText : item.sourceText);
        const mainHtml = jp ? this.buildInteractiveJapaneseHtml(jp) : `<span class="jp-lc-plain">${this.escapeHtml(item.sourceText)}</span>`;
        return `
          <div class="jp-lc-history-item" data-idx="${idx}">
            <div class="jp-lc-history-main">${mainHtml}</div>
            ${vi && vi !== jp ? `<div class="jp-lc-history-sub">${this.escapeHtml(vi)}</div>` : ''}
            <div class="jp-lc-history-item-actions">
              ${this.canReplay(item) ? `<button type="button" class="jp-lc-mini-btn btn-h-replay" data-idx="${idx}">↺ Nghe lại</button>` : ''}
              ${jp ? `<button type="button" class="jp-lc-mini-btn btn-h-speak" data-idx="${idx}" title="Nghe lại">🔊</button>` : ''}
              <button type="button" class="jp-lc-mini-btn btn-h-study" data-idx="${idx}" title="Học câu & Ngữ pháp JLPT">📖</button>
            </div>
          </div>
        `;
      }).join('');

      this.historyListEl.querySelectorAll('.btn-h-replay').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (e.isTrusted) this.replaySentence(this.history[Number(btn.dataset.idx)]);
        });
      });
      this.historyListEl.querySelectorAll('.btn-h-speak').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = this.history[Number(btn.getAttribute('data-idx'))];
          if (item) this.speakJapanese(item.japaneseText || item.sourceText);
        });
      });

      this.historyListEl.querySelectorAll('.btn-h-study').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = this.history[Number(btn.getAttribute('data-idx'))];
          if (item) this.openSentenceStudy(item.japaneseText || item.sourceText, e.clientX, e.clientY);
        });
      });
    }

    speakJapanese(text) {
      if (!text) return;
      const api = typeof window !== 'undefined' ? window.__JP_CONTENT_API__ : null;
      if (api && typeof api.speak === 'function') {
        api.speak(text);
        return;
      }
      if (typeof japaneseAudio !== 'undefined' && japaneseAudio.speak) {
        japaneseAudio.speak(text);
      }
    }

    openSentenceStudy(sentenceText, clientX, clientY) {
      if (!sentenceText) return;
      const api = typeof window !== 'undefined' ? window.__JP_CONTENT_API__ : null;
      if (api && typeof api.openSentenceStudy === 'function') {
        api.openSentenceStudy(sentenceText, clientX || 200, clientY || 200);
      }
    }

    copyText(text, toastMsg) {
      const done = () => {
        const api = typeof window !== 'undefined' ? window.__JP_CONTENT_API__ : null;
        if (api && typeof api.showToast === 'function') {
          api.showToast(toastMsg);
        }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => {});
      }
    }

    showError(message) {
      if (!this.ensureDOM()) return;
      this.wrapper.removeAttribute('hidden');
      this.errorBanner.textContent = `⚠️ ${message}`;
      this.errorBanner.hidden = false;
      this.scheduleAnchor();
    }

    setActiveState(state) {
      if (!state) return;
      if (state.active) {
        if (!this.ensureDOM()) return;
        if (state.startedAt && this.session !== state.startedAt) {
          this.clearSegment();
          this.session = state.startedAt;
        }
        this.timelineOnly = Boolean(state.timelineOnly);
        this.modelStatus = state.modelStatus || '';
        this.translationStatus = state.translationStatus || '';
        if (!this.isActive && this.errorBanner) this.errorBanner.hidden = true;
        this.isActive = true;
        this.isPaused = Boolean(state.paused);
        if (state.config) {
          this.config = { ...this.config, ...state.config };
        }
        this.wrapper.removeAttribute('hidden');
        this.syncControlsUI();
        this.scheduleAnchor();
        // Some players move without a resize or scroll during SPA navigation.
        this.timeline.sync(this.findActiveVideo());
        this.anchorTimer ??= setInterval(() => {
          this.scheduleAnchor();
          if (!document.hidden) this.timeline.sync(this.findActiveVideo());
        }, 750);
      } else {
        if (this.isActive && this.youtube && !document.hidden) {
          // Closing the overlay, Alt+L or a model error must not cause a restart loop.
          this.dismissedVideo = JPConstants.youtubeWatchId(location.href);
        }
        this.setInactive();
      }
    }

    setInactive() {
      this.timeline.stop();
      this.youtubeCaptions?.reset();
      this.timelineOnly = false;
      clearInterval(this.anchorTimer);
      this.anchorTimer = null;
      this.drag = null;
      this.isActive = false;
      this.isPaused = false;
      if (this.wasPausedByHover && this.hoveredVideo && this.hoveredVideo.paused) {
        this.wasPausedByHover = false;
        this.hoveredVideo.play().catch(() => {});
      }
      this.hoveredVideo = null;
      if (this.wrapper) {
        this.wrapper.setAttribute('hidden', '');
      }
      this.updateAudioLevel(0, false);
    }

    initListeners() {
      if (typeof document !== 'undefined') {
        const update = () => this.scheduleAnchor();
        for (const event of ['fullscreenchange', 'webkitfullscreenchange', 'visibilitychange', 'play', 'loadedmetadata', 'scroll']) {
          document.addEventListener(event, update, { capture: true, passive: true });
        }
        window.addEventListener('resize', update);
        window.addEventListener('focus', update);
        if (this.youtube) {
          const updatePlayer = () => this.scheduleYouTube();
          for (const event of ['loadedmetadata', 'durationchange', 'playing', 'seeked', 'yt-navigate-finish',
            'zyno:audio-ready', 'visibilitychange']) {
            document.addEventListener(event, updatePlayer, true);
          }
          // A player can replace an ad or add tracks without changing the URL.
          document.addEventListener('timeupdate', () => {
            if (!this.isActive && this.autoEnabled && !this.dismissedVideo) this.scheduleYouTube();
          }, true);
        }
        window.addEventListener('pagehide', () => {
          if (this.youtube && (this.timelineOnly || this.startingAuto)) this.leaveYouTube();
          this.setInactive();
        });
        window.addEventListener('blur', () => { this.drag = null; });
      }

      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
        let revision = 0;
        chrome.runtime.onMessage.addListener((msg, sender, respond) => {
          if (!msg) return;
          if (msg.action === 'LIVE_CAPTION_CHECK_SOURCE') {
            respond({ ready: Boolean(this.youtubeSource(msg.direction)) });
            return;
          }
          if (msg.action === 'LIVE_CAPTION_STATE') {
            revision++;
            this.setActiveState(msg.state);
          } else if (msg.action === 'LIVE_CAPTION_PARTIAL') {
            const line = this.currentSegment;
            if (!this.isActive || this.timeline.active || this.isPaused || !line?.pending ||
                line.session !== msg.session || line.id !== msg.id || this.config.whisperShowTranslation === false) return;
            // Plain text only. A draft must never become a study card.
            if (globalThis.ZynoAudioUtils?.isCaptionLoop(msg.text)) return;
            this.secondaryBox.textContent = msg.text + '…';
            this.secondaryBox.hidden = false;
          } else if (msg.action === 'LIVE_CAPTION_SUBTITLE') {
            const line = msg.segment;
            if (this.timeline.active || this.isPaused) return;
            if (line.session && (!this.isActive || this.session !== line.session)) return;
            if (line.update) {
              const index = this.history.findIndex(item => item.session === line.session && item.id === line.id);
              if (index >= 0) {
                this.history[index] = line;
                if (this.showHistory) this.renderHistoryList();
              }
              if (this.currentSegment?.session !== line.session || this.currentSegment.id !== line.id) return;
              this.renderSegment(line, false);
              return;
            }
            if (!this.isActive) this.setActiveState({ active: true, paused: false });
            // Save the original even if the translation queue skips it.
            this.renderSegment(line, true);
          } else if (msg.action === 'LIVE_CAPTION_AUDIO_LEVEL') {
            this.updateAudioLevel(msg.level, msg.isSpeaking);
          } else if (msg.action === 'LIVE_CAPTION_ERROR') {
            this.showError(msg.error || 'Lỗi nhận diện âm thanh Whisper.');
          }
        });

        // A frozen tab may have missed the stop broadcast when capture moved.
        const syncTab = () => {
          if (document.hidden || !chrome.runtime?.id) return;
          const request = ++revision;
          chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_GET_STATE' }, res => {
            if (chrome.runtime.lastError || request !== revision) return;
            if (res?.state) this.setActiveState(res.state);
          });
        };
        document.addEventListener('visibilitychange', syncTab);
        window.addEventListener('pageshow', event => { if (event.persisted) syncTab(); });
        syncTab();
      }
    }

    getStyles() {
      return `
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Hiragino Sans", "Noto Sans JP", sans-serif; }
        .jp-lc-wrapper[hidden], [hidden] { display: none !important; }
        .jp-lc-wrapper {
          position: absolute;
          z-index: 2147483645;
          width: min(840px, calc(100vw - 24px));
          pointer-events: auto;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .jp-lc-card {
          container-type: inline-size;
          background: rgba(9, 13, 24, 0.88);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          border: 1px solid rgba(56, 189, 248, 0.35);
          border-radius: 14px;
          box-shadow: 0 12px 34px rgba(0, 0, 0, 0.65);
          overflow: auto;
          overscroll-behavior: contain;
          color: #f8fafc;
        }
        .jp-lc-topbar {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto auto;
          align-items: center;
          gap: 8px;
          padding: 6px 10px;
          background: rgba(15, 23, 42, 0.85);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          cursor: grab;
          touch-action: none;
          user-select: none;
        }
        .jp-lc-topbar:active { cursor: grabbing; }
        .jp-lc-status-group {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          font-weight: 600;
          color: #cbd5e1;
        }
        .jp-lc-status-text, .jp-lc-meta-line {
          white-space: nowrap;
          text-overflow: ellipsis;
          overflow: hidden;
        }
        #jp-lc-scan-btn { width: 90px; }
        @container (max-width: 690px) {
          .jp-lc-topbar { grid-template-columns: minmax(0, 1fr) auto; gap: 5px; }
          .jp-lc-controls { grid-column: 1 / -1; justify-content: center; }
        }
        @container (max-width: 400px) {
          .jp-lc-controls button, .jp-lc-dir-group button { padding-inline: 3px; }
          #jp-lc-scan-btn { width: 78px; }
        }
        .jp-lc-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #64748b;
          flex-shrink: 0;
        }
        .jp-lc-dot.live {
          background: #10b981;
          box-shadow: 0 0 8px rgba(16, 185, 129, 0.8);
        }
        .jp-lc-dot.paused {
          background: #f59e0b;
        }
        .jp-lc-vu {
          display: inline-flex;
          align-items: flex-end;
          gap: 2px;
          height: 14px;
          margin-left: 2px;
        }
        .jp-lc-vu-bar {
          display: inline-block;
          width: 3px;
          height: 3px;
          border-radius: 2px;
          background: #38bdf8;
          transition: height 0.08s ease;
        }
        .jp-lc-dir-group, .jp-lc-controls {
          display: flex;
          align-items: center;
          gap: 4px;
          flex-wrap: wrap;
        }
        .jp-lc-dir-btn, .jp-lc-ctrl-btn, .jp-lc-act-btn, .jp-lc-mini-btn {
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #cbd5e1;
          border-radius: 6px;
          padding: 3px 7px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
          line-height: 1.3;
        }
        .jp-lc-dir-btn:hover, .jp-lc-ctrl-btn:hover, .jp-lc-act-btn:hover, .jp-lc-mini-btn:hover {
          background: rgba(56, 189, 248, 0.22);
          border-color: rgba(56, 189, 248, 0.5);
          color: #ffffff;
        }
        .jp-lc-dir-btn.active, .jp-lc-ctrl-btn.active {
          background: rgba(56, 189, 248, 0.28);
          border-color: #38bdf8;
          color: #7dd3fc;
        }
        .jp-lc-ctrl-btn.danger:hover {
          background: rgba(239, 68, 68, 0.28);
          border-color: #ef4444;
          color: #fecaca;
        }
        /* Reserve the same space for silence, partial ASR and two languages.
           Long lines remain scrollable without moving the player controls. */
        .jp-lc-body {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          grid-template-rows: 70px 46px 32px;
          padding: 2px 14px 4px;
        }
        .jp-lc-primary-text, .jp-lc-secondary-text, .jp-lc-error {
          grid-column: 1;
          overflow: auto;
          scrollbar-width: thin;
          scrollbar-color: #475569 transparent;
          overscroll-behavior: contain;
          align-content: safe center;
        }
        .jp-lc-body:has(#jp-lc-meta[data-pending="true"]):has(#jp-lc-secondary[hidden]):has(#jp-lc-error[hidden])::after {
          content: "Đang dịch…";
          grid-area: 2 / 1;
          align-self: center;
          text-align: center;
          color: #a5b4c8;
          font-size: 13px;
          opacity: 0;
          animation: jp-lc-wait .1s .25s forwards;
        }
        @keyframes jp-lc-wait { to { opacity: 1; } }
        .jp-lc-error {
          grid-row: 2;
          padding: 4px 8px;
          border-radius: 6px;
          background: #331c28;
          color: #fecaca;
          font-size: 12px;
          line-height: 1.45;
          text-align: center;
          overflow-wrap: anywhere;
        }
        .jp-lc-footer {
          grid-row: 3;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          border-top: 1px solid rgba(148, 163, 184, 0.16);
        }
        .jp-lc-primary-text {
          grid-row: 1;
          min-width: 0;
          overflow-wrap: anywhere;
          font-size: 18.5px;
          font-weight: 600;
          line-height: 1.65;
          color: #ffffff;
          user-select: text;
          text-align: center;
        }
        .jp-lc-placeholder {
          font-size: 13px;
          font-weight: 400;
          color: #94a3b8;
        }
        .jp-lc-word {
          display: inline-block;
          padding: 1px 2px;
          margin: 0 1px;
          border-radius: 5px;
          cursor: pointer;
          transition: background 0.12s ease, color 0.12s ease;
        }
        .jp-lc-word:hover {
          background: rgba(56, 189, 248, 0.34);
          color: #e0f2fe;
        }
        .jp-lc-word ruby {
          ruby-position: over;
        }
        .jp-lc-word rt {
          font-size: 10.5px;
          font-weight: 500;
          color: #7dd3fc;
          user-select: none;
          pointer-events: none;
        }
        .jp-lc-row-actions {
          margin-left: auto;
          display: flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }
        .jp-lc-secondary-text {
          grid-row: 2;
          overflow-wrap: anywhere;
          font-size: 14.5px;
          line-height: 1.45;
          color: #fde68a;
          text-align: center;
          user-select: text;
        }
        .jp-lc-meta-line {
          font-size: 10.5px;
          color: #94a3b8;
          text-align: center;
        }
        .jp-lc-history-drawer {
          background: rgba(9, 13, 24, 0.94);
          backdrop-filter: blur(14px);
          border: 1px solid rgba(56, 189, 248, 0.3);
          border-radius: 12px;
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.6);
          max-height: 230px;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .jp-lc-history-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 7px 11px;
          background: rgba(15, 23, 42, 0.9);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          font-size: 12px;
          font-weight: 700;
          color: #38bdf8;
        }
        .jp-lc-history-actions { display: flex; gap: 6px; }
        .jp-lc-history-list {
          overflow-y: auto;
          padding: 8px 10px;
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .jp-lc-history-empty {
          font-size: 12px;
          color: #94a3b8;
          text-align: center;
          padding: 14px 6px;
        }
        .jp-lc-history-item {
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.07);
          border-radius: 8px;
          padding: 6px 9px;
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 3px 8px;
          align-items: center;
        }
        .jp-lc-history-main {
          font-size: 14px;
          color: #f8fafc;
          line-height: 1.5;
        }
        .jp-lc-history-sub {
          grid-column: 1 / 2;
          font-size: 12px;
          color: #cbd5e1;
        }
        .jp-lc-history-item-actions {
          grid-column: 2 / 3;
          grid-row: 1 / 3;
          display: flex;
          gap: 4px;
        }
      `;
    }
  }

  const liveCaptionOverlay = new LiveCaptionOverlay();
  if (typeof window !== 'undefined') {
    window.zynoLiveCaption = liveCaptionOverlay;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { LiveCaptionOverlay, liveCaptionOverlay };
  }
})();
