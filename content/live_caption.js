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
      this.customPosition = null; // { left, top } when dragged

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
        this.autoPauseOnHover = s.autoPauseVideoOnHover === true;
        this.config = {
          ...this.config,
          whisperDirection: s.whisperDirection || this.config.whisperDirection,
          whisperShowTranslation: s.whisperShowTranslation !== false,
          whisperShowFurigana: s.whisperShowFurigana !== false,
          whisperShowRomaji: s.whisperShowRomaji === true
        };
        this.syncControlsUI();
      };

      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['jpSettings'], (res) => {
          if (res && res.jpSettings) apply(res.jpSettings);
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

    findActiveVideo() {
      if (typeof window !== 'undefined' && window.subtitleController && typeof window.subtitleController.findActiveVideo === 'function') {
        return window.subtitleController.findActiveVideo();
      }
      if (typeof document === 'undefined') return null;
      const videos = Array.from(document.querySelectorAll('video'));
      if (!videos.length) return null;
      const playing = videos.find(v => !v.paused && v.currentTime > 0);
      return playing || videos.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight))[0];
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
          <div class="jp-lc-topbar" id="jp-lc-drag-handle" title="Kéo để di chuyển vị trí phụ đề">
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
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-furi-btn" title="Bật/Tắt Furigana trên phụ đề">ふり</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-trans-btn" title="Hiện/Ẩn bản dịch">Dịch</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-autopause-btn" title="Tự dừng video khi rê chuột học từ">⏸ Hover</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-history-btn" title="Xem lịch sử các câu đã nói">📜</button>
              <button type="button" class="jp-lc-ctrl-btn" id="jp-lc-pause-btn" title="Tạm dừng / Tiếp tục thu âm">⏸</button>
              <button type="button" class="jp-lc-ctrl-btn danger" id="jp-lc-stop-btn" title="Tắt phụ đề âm thanh (Alt+L)">✕</button>
            </div>
          </div>

          <div class="jp-lc-error" id="jp-lc-error" hidden></div>

          <div class="jp-lc-body" id="jp-lc-body">
            <div class="jp-lc-primary-row">
              <div class="jp-lc-primary-text" id="jp-lc-primary">
                <span class="jp-lc-placeholder">🎧 Đang lắng nghe âm thanh video qua Whisper cục bộ... Rê chuột vào từ tiếng Nhật để học từ vựng.</span>
              </div>
              <div class="jp-lc-row-actions" id="jp-lc-row-actions" hidden>
                <button type="button" class="jp-lc-act-btn" id="jp-lc-speak-btn" title="Nghe phát âm câu tiếng Nhật">🔊</button>
                <button type="button" class="jp-lc-act-btn" id="jp-lc-study-btn" title="Phân tích ngữ pháp JLPT & học câu">📖 Học câu</button>
                <button type="button" class="jp-lc-act-btn" id="jp-lc-copy-btn" title="Sao chép câu song ngữ">📋</button>
              </div>
            </div>
            <div class="jp-lc-secondary-text" id="jp-lc-secondary" hidden></div>
            <div class="jp-lc-meta-line" id="jp-lc-meta" hidden></div>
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
      this.applyAnchorPosition();
      return true;
    }

    bindShadowEvents() {
      const s = this.shadow;
      const card = s.getElementById('jp-lc-card');

      // Auto-pause video while mouse is over subtitle box
      card.addEventListener('mouseenter', () => {
        if (!this.autoPauseOnHover || !this.isActive) return;
        const video = this.findActiveVideo();
        if (video && !video.paused) {
          this.hoveredVideo = video;
          this.wasPausedByHover = true;
          video.pause();
        }
      });

      card.addEventListener('mouseleave', () => {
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
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;

      handle.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) return;
        e.preventDefault();
        dragging = true;
        const rect = this.wrapper.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        origLeft = rect.left;
        origTop = rect.top;
        this.wrapper.style.transform = 'none';
        this.wrapper.style.bottom = 'auto';
        this.wrapper.style.left = `${origLeft}px`;
        this.wrapper.style.top = `${origTop}px`;
      });

      window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const maxLeft = Math.max(8, window.innerWidth - this.wrapper.offsetWidth - 8);
        const maxTop = Math.max(8, window.innerHeight - this.wrapper.offsetHeight - 8);
        const left = Math.max(8, Math.min(maxLeft, origLeft + dx));
        const top = Math.max(8, Math.min(maxTop, origTop + dy));
        this.customPosition = { left, top };
        this.wrapper.style.left = `${left}px`;
        this.wrapper.style.top = `${top}px`;
      });

      window.addEventListener('mouseup', () => {
        dragging = false;
      });
    }

    applyAnchorPosition() {
      if (!this.wrapper) return;
      if (this.customPosition) {
        this.wrapper.style.transform = 'none';
        this.wrapper.style.bottom = 'auto';
        this.wrapper.style.left = `${this.customPosition.left}px`;
        this.wrapper.style.top = `${this.customPosition.top}px`;
        return;
      }

      const video = this.findActiveVideo();
      if (video && video.getBoundingClientRect) {
        const rect = video.getBoundingClientRect();
        if (rect.width > 260 && rect.height > 150 && rect.bottom > 80 && rect.top < window.innerHeight) {
          const centerX = Math.max(180, Math.min(window.innerWidth - 180, rect.left + rect.width / 2));
          const bottomOffset = Math.max(20, window.innerHeight - rect.bottom + 54);
          this.wrapper.style.left = `${centerX}px`;
          this.wrapper.style.bottom = `${Math.min(window.innerHeight - 160, bottomOffset)}px`;
          this.wrapper.style.top = 'auto';
          this.wrapper.style.transform = 'translateX(-50%)';
          return;
        }
      }

      this.wrapper.style.left = '50%';
      this.wrapper.style.bottom = '48px';
      this.wrapper.style.top = 'auto';
      this.wrapper.style.transform = 'translateX(-50%)';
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
          this.statusLabel.textContent = 'Đang nghe Whisper Local';
        }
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

    analyzeWordForRuby(word) {
      if (!word || !this.hasKanji(word)) return '';
      const eng = (typeof window !== 'undefined' && window.japaneseEngine)
        || (typeof japaneseEngine !== 'undefined' ? japaneseEngine : null);
      if (!eng || typeof eng.analyze !== 'function') return '';
      try {
        const res = eng.analyze(word, word, 0);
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
        const reading = showFuri ? this.analyzeWordForRuby(seg) : '';
        const escapedWord = this.escapeHtml(seg);
        const offsetAttr = typeof tok.start === 'number' ? ` data-jp-offset="${tok.start}"` : '';
        if (reading) {
          return `<span class="jp-lc-word" data-jp-word="${escapedWord}"${offsetAttr} data-jp-sentence="${escapedSentence}" data-jp-reading="${this.escapeHtml(reading)}"><ruby>${escapedWord}<rt>${this.escapeHtml(reading)}</rt></ruby></span>`;
        }
        return `<span class="jp-lc-word" data-jp-word="${escapedWord}"${offsetAttr} data-jp-sentence="${escapedSentence}">${escapedWord}</span>`;
      }).join('');
    }

    renderSegment(segment, pushToHistory = true) {
      if (!segment || !this.ensureDOM()) return;
      this.currentSegment = segment;
      if (this.errorBanner) this.errorBanner.hidden = true;

      if (pushToHistory) {
        const duplicateTop = this.history[0] && this.history[0].sourceText === segment.sourceText && (Date.now() - this.history[0].capturedAt < 2500);
        if (!duplicateTop) {
          this.history.unshift(segment);
          if (this.history.length > this.maxHistory) this.history.pop();
          if (this.showHistory) this.renderHistoryList();
        }
      }

      const rowActions = this.shadow.getElementById('jp-lc-row-actions');
      if (rowActions) rowActions.hidden = false;

      const isViToJa = segment.direction === 'vi-ja';
      const showTrans = this.config.whisperShowTranslation !== false;

      if (isViToJa) {
        // Vietnamese spoken -> show Vietnamese prompt above/secondary, Japanese learning sentence interactive!
        if (segment.japaneseText && showTrans) {
          this.primaryBox.innerHTML = `<span class="jp-lc-lang-tag jp">🇯🇵</span>${this.buildInteractiveJapaneseHtml(segment.japaneseText)}`;
          this.secondaryBox.innerHTML = `<span class="jp-lc-lang-tag vi">🇻🇳</span>${this.escapeHtml(segment.sourceText)}`;
          this.secondaryBox.hidden = false;
        } else {
          this.primaryBox.innerHTML = `<span class="jp-lc-lang-tag vi">🇻🇳</span><span class="jp-lc-plain">${this.escapeHtml(segment.sourceText)}</span>`;
          this.secondaryBox.hidden = true;
        }
      } else {
        // Japanese (or other) spoken -> Japanese interactive line on top, Vietnamese below
        const jpStr = segment.japaneseText || (this.hasJapanese(segment.sourceText) ? segment.sourceText : '');
        if (jpStr) {
          this.primaryBox.innerHTML = `<span class="jp-lc-lang-tag jp">🇯🇵</span>${this.buildInteractiveJapaneseHtml(jpStr)}`;
        } else {
          this.primaryBox.innerHTML = `<span class="jp-lc-plain">${this.escapeHtml(segment.sourceText)}</span>`;
        }

        if (showTrans && segment.translatedText) {
          this.secondaryBox.innerHTML = `<span class="jp-lc-lang-tag vi">🇻🇳</span>${this.escapeHtml(segment.translatedText)}`;
          this.secondaryBox.hidden = false;
        } else {
          this.secondaryBox.hidden = true;
        }
      }

      if (this.metaLine) {
        const parts = [];
        if (segment.latencyMs) parts.push(`Whisper ${segment.latencyMs}ms`);
        if (segment.translationProvider && showTrans) parts.push(segment.translationProvider);
        if (parts.length > 0) {
          this.metaLine.textContent = `${parts.join(' • ')} • Rê chuột vào từ để tra hoặc bấm để học câu`;
          this.metaLine.hidden = false;
        } else {
          this.metaLine.hidden = true;
        }
      }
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
              ${jp ? `<button type="button" class="jp-lc-mini-btn btn-h-speak" data-idx="${idx}" title="Nghe lại">🔊</button>` : ''}
              <button type="button" class="jp-lc-mini-btn btn-h-study" data-idx="${idx}" title="Học câu & Ngữ pháp JLPT">📖</button>
            </div>
          </div>
        `;
      }).join('');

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
    }

    setActiveState(state) {
      if (!state) return;
      if (state.active) {
        if (!this.ensureDOM()) return;
        this.isActive = true;
        this.isPaused = Boolean(state.paused);
        if (state.config) {
          this.config = { ...this.config, ...state.config };
        }
        this.wrapper.removeAttribute('hidden');
        this.applyAnchorPosition();
        this.syncControlsUI();
      } else {
        this.setInactive();
      }
    }

    setInactive() {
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
        document.addEventListener('fullscreenchange', () => this.repositionInsideMount());
        document.addEventListener('webkitfullscreenchange', () => this.repositionInsideMount());
      }

      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.addListener((msg) => {
          if (!msg) return;
          if (msg.action === 'LIVE_CAPTION_STATE') {
            this.setActiveState(msg.state);
          } else if (msg.action === 'LIVE_CAPTION_SUBTITLE') {
            if (!this.isActive) this.setActiveState({ active: true, paused: false });
            this.renderSegment(msg.segment, true);
          } else if (msg.action === 'LIVE_CAPTION_AUDIO_LEVEL') {
            this.updateAudioLevel(msg.level, msg.isSpeaking);
          } else if (msg.action === 'LIVE_CAPTION_ERROR') {
            this.showError(msg.error || 'Lỗi nhận diện âm thanh Whisper.');
          }
        });

        // Sync if page reloads while background capture is active
        chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_GET_STATE' }, (res) => {
          if (chrome.runtime.lastError) return;
          if (res && res.state && res.state.active) {
            this.setActiveState(res.state);
          }
        });
      }
    }

    getStyles() {
      return `
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Hiragino Sans", "Noto Sans JP", sans-serif; }
        .jp-lc-wrapper[hidden], [hidden] { display: none !important; }
        .jp-lc-wrapper {
          position: fixed;
          z-index: 2147483645;
          width: min(840px, calc(100vw - 24px));
          pointer-events: auto;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .jp-lc-card {
          background: rgba(9, 13, 24, 0.88);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          border: 1px solid rgba(56, 189, 248, 0.35);
          border-radius: 14px;
          box-shadow: 0 12px 34px rgba(0, 0, 0, 0.65);
          overflow: hidden;
          color: #f8fafc;
        }
        .jp-lc-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 6px 10px;
          background: rgba(15, 23, 42, 0.85);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          cursor: grab;
          user-select: none;
          flex-wrap: wrap;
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
        .jp-lc-error {
          padding: 7px 12px;
          background: rgba(239, 68, 68, 0.16);
          border-bottom: 1px solid rgba(239, 68, 68, 0.35);
          color: #fca5a5;
          font-size: 12px;
        }
        .jp-lc-body {
          padding: 10px 14px 11px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .jp-lc-primary-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .jp-lc-primary-text {
          flex: 1;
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
        .jp-lc-lang-tag {
          display: inline-block;
          font-size: 12px;
          margin-right: 6px;
          vertical-align: middle;
          user-select: none;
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
          display: flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }
        .jp-lc-secondary-text {
          font-size: 14.5px;
          line-height: 1.45;
          color: #fde68a;
          text-align: center;
          user-select: text;
          padding-top: 2px;
          border-top: 1px solid rgba(255, 255, 255, 0.06);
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
