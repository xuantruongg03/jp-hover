/**
 * Quick Floating Search Palette (Command Palette: Alt+S)
 * Thanh tra cứu nhanh tiếng Nhật nổi trên mọi trang web
 * Hỗ trợ tìm kiếm thời gian thực theo Kanji, Hiragana, Romaji, Hán-Việt và Nghĩa tiếng Việt
 * Tự động nhận diện câu và gọi API dịch trực tuyến (Google Translate / Gemini AI)
 * Tự động tra cứu trực tuyến khi từ điển nội bộ không có từ cần tìm
 * Hỗ trợ tra cứu ngược (Việt ➔ Nhật) và tra cứu xuôi (Nhật ➔ Việt)
 * Sử dụng Shadow DOM độc lập 100% để tránh xung đột CSS với mọi trang web
 */

class QuickSearchPalette {
  constructor() {
    this.isOpen = false;
    this.currentMode = 'auto'; // 'auto' | 'vi-ja' | 'ja-vi' | 'online'
    this.activeOnlineAbort = null;
    this.container = null;
    this.shadow = null;
    this.input = null;
    this.tagsContainer = null;
    this.modeBtns = null;
    this.resultsContainer = null;
    this.debounceTimer = null;
    this.lastActiveElement = null;
    this.escapeLock = null;
    this._lastToggleTime = 0;
    this._enabled = true;
    this._allowWhenDisabled = true;

    // Đồng bộ trạng thái bật/tắt tiện ích & chế độ mở độc lập từ bộ nhớ Chrome
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['jpSettings'], (res) => {
        if (res && res.jpSettings) {
          if (typeof res.jpSettings.enabled === 'boolean') {
            this._enabled = res.jpSettings.enabled;
          }
          if (typeof res.jpSettings.allowQuickSearchWhenDisabled === 'boolean') {
            this._allowWhenDisabled = res.jpSettings.allowQuickSearchWhenDisabled;
          }
        }
      });

      if (chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area === 'local' && changes.jpSettings && changes.jpSettings.newValue) {
            const nextSettings = changes.jpSettings.newValue;
            if (typeof nextSettings.allowQuickSearchWhenDisabled === 'boolean') {
              this._allowWhenDisabled = nextSettings.allowQuickSearchWhenDisabled;
            }
            const next = nextSettings.enabled !== false;
            this.setEnabled(next);
          }
        });
      }
    }

    this.initKeyListeners();
  }

  /**
   * Kiểm tra xem tiện ích có đang BẬT hay không
   */
  isEnabled() {
    if (typeof window !== 'undefined') {
      if (typeof window.__JP_EXTENSION_ENABLED__ === 'boolean') {
        return window.__JP_EXTENSION_ENABLED__;
      }
      if (window.__JP_SETTINGS__ && typeof window.__JP_SETTINGS__.enabled === 'boolean') {
        return window.__JP_SETTINGS__.enabled;
      }
    }
    return this._enabled !== false;
  }

  /**
   * Kiểm tra xem có cho phép mở bảng Tra cứu nhanh ngay cả khi TẮT tiện ích hay không
   */
  isAllowWhenDisabled() {
    if (typeof window !== 'undefined' && window.__JP_SETTINGS__ && typeof window.__JP_SETTINGS__.allowQuickSearchWhenDisabled === 'boolean') {
      return window.__JP_SETTINGS__.allowQuickSearchWhenDisabled;
    }
    return this._allowWhenDisabled !== false;
  }

  /**
   * Kiểm tra tổng hợp: Cho phép mở Quick Search nếu tiện ích đang BẬT hoặc cho phép mở độc lập
   */
  canOpen() {
    return this.isEnabled() || this.isAllowWhenDisabled();
  }

  /**
   * Cập nhật trạng thái bật/tắt trực tiếp
   */
  setEnabled(enabled) {
    this._enabled = !!enabled;
    if (!this.canOpen() && this.isOpen) {
      this.close();
    }
  }

  /**
   * Cập nhật tùy chọn mở độc lập khi tiện ích đang TẮT
   */
  setAllowWhenDisabled(allow) {
    this._allowWhenDisabled = allow !== false;
    if (!this.canOpen() && this.isOpen) {
      this.close();
    }
  }

  /**
   * Thoát ký tự HTML an toàn tuyệt đối chống XSS và tuân thủ Manifest V3
   */
  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Nhận diện văn bản nhập vào có phải là câu hoàn chỉnh hay không
   */
  isSentence(text) {
    if (!text || typeof text !== 'string') return false;
    const clean = text.trim();
    if (/[。！？!?\n]/.test(clean)) return true;
    if (clean.length >= 18) return true;
    if (/[ぁ-ヿ一-龯]/.test(clean)) {
      // A bare inflected word is useful as a dictionary lookup. Japanese
      // sentences can have no spaces, final punctuation or copula.
      const entry = typeof lookupJapaneseWord === 'function' && lookupJapaneseWord(clean);
      if (entry && (!entry.grammarTags.length || this.currentMode !== 'online')) return false;
      if (/(?:です|でした|ます|ました|ません|ませんでした|ください|でしょう|じゃない|ている|だった)(?:か|ね|よ|よね)?$/.test(clean)) return true;
      if (/.(?:より|から|まで|ので|けど|のほうが|の方が).+/.test(clean)) return true;
      if (/.[はがをへにでと].+/.test(clean) && /[ぁ-ん]$/.test(clean)) return true;
      if (/.[はがを].*[一-龯]/.test(clean)) return true;
    }
    const words = clean.split(/\s+/);
    if (words.length >= 4) return true;
    return false;
  }

  /**
   * Đảm bảo DOM đã được tạo và gắn an toàn vào trang qua Shadow DOM
   */
  ensureDOM() {
    if (this.container && document.contains(this.container) && this.shadow) return true;

    if (typeof document === 'undefined') return false;
    if (document.contentType && !document.contentType.includes('html') && !document.contentType.includes('xhtml')) {
      return false;
    }
    const parent = document.body || document.documentElement;
    if (!parent || !(parent instanceof HTMLElement)) return false;

    // Dọn dẹp root cũ nếu có phiên bản trước tồn tại để tránh xung đột DOM
    const oldRoot = document.getElementById('jp-quick-search-root');
    if (oldRoot && oldRoot !== this.container) {
      oldRoot.remove();
    }

    let root = document.createElement('div');
    if (!root || !root.style || typeof root.style.setProperty !== 'function') return false;
    root.id = 'jp-quick-search-root';
    root.setAttribute('hidden', '');
    root.style.setProperty('position', 'fixed', 'important');
    root.style.setProperty('inset', '0', 'important');
    root.style.setProperty('z-index', '2147483646', 'important');
    root.style.setProperty('display', 'none', 'important');
    root.style.setProperty('pointer-events', 'none', 'important');
    parent.appendChild(root);

    let shadow = root.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
      <style>
        ${this.getStyles()}
      </style>
      <div class="jp-qs-backdrop">
        <div class="jp-qs-modal" role="dialog" aria-modal="true">
          <!-- Ô tìm kiếm chính (Spotlight Header) -->
          <div class="jp-qs-header">
            <span class="jp-qs-icon" id="jp-qs-header-icon">🔍</span>
            <input type="text" class="jp-qs-input" placeholder="Nhập từ vựng, Romaji hoặc tiếng Việt (Esc để đóng)..." autofocus autocomplete="off" spellcheck="false" />
            <button class="jp-qs-close" title="Đóng (Esc)">✕</button>
          </div>

          <!-- Thanh công cụ: Chuyển đổi hướng tra cứu -->
          <div class="jp-qs-toolbar">
            <div class="jp-qs-mode-bar">
              <button type="button" class="jp-qs-mode-btn active" data-mode="auto" title="Tự động nhận diện">⚡ Tự động</button>
              <button type="button" class="jp-qs-mode-btn" data-mode="offline" title="Tra từ điển Nhật–Việt và dịch trên máy, không gửi nội dung lên mạng">Ngoại tuyến</button>
              <button type="button" class="jp-qs-mode-btn" data-mode="vi-ja" title="Gõ tiếng Việt tìm tiếng Nhật">Việt ➔ Nhật</button>
              <button type="button" class="jp-qs-mode-btn" data-mode="ja-vi" title="Gõ tiếng Nhật tìm tiếng Việt">Nhật ➔ Việt</button>
              <button type="button" class="jp-qs-mode-btn" data-mode="online" title="Dịch trực tuyến câu hoặc từ vựng qua Google Translate">🌐 Dịch trực tuyến</button>
              <button type="button" class="jp-qs-mode-btn" data-mode="ai" title="Trợ lý AI: Phân tích ngữ pháp JLPT & giải thích từ vựng">✨ AI Trợ lý</button>
            </div>
          </div>

          <!-- Khu vực hiển thị kết quả tìm kiếm -->
          <div class="jp-qs-results">
            <div class="jp-qs-empty">
              <div style="font-size:32px;margin-bottom:8px;">🔍</div>
              Gõ từ vựng tiếng Nhật hoặc tiếng Việt để tra cứu tức thì...
            </div>
          </div>

          <!-- Chân thanh công cụ hướng dẫn phím tắt -->
          <div class="jp-qs-footer">
            <div class="jp-qs-footer-keys">
              <span><kbd>Alt+S</kbd> Mở thanh tra</span>
              <span><kbd>Esc</kbd> Đóng</span>
              <span><kbd>Enter</kbd> Phát âm từ đầu</span>
            </div>
            <button type="button" class="jp-qs-footer-report-btn" id="jp-qs-footer-report" title="Báo lỗi từ sai hoặc góp ý tính năng">🚩 Báo lỗi / Góp ý</button>
          </div>
        </div>
      </div>
    `;

    this.container = root;
    this.shadow = shadow;
    this.input = shadow.querySelector('.jp-qs-input');
    this.modeBtns = shadow.querySelectorAll('.jp-qs-mode-btn');
    this.resultsContainer = shadow.querySelector('.jp-qs-results');

    // Sự kiện chuyển đổi hướng tra cứu (Mode buttons)
    this.modeBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = btn.getAttribute('data-mode');
        this.setMode(mode);
      });
    });

    // Sự kiện nút đóng
    const closeBtn = shadow.querySelector('.jp-qs-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      });
    }

    const backdrop = shadow.querySelector('.jp-qs-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          e.preventDefault();
          e.stopPropagation();
          this.close();
        }
      });
    }

    const footerReportBtn = shadow.querySelector('#jp-qs-footer-report');
    if (footerReportBtn) {
      footerReportBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const currentQ = this.input ? this.input.value.trim() : '';
        this.close();
        if (window.__JP_OPEN_FEEDBACK_MODAL) {
          window.__JP_OPEN_FEEDBACK_MODAL({
            category: currentQ ? 'wrong_reading' : 'suggestion',
            word: currentQ,
            source: 'Quick Search (Alt+S)'
          });
        }
      });
    }

    // Invalidate immediately, even during the debounce window. IME previews
    // must never replace the committed text or start a translation.
    const scheduleSearch = event => {
      this.cancelSearch();
      this.resultsContainer.replaceChildren();
      if (!this.input.value.trim()) return this.renderInitialEmptyState();
      if (event.isComposing || this.composing) return;
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        this.performSearch(this.input.value.trim());
      }, 150);
    };
    this.input.addEventListener('compositionstart', () => {
      this.composing = true;
      this.cancelSearch();
    });
    this.input.addEventListener('compositionend', event => {
      this.composing = false;
      if (this.isOpen) scheduleSearch(event);
    });
    this.input.addEventListener('input', scheduleSearch);

    // Clicking non-interactive parts of the palette must not return focus to the player.
    shadow.addEventListener('focusout', e => {
      if (e.relatedTarget && shadow.contains(e.relatedTarget)) return;
      queueMicrotask(() => {
        if (this.isOpen && this.container.isConnected && !this.shadow.activeElement) {
          this.input.focus({ preventScroll: true });
        }
      });
    });

    return true;
  }

  /**
   * Chuyển đổi hướng tra cứu (Tự động / Việt-Nhật / Nhật-Việt)
   */
  setMode(mode) {
    if (this.currentMode === mode) {
      this.input?.focus({ preventScroll: true });
      return;
    }
    this.currentMode = mode;
    this.cancelSearch();
    if (this.modeBtns) {
      this.modeBtns.forEach(btn => {
        if (btn.getAttribute('data-mode') === mode) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });
    }

    if (this.input) {
      if (mode === 'offline') {
        this.input.placeholder = 'Tra Nhật ⇄ Việt trên máy, nhập từ hoặc câu…';
      } else if (mode === 'vi-ja') {
        this.input.placeholder = 'Gõ từ tiếng Việt để tìm tiếng Nhật tương ứng...';
      } else if (mode === 'ja-vi') {
        this.input.placeholder = 'Nhập từ tiếng Nhật (Kanji, Kana hoặc Romaji)...';
      } else if (mode === 'online') {
        this.input.placeholder = 'Dịch trực tuyến câu hoặc từ ngữ qua Google Translate...';
      } else {
        this.input.placeholder = 'Nhập từ vựng, Romaji hoặc tiếng Việt (Esc để đóng)...';
      }
      this.input.focus();
    }

    if (this.input && this.input.value.trim()) {
      this.performSearch(this.input.value.trim());
    } else {
      this.renderInitialEmptyState();
    }
  }

  /**
   * Hiển thị trạng thái rỗng ban đầu phù hợp với chế độ
   */
  renderInitialEmptyState() {
    if (!this.resultsContainer) return;
    let hint = 'Gõ từ vựng tiếng Nhật, Romaji hoặc tiếng Việt để tra cứu tức thì...';
    if (this.currentMode === 'offline') {
      hint = '358.558 mục Nhật–Việt trên máy. Dịch câu đầy đủ cần gói Chrome hoặc mẫu ngữ pháp có sẵn.';
    } else if (this.currentMode === 'vi-ja') {
      hint = 'Gõ từ tiếng Việt để tìm từ tiếng Nhật tương ứng...';
    } else if (this.currentMode === 'ja-vi') {
      hint = 'Gõ từ tiếng Nhật (Kanji, Kana, Romaji) để tra nghĩa...';
    } else if (this.currentMode === 'online') {
      hint = 'Nhập câu hoặc văn bản bất kỳ để dịch trực tuyến qua Google Translate...';
    } else if (this.currentMode === 'ai') {
      hint = 'Gõ câu hoặc từ vựng tiếng Nhật để AI phân tích cấu trúc, ngữ pháp JLPT và giải thích chi tiết...';
    }

    this.resultsContainer.innerHTML = `
      <div class="jp-qs-empty">
        <div style="font-size:32px;margin-bottom:8px;">🔍</div>
        ${this.escapeHtml(hint)}
        ${this.currentMode === 'offline' ? `<div class="jp-qs-credit">
          Nghĩa Việt từ <a href="https://github.com/bunchaway/tu-dien-nhat-viet" target="_blank" rel="noopener noreferrer">Bunchaway</a>
          · Cách đọc và từ loại từ <a href="https://www.edrdg.org/edrdg/licence.html" target="_blank" rel="noopener noreferrer">JMdict / EDRDG</a>
          · Đã biên tập theo <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>
        </div>` : ''}
      </div>
    `;
  }

  // Installed at document_start, before players register window capture listeners.
  // Stop propagation, not native editing (Space, clipboard, IME, cursor movement).
  initKeyListeners() {
    const held = new Set();
    const onKey = e => {
      const key = e.code || e.key;
      const down = e.type === 'keydown';
      const released = e.type === 'keyup';
      if (this.isOpen && !this.container?.isConnected) this.close();
      if (released) {
        if (held.delete(key) || this.isOpen) e.stopImmediatePropagation();
        if (key === 'Escape' && this.escapeLock?.closeOnKeyUp) {
          e.preventDefault();
          this.close();
        }
        return;
      }
      if (!down) {
        if (this.isOpen || held.has(key)) e.stopImmediatePropagation();
        return;
      }
      if (!this.isOpen && !e.repeat) held.delete(key);
      if (!this.isOpen && held.has(key)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      const isAltS = e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 's' || e.key === 'S' || e.code === 'KeyS');
      const isCtrlShiftF = e.ctrlKey && e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F' || e.code === 'KeyF');
      const toggle = isAltS || isCtrlShiftF;
      if (!this.isOpen && !(toggle && this.canOpen())) return;
      held.add(key);
      e.stopImmediatePropagation();
      if (e.isComposing || e.keyCode === 229) return;
      if (toggle) {
        e.preventDefault();
        if (!e.repeat) this.toggle();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        // Chrome checks Keyboard Lock again on native Escape keyup. Unlocking
        // on keydown lets the same keystroke take the video out of fullscreen.
        if (this.escapeLock) this.escapeLock.closeOnKeyUp = true;
        else this.close();
      } else if (e.key === 'Enter' && this.shadow.activeElement === this.input) {
        e.preventDefault();
        if (!e.repeat) this.resultsContainer.querySelector('.jp-qs-card .btn-speak')?.click();
      } else if (e.key === 'Tab') {
        const controls = [...this.shadow.querySelectorAll('input, button, a[href], [tabindex]')]
          .filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length);
        const index = controls.indexOf(this.shadow.activeElement);
        e.preventDefault();
        const next = (index + (e.shiftKey ? -1 : 1) + controls.length) % controls.length;
        (controls[next] || this.input).focus();
      } else if (!this.shadow.activeElement) {
        // Never let a keyboard event targeted at the underlying video activate it.
        e.preventDefault();
        this.input.focus({ preventScroll: true });
      }
    };
    for (const type of ['keydown', 'keypress', 'keyup']) {
      window.addEventListener(type, onKey, true);
    }
    window.addEventListener('blur', () => {
      held.clear();
      // Switching windows while holding Escape can lose the matching keyup.
      if (this.escapeLock?.closeOnKeyUp) this.close();
    });
    document.addEventListener('fullscreenchange', () => {
      if (!this.isOpen) return;
      // Chrome can consume Escape itself when Keyboard Lock is unavailable.
      // Never leave the palette open on top of the normal page in that case.
      if (!document.fullscreenElement) {
        this.close();
        return;
      }
      this.mountPalette();
      this.input.focus({ preventScroll: true });
      this.lockFullscreenEscape();
    });
    window.addEventListener('pagehide', () => {
      if (this.isOpen) this.close();
    });
    window.addEventListener('focusin', e => {
      if (this.isOpen && this.container?.isConnected && !e.composedPath().includes(this.container)) {
        this.input.focus({ preventScroll: true });
      }
    }, true);
  }

  /**
   * Mở hoặc đóng Palette (có debounce chống nhảy double-toggle)
   */
  toggle(forceAllow = false) {
    const now = Date.now();
    if (this._lastToggleTime && now - this._lastToggleTime < 280) {
      return;
    }

    if (this.isOpen) {
      this._lastToggleTime = now;
      this.close();
      return;
    }

    // Nếu Extension đang TẮT và chưa bật tùy chọn mở độc lập thì không mở
    if (!forceAllow && !this.canOpen()) {
      return;
    }

    this._lastToggleTime = now;
    this.open(forceAllow);
  }

  focusSearchInput() {
    if (!this.input) return;
    this.input.focus({ preventScroll: true });
    // Select once. Delayed select() calls used to overwrite the first few keystrokes.
    this.input.select();
  }

  mountPalette() {
    const player = document.fullscreenElement;
    const parent = player && player.tagName !== 'VIDEO' ? player : document.body || document.documentElement;
    if (parent && this.container.parentNode !== parent) parent.appendChild(this.container);
  }

  // In fullscreen Chrome handles Esc before DOM keydown unless the page
  // requests that key explicitly. Only hold it for the lifetime of the palette.
  async lockFullscreenEscape() {
    if (!this.isOpen || !document.fullscreenElement || this.escapeLock) return;
    const keyboard = navigator.keyboard;
    if (!keyboard?.lock || !keyboard.unlock) return;
    const request = { keyboard };
    this.escapeLock = request;
    try {
      await keyboard.lock(['Escape']);
      // The popup may have closed while the request was pending.
      if (!this.escapeLock) keyboard.unlock();
    } catch (_) {
      if (this.escapeLock === request) this.escapeLock = null;
    }
  }

  releaseFullscreenEscape() {
    const request = this.escapeLock;
    this.escapeLock = null;
    if (request) request.keyboard.unlock();
  }

  open(forceAllow = false) {
    if (!forceAllow && !this.canOpen()) return;
    if (!this.ensureDOM()) return;

    // Restore keyboard control to the player or editor when the palette closes.
    const active = document.activeElement;
    this.lastActiveElement = active && active !== document.body && active !== document.documentElement ? active : null;

    this.mountPalette();
    this.container.removeAttribute('hidden');
    this.container.style.setProperty('display', 'block', 'important');
    this.container.style.setProperty('pointer-events', 'auto', 'important');
    this.isOpen = true;

    this.lockFullscreenEscape();
    this.focusSearchInput();
    if (this.input.value.trim() && (!this.resultsContainer.childElementCount ||
        this.resultsContainer.querySelector('.jp-qs-loading-card'))) this.performSearch(this.input.value.trim());
  }

  close() {
    this.cancelSearch();
    this.composing = false;
    this.isOpen = false;
    this.releaseFullscreenEscape();
    if (this.container) {
      this.container.setAttribute('hidden', '');
      this.container.style.setProperty('display', 'none', 'important');
      this.container.style.setProperty('pointer-events', 'none', 'important');
    }
    const prevEl = this.lastActiveElement;
    this.lastActiveElement = null;
    if (prevEl?.isConnected) prevEl.focus?.({ preventScroll: true });
  }

  cancelSearch() {
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
    this.activeOnlineAbort?.abort();
    this.activeOnlineAbort = null;
  }

  beginRequest() {
    this.cancelSearch();
    this.activeOnlineAbort = new AbortController();
    return this.activeOnlineAbort.signal;
  }

  get localOnly() {
    return this.currentMode === 'offline' || (this.currentMode !== 'online' &&
      (navigator.onLine === false || window.__JP_SETTINGS__?.enableOnlineFallback === false));
  }

  async performSearch(query) {
    this.cancelSearch();
    this.resultsContainer.scrollTop = 0;
    const cleanQuery = (query || '').trim().normalize('NFC');
    if (!cleanQuery) {
      this.renderInitialEmptyState();
      return;
    }

    // Chế độ dịch trực tuyến chuyên dụng
    if (this.currentMode === 'online') {
      if (typeof offlineJapanese !== 'undefined' && /[一-龯]/.test(cleanQuery) && this.isSentence(cleanQuery)) {
        const signal = this.beginRequest();
        await offlineJapanese.prepare(cleanQuery, signal);
        if (signal.aborted) return;
      }
      this.performOnlineSearch(cleanQuery);
      return;
    }

    // Chế độ Trợ lý AI chuyên sâu (Ngữ pháp & Giải thích)
    if (this.currentMode === 'ai') {
      this.performAiSearch(cleanQuery);
      return;
    }

    const isViDetected = typeof isVietnameseQuery === 'function' 
      ? isVietnameseQuery(cleanQuery) 
      : /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(cleanQuery);
    
    const signal = this.beginRequest();
    this.resultsContainer.innerHTML = '<div class="jp-qs-loading-card">Đang tra từ điển trên máy…</div>';
    const terms = typeof offlineJapanese !== 'undefined' ? await offlineJapanese.prepare(cleanQuery, signal) : [];
    if (signal.aborted) return;
    const isReverse = this.currentMode === 'vi-ja' ||
      (this.currentMode !== 'ja-vi' && isViDetected && !terms.some(x => x.score >= 186));

    if (isReverse) {
      this.performReverseSearch(cleanQuery, terms);
    } else {
      this.performStandardSearch(cleanQuery, terms);
    }
  }

  /**
   * Chế độ dịch trực tuyến trực tiếp qua Google Translate
   */
  performOnlineSearch(query) {
    const isVi = typeof isVietnameseQuery === 'function' 
      ? isVietnameseQuery(query) 
      : /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(query);

    this.resultsContainer.innerHTML = `
      <div class="jp-qs-online-slot" id="jp-qs-online-slot">
        <div class="jp-qs-loading-card">
          <span style="font-size:18px;">🌐</span>
          <span>Đang dịch trực tuyến "${this.escapeHtml(query)}" qua Google Translate...</span>
        </div>
      </div>
    `;

    if (this.isSentence(query)) {
      if (!isVi) return this.performStandardSearch(query);
      this.fetchOnlineSentence(query, 'vi-ja');
    } else if (isVi) {
      this.fetchOnlineReverse(query);
    } else {
      this.fetchOnlineStandardWord(query);
    }
  }

  /**
   * Chế độ phân tích ngữ pháp JLPT & giải thích từ vựng thông minh qua AI đa nền tảng
   */
  async performAiSearch(query) {
    if (!query) return;
    this.resultsContainer.innerHTML = `
      <div class="jp-qs-loading-card" style="border: 1px solid rgba(168, 85, 247, 0.35);">
        <span style="font-size:20px;">🧠</span>
        <span>Đang kết nối AI để phân tích "${this.escapeHtml(query)}"...</span>
      </div>
    `;

    const aiService = window.japaneseAiService || (typeof japaneseAiService !== 'undefined' ? japaneseAiService : null);
    if (!aiService) {
      this.resultsContainer.innerHTML = `
        <div class="jp-qs-empty">
          <div style="font-size:24px;color:#ef4444;margin-bottom:6px;">⚠️ AI Service chưa sẵn sàng</div>
        </div>
      `;
      return;
    }

    const isSent = this.isSentence(query);
    const task = isSent ? 'grammar' : 'explain_word';
    const signal = this.beginRequest();
    const res = await aiService.request({ task, text: query });
    if (signal.aborted) return;

    if (res && res.success && res.result) {
      const formatted = aiService.formatMarkdown(res.result);
      const providerLabel = `✨ ${res.providerName || 'AI'} (${res.model || ''})`;

      this.resultsContainer.innerHTML = `
        <div class="jp-qs-section-title">🧠 Trí tuệ Nhân tạo (${isSent ? 'Phân tích ngữ pháp câu' : 'Giải thích từ vựng & ví dụ'})</div>
        <div class="jp-qs-card jp-qs-ai-result-card" style="border:1px solid rgba(168, 85, 247, 0.4);flex-direction:column;align-items:stretch;gap:8px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:8px;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="jp-api-badge ai">${this.escapeHtml(providerLabel)}</span>
              <span style="font-size:12px;color:#94a3b8;">${isSent ? 'Phân tích JLPT' : 'Từ vựng'}</span>
            </div>
            <div class="jp-qs-actions">
              <button class="jp-qs-action-btn btn-speak" title="Phát âm truy vấn" data-text="${this.escapeHtml(query)}">🔊</button>
              <button class="jp-qs-action-btn btn-copy" title="Sao chép kết quả">📋</button>
            </div>
          </div>
          <div class="jp-qs-ai-body" style="font-size:12.5px;line-height:1.6;color:#f1f5f9;max-height:420px;overflow-y:auto;padding-right:4px;">
            ${formatted}
          </div>
        </div>
      `;

      // Gắn sự kiện copy và audio
      const card = this.resultsContainer.querySelector('.jp-qs-ai-result-card');
      if (card) {
        const copyBtn = card.querySelector('.btn-copy');
        if (copyBtn) {
          copyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            navigator.clipboard.writeText(res.result).then(() => {
              copyBtn.textContent = '✓';
              setTimeout(() => { copyBtn.textContent = '📋'; }, 1500);
            });
          });
        }
        const speakBtn = card.querySelector('.btn-speak');
        if (speakBtn) {
          speakBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof japaneseAudio !== 'undefined') {
              japaneseAudio.speak(query);
            }
          });
        }
      }
    } else {
      const err = res?.error || 'Không kết nối được AI';
      this.resultsContainer.innerHTML = `
        <div class="jp-qs-empty">
          <div style="font-size:24px;margin-bottom:8px;">⚠️</div>
          <div style="color:#f87171;font-weight:600;margin-bottom:6px;">Lỗi kết nối AI: ${this.escapeHtml(err)}</div>
          <div style="font-size:12px;color:#94a3b8;line-height:1.5;">
            Hãy mở cài đặt Extension (Alt+J) để kiểm tra API Key (Google Gemini, OpenAI, Claude, DeepSeek, Groq...) hoặc chọn nhà cung cấp AI phù hợp.
          </div>
        </div>
      `;
    }
  }

  /**
   * Gọi API Google Translate thông qua Background Service Worker hoặc Engine để vượt CSP trên ChatGPT/YouTube
   */
  async requestTranslation(text, sl = 'ja', tl = 'vi', signal = null) {
    const engine = window.japaneseEngine || (typeof japaneseEngine !== 'undefined' ? japaneseEngine : null);
    if (engine && engine.callGoogleTranslateAPI) {
      return await engine.callGoogleTranslateAPI(text, sl, tl, signal);
    }
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        const bgRes = await new Promise((resolve) => {
          chrome.runtime.sendMessage({ action: 'GOOGLE_TRANSLATE_API', text, sl, tl }, (response) => {
            if (chrome.runtime.lastError || !response || !response.success) resolve(null);
            else resolve(response.data);
          });
        });
        if (bgRes) return bgRes;
      } catch (_) {}
    }
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=bd&dt=rm&q=${encodeURIComponent(text)}`;
      const res = await fetch(url, { signal });
      if (res && res.ok) return await res.json();
    } catch (_) {}
    return null;
  }

  extraMeanings(item) {
    if (!item.extra) return '';
    return `<details class="jp-qs-extra"><summary>Thêm nghĩa từ Bunchaway</summary>${this.escapeHtml(item.extra)}</details>`;
  }

  kanjiCard(char, entry) {
    const kanji = this.escapeHtml(char);
    return `<div class="jp-qs-card jp-qs-kanji-card" data-word="${kanji}" title="Sao chép chữ Hán">
      <div class="jp-qs-kanji-header">
        <div class="jp-qs-kanji-big">${kanji}</div>
        <div class="jp-qs-kanji-info">
          <div class="jp-qs-kanji-hv">${this.escapeHtml(entry.hv || '')}</div>
          <div class="jp-qs-kanji-meaning">${this.escapeHtml(entry.m || '')}</div>
          <div class="jp-qs-kanji-readings">
            ${entry.on && entry.on !== '—' ? `<span class="tag-on">On · ${this.escapeHtml(entry.on)}</span>` : ''}
            ${entry.kun && entry.kun !== '—' ? `<span class="tag-kun">Kun · ${this.escapeHtml(entry.kun)}</span>` : ''}
          </div>
        </div>
        ${window.__JP_OPEN_STROKE_MODAL ? `<button type="button" class="jp-qs-stroke-btn" data-kanji="${kanji}">Nét viết</button>` : ''}
      </div>
    </div>`;
  }

  /**
   * Tra cứu ngược: Tiếng Việt ➔ Tiếng Nhật
   * Tự động nhận diện câu hoặc từ đơn. Chỉ gọi API online khi từ điển không có kết quả.
   */
  performReverseSearch(query, terms = []) {
    const isSent = this.isSentence(query) && !terms.length;
    const revData = (!isSent && typeof lookupVietnameseToJapanese === 'function')
      ? lookupVietnameseToJapanese(query, 35)
      : { words: [] };

    if (terms.length) revData.words = offlineJapanese.merge(revData.words, terms);
    let html = '';
    if (isSent) {
      html += `
        <div class="jp-qs-online-slot" id="jp-qs-online-slot">
          <div class="jp-qs-loading-card">
            <span style="font-size:18px;">🌐</span>
            <span>Đang dịch câu tiếng Việt sang tiếng Nhật…</span>
          </div>
        </div>
      `;
      this.resultsContainer.innerHTML = html;
      this.fetchOnlineSentence(query, 'vi-ja');
      return;
    }

    // Danh sách từ vựng tiếng Nhật tương ứng từ từ điển nội bộ
    const kanji = (revData.kanji || []).filter(item => item.score >= 90);
    if (revData.words.length || kanji.length) {
      if (kanji.length) {
        html += '<div class="jp-qs-section-title">Chữ Hán theo âm Hán Việt</div>';
        for (const item of kanji) html += this.kanjiCard(item.char, item);
      }
      if (revData.words.length) html += `<div class="jp-qs-section-title">📚 Từ vựng tiếng Nhật tương ứng (${revData.words.length})</div>`;
      revData.words.forEach(item => {
        const romaji = typeof toRomaji === 'function' ? toRomaji(item.r || '') : '';
        const showReading = item.r && item.r !== item.word;
        html += `
          <div class="jp-qs-card" data-word="${this.escapeHtml(item.word)}" data-reading="${this.escapeHtml(item.r || '')}" data-meaning="${this.escapeHtml(item.m || '')}" title="Bấm vào thẻ để sao chép từ">
            <div class="jp-qs-card-left">
              <div class="jp-qs-word-title">
                <span class="jp-qs-vocab">${this.escapeHtml(item.word)}</span>
                ${showReading ? `<span class="jp-qs-reading">${this.escapeHtml(item.r)}</span>` : ''}
                ${romaji ? `<span class="jp-qs-romaji">${this.escapeHtml(romaji)}</span>` : ''}
              </div>
              <div class="jp-qs-meaning">💡 ${this.escapeHtml(item.m || '')}</div>
                ${this.extraMeanings(item)}
              ${item.t ? `<div class="jp-qs-type-badge">${this.escapeHtml(item.t)}</div>` : ''}
            </div>
            <div class="jp-qs-actions">
              <button class="jp-qs-action-btn btn-speak" title="Phát âm tiếng Nhật">🔊</button>
              <button class="jp-qs-action-btn btn-copy" title="Sao chép từ">📋</button>
              <button class="jp-qs-action-btn btn-save" title="Lưu vào Sổ tay từ vựng">⭐</button>
              <button class="jp-qs-action-btn btn-anki" title="Thêm vào Anki (Desktop)">📥 Anki</button>
              <button class="jp-qs-action-btn btn-ai" title="Hỏi AI phân tích & giải thích">✨</button>
              <button class="jp-qs-action-btn btn-report" title="Báo lỗi từ sai / Sửa nhanh">🚩</button>
            </div>
          </div>
        `;
      });

      // Tùy chọn tra cứu online thủ công ở cuối danh sách kết quả nội bộ
      if (!this.localOnly) html += `
        <div class="jp-qs-manual-online-bar">
          <button type="button" class="jp-qs-manual-online-btn" id="jp-qs-btn-search-online" data-query="${this.escapeHtml(query)}" data-dir="vi-ja">
            🌐 Tra cứu trực tuyến "${this.escapeHtml(query)}" qua Google Translate
          </button>
        </div>
        <div class="jp-qs-online-slot" id="jp-qs-online-slot" style="display:none;"></div>
      `;

      this.resultsContainer.innerHTML = html;
      this.bindCardEvents();
    } else {
      if (this.localOnly) return this.showLocalMiss(query, 'vi-ja');
      html += `
        <div class="jp-qs-online-slot" id="jp-qs-online-slot">
          <div class="jp-qs-loading-card">
            <span style="font-size:18px;">🌐</span>
            <span>Từ "${this.escapeHtml(query)}" chưa có trong từ điển nội bộ. Đang tự động tra cứu trực tuyến qua Google Translate...</span>
          </div>
        </div>
      `;
      this.resultsContainer.innerHTML = html;
      this.fetchOnlineReverse(query);
    }
  }

  /**
   * Gọi API trực tuyến dịch Việt ➔ Nhật và cập nhật slot trên giao diện
   */
  async fetchOnlineReverse(query) {
    const engine = window.japaneseEngine || (typeof japaneseEngine !== 'undefined' ? japaneseEngine : null);
    const signal = this.beginRequest();

    try {
      let res = null;
      if (engine && engine.translateVietnameseToJapanese) {
        res = await engine.translateVietnameseToJapanese(query, signal);
        if (signal.aborted) return;
      }

      // Dùng requestTranslation (hỗ trợ Background Proxy vượt CSP trên ChatGPT/YouTube)
      if (!res || !res.japanese) {
        const data = await this.requestTranslation(query, 'vi', 'ja', signal);
        if (data) {
          let translation = '';
          let onlineRomaji = '';
          const synonyms = [];
          if (data[0] && Array.isArray(data[0])) {
            translation = data[0].map(item => item[0]).filter(Boolean).join('').trim();
            const romajiItem = data[0].find(item => item && item[3]);
            if (romajiItem && romajiItem[3]) {
              onlineRomaji = romajiItem[3];
            }
          }
          if (data[1] && Array.isArray(data[1])) {
            for (const posGroup of data[1]) {
              if (posGroup && Array.isArray(posGroup[1])) {
                posGroup[1].slice(0, 4).forEach(syn => {
                  if (syn && !synonyms.includes(syn) && syn !== translation) {
                    synonyms.push(syn);
                  }
                });
              }
            }
          }
          let reading = '';
          if (onlineRomaji && typeof romajiToHiragana === 'function') {
            reading = romajiToHiragana(onlineRomaji);
          }
          if (translation) {
            res = { japanese: translation, reading, romaji: onlineRomaji, synonyms };
          }
        }
      }

      if (signal.aborted) return;
      if (!res || !res.japanese) {
        throw new Error('No reverse translation');
      }

      const slot = this.resultsContainer.querySelector('#jp-qs-online-slot');
      if (!slot) return;

      const readingText = res.reading || '';
      const romajiText = res.romaji || '';
      const showReading = readingText && readingText !== res.japanese;

      slot.innerHTML = `
        <div class="jp-qs-card jp-qs-reverse-card" data-word="${this.escapeHtml(res.japanese)}" data-reading="${this.escapeHtml(readingText)}" data-meaning="${this.escapeHtml(query)}" title="Bấm vào thẻ để sao chép từ">
          <div class="jp-qs-card-left">
            <div class="jp-qs-reverse-badge">
              <span>🌐 Bản dịch trực tuyến</span>
            </div>
            <div class="jp-qs-word-title">
              <span class="jp-qs-vocab jp-qs-vocab-hero">${this.escapeHtml(res.japanese)}</span>
              ${showReading ? `<span class="jp-qs-reading">${this.escapeHtml(readingText)}</span>` : ''}
              ${romajiText ? `<span class="jp-qs-romaji">${this.escapeHtml(romajiText)}</span>` : ''}
            </div>
            <div class="jp-qs-meaning" style="font-size:14px;color:#f1f5f9;margin-top:2px;">💡 ${this.escapeHtml(query)}</div>
          </div>
          <div class="jp-qs-actions">
            <button class="jp-qs-action-btn btn-speak" title="Phát âm tiếng Nhật">🔊</button>
            <button class="jp-qs-action-btn btn-copy" title="Sao chép từ tiếng Nhật">📋</button>
            <button class="jp-qs-action-btn btn-save" title="Lưu vào Sổ tay từ vựng">⭐</button>
            <button class="jp-qs-action-btn btn-anki" title="Thêm vào Anki (Desktop)">📥 Anki</button>
            <button class="jp-qs-action-btn btn-ai" title="Hỏi AI phân tích & giải thích">✨</button>
            <button class="jp-qs-action-btn btn-report" title="Báo lỗi từ sai / Sửa nhanh">🚩</button>
          </div>
        </div>
      `;

      const newCard = slot.querySelector('.jp-qs-reverse-card');
      if (newCard) {
        this.bindEventsToCard(newCard);
      }
    } catch (e) {
      if (signal.aborted || e.name === 'AbortError') return;
      const slot = this.resultsContainer.querySelector('#jp-qs-online-slot');
      if (slot && slot.querySelector('.jp-qs-loading-card')) {
        slot.innerHTML = `
          <div class="jp-qs-empty">
            <div style="font-size:28px;margin-bottom:6px;">🤔</div>
            Không tìm thấy từ tiếng Nhật tương ứng cho "<strong>${this.escapeHtml(query)}</strong>".<br/>
            <small style="color:#64748b;font-size:12px;margin-top:4px;display:inline-block;">
              Hãy thử kiểm tra lại chính tả hoặc chuyển sang chế độ Nhật ➔ Việt nếu muốn gõ Romaji.
            </small>
          </div>
        `;
      }
    }
  }

  showLocalMiss(query, direction) {
    this.resultsContainer.innerHTML = '<div id="jp-qs-online-slot"><div class="jp-qs-loading-card">Đang kiểm tra gói dịch trên máy…</div></div>';
    return this.fetchOnlineSentence(query, direction);
  }

  async fetchOnlineSentence(query, direction) {
    const engine = window.japaneseEngine;
    const signal = this.beginRequest();
    const slot = this.resultsContainer.querySelector('#jp-qs-online-slot');
    if (!slot) return;
    const isViToJa = direction === 'vi-ja';
    try {
      const s = window.__JP_SETTINGS__ || {};
      const onlineOnly = this.currentMode === 'online';
      const useGoogle = onlineOnly || s.aiEnableSentenceTranslate === false;
      let result;
      if (engine?.translateSentence) {
        result = await engine.translateSentence(query, {
          direction, signal, onlineOnly, localOnly: this.localOnly,
          engine: useGoogle ? 'google' : s.translationEngine || 'google',
          apiKey: s.aiApiKey || s.geminiApiKey || '',
          provider: s.aiProvider || 'gemini',
          model: s.aiModel || 'gemini-flash-latest',
          customEndpoint: s.aiCustomEndpoint || ''
        });
      } else if (!this.localOnly) {
        const [sl, tl] = direction.split('-');
        const data = await this.requestTranslation(query, sl, tl, signal);
        const meaning = data?.[0]?.map(item => item?.[0]).filter(Boolean).join(isViToJa ? '' : ' ').trim();
        result = { meaning, provider: 'Google Translate' };
      }
      if (signal.aborted || !slot.isConnected) return;
      if (!result?.meaning) throw new Error('Empty translation');
      const japaneseText = isViToJa ? result.meaning : query;
      const vietnameseText = isViToJa ? query : result.meaning;
      const comparison = result.explanation || engine?.analyzeComparison?.(japaneseText)?.explanation;
      slot.innerHTML = `
        <div class="jp-qs-card jp-qs-hero-card" data-word="${this.escapeHtml(japaneseText)}" data-reading="" data-meaning="${this.escapeHtml(vietnameseText)}" title="Bấm vào thẻ để sao chép câu tiếng Nhật">
          <div class="jp-qs-card-left">
            <div class="jp-qs-hero-top">
              <span class="jp-qs-hero-badge">${this.escapeHtml(result.provider || 'Dịch câu')}</span>
            </div>
            <div class="jp-qs-hero-target">${this.escapeHtml(result.meaning)}</div>
            <div class="jp-qs-hero-source">${this.escapeHtml(query)}</div>
            ${comparison ? `<div class="jp-qs-hero-sub">${this.escapeHtml(comparison)}</div>` : ''}
          </div>
          <div class="jp-qs-actions">
            <button class="jp-qs-action-btn btn-speak" title="Phát âm tiếng Nhật">🔊</button>
            <button class="jp-qs-action-btn btn-copy" title="Sao chép câu tiếng Nhật">📋</button>
            <button class="jp-qs-action-btn btn-save" title="Lưu vào Sổ tay từ vựng">⭐</button>
            <button class="jp-qs-action-btn btn-anki" title="Thêm vào Anki (Desktop)">📥 Anki</button>
            <button class="jp-qs-action-btn btn-ai" title="Hỏi AI phân tích & giải thích">✨</button>
          </div>
        </div>
      `;
      this.bindEventsToCard(slot.querySelector('.jp-qs-hero-card'));
    } catch (e) {
      if (signal.aborted || !slot.isConnected) return;
      slot.innerHTML = this.localOnly
        ? '<div class="jp-qs-empty">Chưa có bản dịch trên máy. Để dịch cả câu, mở tiện ích và chọn <b>Tải gói dịch Chrome</b> khi có mạng.</div>'
        : '<div class="jp-qs-empty">Chưa dịch được cả câu. Kiểm tra kết nối và thử lại.</div>';
    }
  }

  // Use the same token boundaries and contextual readings as the video overlay.
  extractWordsFromSentence(sentence) {
    const engine = window.japaneseEngine;
    if (!engine?.tokenizeJapanese || typeof lookupJapaneseWord !== 'function') return [];
    const words = [], seen = new Set();
    for (const token of engine.tokenizeJapanese(sentence.slice(0, 240))) {
      if (!token.isJapanese) continue;
      const entry = lookupJapaneseWord(token.word);
      if (!entry || entry.pos === 'aux') continue;
      const info = engine.analyze(token.word, sentence, token.start);
      if (!info?.meaning) continue;
      const key = [token.word, info.reading, info.meaning].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const inflected = entry.grammarTags.length > 0;
      const base = info.baseWord !== token.word ? info.baseWord : '';
      const label = [base, inflected ? info.grammarForm : info.type].filter(Boolean).join(' · ');
      words.push({ word: token.word, r: info.reading, t: label,
        m: inflected ? info.meaning.replace(/^\[Gốc: [^\]]+\]:\s*/, '') : info.meaning });
      if (words.length === 12) break;
    }
    return words;
  }

  performStandardSearch(query, terms = []) {
    if (this.isSentence(query) && !terms.some(x => x.word === query)) {
      let html = `
        <div class="jp-qs-online-slot" id="jp-qs-online-slot">
          <div class="jp-qs-loading-card">Đang dịch cả câu…</div>
        </div>
      `;
      const suggestion = window.japaneseEngine?.suggestPlaceSpelling?.(query);
      if (suggestion) {
        html += `<button type="button" class="jp-qs-suggestion">
          <span>Nếu bạn muốn nói ${this.escapeHtml(suggestion.name)}, dùng <b>${this.escapeHtml(suggestion.word)}</b> (${this.escapeHtml(suggestion.reading)})</span>
          <span>${this.escapeHtml(suggestion.meaning)} ↗</span>
        </button>`;
      }
      const extractedWords = this.extractWordsFromSentence(query);
      if (extractedWords.length > 0) {
        html += `<div class="jp-qs-section-title">Từ và ngữ pháp trong câu</div>`;
        extractedWords.forEach(item => {
          const romaji = typeof toRomaji === 'function' ? toRomaji(item.r || '') : '';
          const showReading = item.r && item.r !== item.word;
          html += `
            <div class="jp-qs-card" data-word="${this.escapeHtml(item.word)}" data-reading="${this.escapeHtml(item.r || '')}" data-meaning="${this.escapeHtml(item.m || '')}" title="Bấm vào thẻ để sao chép từ">
              <div class="jp-qs-card-left">
                <div class="jp-qs-word-title">
                  <span class="jp-qs-vocab">${this.escapeHtml(item.word)}</span>
                  ${showReading ? `<span class="jp-qs-reading">${this.escapeHtml(item.r)}</span>` : ''}
                  ${romaji ? `<span class="jp-qs-romaji">${this.escapeHtml(romaji)}</span>` : ''}
                </div>
                <div class="jp-qs-meaning">${this.escapeHtml(item.m || '')}</div>
                ${item.t ? `<div class="jp-qs-type-badge">${this.escapeHtml(item.t)}</div>` : ''}
              </div>
              <div class="jp-qs-actions">
                <button class="jp-qs-action-btn btn-speak" title="Phát âm tiếng Nhật">🔊</button>
                <button class="jp-qs-action-btn btn-copy" title="Sao chép từ">📋</button>
                <button class="jp-qs-action-btn btn-save" title="Lưu vào Sổ tay từ vựng">⭐</button>
                <button class="jp-qs-action-btn btn-anki" title="Thêm vào Anki (Desktop)">📥 Anki</button>
              </div>
            </div>
          `;
        });
      }

      this.resultsContainer.innerHTML = html;
      this.bindCardEvents();
      if (suggestion) {
        this.resultsContainer.querySelector('.jp-qs-suggestion').addEventListener('click', () => {
          this.input.value = suggestion.text;
          this.input.focus();
          this.performSearch(suggestion.text);
        });
      }
      this.fetchOnlineSentence(query, 'ja-vi');
      return;
    }

    const core = typeof searchJapaneseDictionary === 'function' ? searchJapaneseDictionary(query) : [];
    const matches = terms.length ? offlineJapanese.merge(core, terms) : core;
    const kanji = query.length === 1 && typeof KANJI_DATA !== 'undefined' && KANJI_DATA[query];

    // 3. Nếu từ điển nội bộ không có từ này -> Kiểm tra nếu là tiếng Việt trước khi tra online
    if (!kanji && matches.length === 0) {
      // Tự động nhận diện nếu người dùng gõ tiếng Việt ở chế độ Auto
      if (['auto', 'offline'].includes(this.currentMode) && !/[ぁ-ヿ一-龯]/.test(query)) {
        const revCheck = typeof lookupVietnameseToJapanese === 'function' ? lookupVietnameseToJapanese(query, 5) : null;
        if (revCheck?.words.length || revCheck?.kanji.some(item => item.score >= 90)) {
          this.performReverseSearch(query);
          return;
        }
      }

      if (this.localOnly) return this.showLocalMiss(query, 'ja-vi');
      this.resultsContainer.innerHTML = `
        <div class="jp-qs-online-slot" id="jp-qs-online-slot">
          <div class="jp-qs-loading-card">
            <span style="font-size:18px;">🌐</span>
            <span>Từ "${this.escapeHtml(query)}" chưa có trong từ điển nội bộ. Đang tự động tra cứu trực tuyến qua Google Translate...</span>
          </div>
        </div>
      `;
      this.fetchOnlineStandardWord(query);
      return;
    }

    let html = kanji ? this.kanjiCard(query, kanji) : '';
    if (matches.length) html += `<div class="jp-qs-section-title">📚 Từ vựng tiếng Nhật (${matches.length})</div>`;
    matches.forEach(item => {
      const romaji = typeof toRomaji === 'function' ? toRomaji(item.r || '') : '';
      const showReading = item.r && item.r !== item.word;
      html += `
        <div class="jp-qs-card" data-word="${this.escapeHtml(item.word)}" data-reading="${this.escapeHtml(item.r || '')}" data-meaning="${this.escapeHtml(item.m || '')}" title="Bấm vào thẻ để sao chép từ">
          <div class="jp-qs-card-left">
            <div class="jp-qs-word-title">
              <span class="jp-qs-vocab">${this.escapeHtml(item.word)}</span>
              ${showReading ? `<span class="jp-qs-reading">${this.escapeHtml(item.r)}</span>` : ''}
              ${romaji ? `<span class="jp-qs-romaji">${this.escapeHtml(romaji)}</span>` : ''}
            </div>
            <div class="jp-qs-meaning">💡 ${this.escapeHtml(item.m || '')}</div>
            ${this.extraMeanings(item)}
            ${item.t ? `<div class="jp-qs-type-badge">${this.escapeHtml(item.t)}</div>` : ''}
          </div>
          <div class="jp-qs-actions">
            <button class="jp-qs-action-btn btn-speak" title="Phát âm tiếng Nhật">🔊</button>
            <button class="jp-qs-action-btn btn-copy" title="Sao chép từ">📋</button>
            <button class="jp-qs-action-btn btn-save" title="Lưu vào Sổ tay từ vựng">⭐</button>
            <button class="jp-qs-action-btn btn-anki" title="Thêm vào Anki (Desktop)">📥 Anki</button>
            <button class="jp-qs-action-btn btn-ai" title="Hỏi AI phân tích & giải thích">✨</button>
            <button class="jp-qs-action-btn btn-report" title="Báo lỗi từ sai / Sửa nhanh">🚩</button>
          </div>
        </div>
      `;
    });

    // Tùy chọn tra cứu online thủ công ở cuối danh sách kết quả nội bộ
    if (!this.localOnly) html += `
      <div class="jp-qs-manual-online-bar">
        <button type="button" class="jp-qs-manual-online-btn" id="jp-qs-btn-search-online" data-query="${this.escapeHtml(query)}" data-dir="ja-vi">
          🌐 Tra cứu trực tuyến "${this.escapeHtml(query)}" qua Google Translate
        </button>
      </div>
      <div class="jp-qs-online-slot" id="jp-qs-online-slot" style="display:none;"></div>
    `;

    this.resultsContainer.innerHTML = html;
    this.bindCardEvents();
  }

  /**
   * Gọi API trực tuyến cho từ đơn tiếng Nhật không có trong từ điển nội bộ
   */
  async fetchOnlineStandardWord(query) {
    const engine = window.japaneseEngine || (typeof japaneseEngine !== 'undefined' ? japaneseEngine : null);
    const signal = this.beginRequest();

    try {
      let result = null;
      if (engine?.fetchOnlineData) {
        result = await engine.fetchOnlineData(query, signal);
        if (signal.aborted) return;
      }

      // Direct Google Translate single API qua background proxy
      if (!engine?.fetchOnlineData && !result) {
        const data = await this.requestTranslation(query, 'ja', 'vi', signal);
        if (data) {
          let translation = '';
          let onlineRomaji = '';
          const synonyms = [];
          if (data && data[0] && Array.isArray(data[0])) {
            translation = data[0].map(item => item[0]).filter(Boolean).join(' ').trim();
            const romajiItem = data[0].find(item => item && item[3]);
            if (romajiItem && romajiItem[3]) {
              onlineRomaji = romajiItem[3];
            }
          }
          if (data && data[1] && Array.isArray(data[1])) {
            for (const posGroup of data[1]) {
              if (posGroup && Array.isArray(posGroup[1])) {
                posGroup[1].slice(0, 3).forEach(syn => {
                  if (syn && !synonyms.includes(syn) && syn !== translation) {
                    synonyms.push(syn);
                  }
                });
              }
            }
          }
          let reading = '';
          if (onlineRomaji && typeof romajiToHiragana === 'function') {
            reading = romajiToHiragana(onlineRomaji);
          }
          if (translation) {
            result = {
              meaning: translation,
              reading: reading,
              romaji: onlineRomaji,
              synonyms: synonyms,
              fromOnline: true
            };
          }
        }
      }

      if (signal.aborted) return;
      if (!result || !result.meaning) {
        throw new Error('Not found online');
      }

      const slot = this.resultsContainer.querySelector('#jp-qs-online-slot');
      if (!slot) return;

      const local = /[一-龯]/.test(query) && typeof lookupJapaneseWord === 'function' && lookupJapaneseWord(query);
      const readingText = local?.reading || result.reading || '';
      const romajiText = local?.reading && typeof toRomaji === 'function' ? toRomaji(local.reading) : result.romaji || '';
      const showReading = readingText && readingText !== query;

      slot.innerHTML = `
        <div class="jp-qs-card jp-qs-reverse-card" data-word="${this.escapeHtml(query)}" data-reading="${this.escapeHtml(readingText)}" data-meaning="${this.escapeHtml(result.meaning)}" title="Bấm vào thẻ để sao chép từ">
          <div class="jp-qs-card-left">
            <div class="jp-qs-reverse-badge">
              <span>🌐 Bản dịch trực tuyến</span>
            </div>
            <div class="jp-qs-word-title">
              <span class="jp-qs-vocab jp-qs-vocab-hero">${this.escapeHtml(query)}</span>
              ${showReading ? `<span class="jp-qs-reading">${this.escapeHtml(readingText)}</span>` : ''}
              ${romajiText ? `<span class="jp-qs-romaji">${this.escapeHtml(romajiText)}</span>` : ''}
            </div>
            <div class="jp-qs-meaning" style="font-size:14px;color:#f1f5f9;margin-top:2px;">💡 ${this.escapeHtml(result.meaning)}</div>
          </div>
          <div class="jp-qs-actions">
            <button class="jp-qs-action-btn btn-speak" title="Phát âm tiếng Nhật">🔊</button>
            <button class="jp-qs-action-btn btn-copy" title="Sao chép từ">📋</button>
            <button class="jp-qs-action-btn btn-save" title="Lưu vào Sổ tay từ vựng">⭐</button>
            <button class="jp-qs-action-btn btn-anki" title="Thêm vào Anki (Desktop)">📥 Anki</button>
            <button class="jp-qs-action-btn btn-ai" title="Hỏi AI phân tích & giải thích">✨</button>
            <button class="jp-qs-action-btn btn-report" title="Báo lỗi từ sai / Sửa nhanh">🚩</button>
          </div>
        </div>
      `;

      const newCard = slot.querySelector('.jp-qs-reverse-card');
      if (newCard) {
        this.bindEventsToCard(newCard);
      }
    } catch (e) {
      if (signal.aborted || e.name === 'AbortError') return;
      const slot = this.resultsContainer.querySelector('#jp-qs-online-slot');
      if (slot) {
        slot.innerHTML = `
          <div class="jp-qs-empty">
            <div style="font-size: 28px; margin-bottom: 8px;">🤔</div>
            Không tìm thấy từ "<strong>${this.escapeHtml(query)}</strong>" trong từ điển nội bộ lẫn trực tuyến.<br/>
            <small style="color: #64748b; font-size: 12px; margin-top: 6px; display: inline-block;">
              Hãy thử kiểm tra lại chính tả hoặc chuyển sang chế độ <strong>Việt ➔ Nhật</strong> nếu muốn tìm từ tiếng Nhật tương ứng.
            </small>
          </div>
        `;
      }
    }
  }

  /**
   * Gắn sự kiện cho toàn bộ danh sách thẻ
   */
  bindCardEvents() {
    this.resultsContainer.querySelectorAll('.jp-qs-card').forEach(card => {
      this.bindEventsToCard(card);
    });

    // Nút kích hoạt tra cứu trực tuyến thủ công khi đã có kết quả nội bộ
    const manualBtn = this.resultsContainer.querySelector('#jp-qs-btn-search-online');
    if (manualBtn && !manualBtn.__hasEvents) {
      manualBtn.__hasEvents = true;
      manualBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const query = manualBtn.getAttribute('data-query');
        const dir = manualBtn.getAttribute('data-dir');
        const bar = manualBtn.closest('.jp-qs-manual-online-bar');
        if (bar) bar.style.display = 'none';

        const slot = this.resultsContainer.querySelector('#jp-qs-online-slot');
        if (slot) {
          slot.style.display = 'block';
          slot.innerHTML = `
            <div class="jp-qs-loading-card">
              <span style="font-size:18px;">🌐</span>
              <span>Đang tra cứu trực tuyến "${this.escapeHtml(query)}" qua Google Translate...</span>
            </div>
          `;
        }

        if (dir === 'vi-ja') {
          this.fetchOnlineReverse(query);
        } else {
          this.fetchOnlineStandardWord(query);
        }
      });
    }
  }

  /**
   * Gắn sự kiện cho từng thẻ kết quả đơn lẻ
   */
  bindEventsToCard(card) {
    if (!card || card.__hasEvents) return;
    card.__hasEvents = true;

    // Gắn sự kiện sao chép từ khi click vào card
    card.addEventListener('click', (e) => {
      if (e.target.closest('.jp-qs-actions, .jp-qs-stroke-btn, .jp-qs-extra')) return;
      const word = card.getAttribute('data-word');
      if (word && navigator.clipboard) {
        navigator.clipboard.writeText(word).catch(() => {});
        const vocabEl = card.querySelector('.jp-qs-vocab, .jp-qs-hero-target');
        if (vocabEl) {
          const orig = vocabEl.textContent;
          vocabEl.textContent = 'Đã sao chép! 📋';
          setTimeout(() => { vocabEl.textContent = orig; }, 1200);
        }
      }
    });

    // Nút sao chép chuyên dụng
    const copyBtn = card.querySelector('.btn-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const word = card.getAttribute('data-word');
        if (word && navigator.clipboard) {
          navigator.clipboard.writeText(word).then(() => {
            copyBtn.textContent = '✅';
            setTimeout(() => { copyBtn.textContent = '📋'; }, 1500);
          }).catch(() => {});
        }
      });
    }

    // Gắn sự kiện phát âm
    const speakBtn = card.querySelector('.btn-speak');
    if (speakBtn) {
      speakBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const word = card.getAttribute('data-word');
        const reading = card.getAttribute('data-reading');
        const speakText = (reading && !/[一-龯]/.test(reading)) ? reading : word;
        const speaker = window.japaneseAudio || (typeof japaneseAudio !== 'undefined' ? japaneseAudio : null) || (typeof japaneseEngine !== 'undefined' ? japaneseEngine : null);
        if (speaker && speaker.speak) {
          speaker.speak(speakText);
        }
      });
    }

    // Gắn sự kiện lưu vào Sổ tay
    const saveBtn = card.querySelector('.btn-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const word = card.getAttribute('data-word');
        const reading = card.getAttribute('data-reading');
        const meaning = card.getAttribute('data-meaning');
        const saveFn = window.saveWordToNotebook || (typeof saveWordToNotebook === 'function' ? saveWordToNotebook : null);
        if (saveFn) {
          await saveFn({ word, reading, meaning });
          saveBtn.textContent = '✅';
          saveBtn.style.color = '#10b981';
          setTimeout(() => {
            saveBtn.textContent = '⭐';
            saveBtn.style.color = '';
          }, 2000);
        }
      });
    }

    // Gắn sự kiện thêm vào Anki
    const ankiBtn = card.querySelector('.btn-anki');
    if (ankiBtn) {
      ankiBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const word = card.getAttribute('data-word');
        const reading = card.getAttribute('data-reading');
        const meaning = card.getAttribute('data-meaning');
        ankiBtn.textContent = '⏳';
        try {
          const client = window.ankiConnect || (typeof ankiConnect !== 'undefined' ? ankiConnect : null);
          if (client) {
            await client.addWordNote({ word, reading, meaning });
            ankiBtn.textContent = '✅ Anki';
            ankiBtn.style.color = '#10b981';
            setTimeout(() => {
              ankiBtn.textContent = '📥 Anki';
              ankiBtn.style.color = '';
            }, 2500);
          } else {
            alert('Không tìm thấy AnkiConnect. Hãy khởi động Anki Desktop.');
            ankiBtn.textContent = '📥 Anki';
          }
        } catch (err) {
          alert('Lỗi AnkiConnect: ' + err.message);
          ankiBtn.textContent = '❌ Lỗi';
          setTimeout(() => {
            ankiBtn.textContent = '📥 Anki';
          }, 2500);
        }
      });
    }

    // Gắn sự kiện Hỏi AI (✨)
    const aiBtn = card.querySelector('.btn-ai');
    if (aiBtn) {
      aiBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const word = card.getAttribute('data-word');
        if (word) {
          if (this.input) this.input.value = word;
          if (this.currentMode === 'ai') this.performSearch(word);
          else this.setMode('ai');
        }
      });
    }

    // Gắn sự kiện Báo lỗi từ / Góp ý (🚩)
    const reportBtn = card.querySelector('.btn-report');
    if (reportBtn) {
      reportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const word = card.getAttribute('data-word') || '';
        const reading = card.getAttribute('data-reading') || '';
        const meaning = card.getAttribute('data-meaning') || '';
        const romaji = (typeof toRomaji === 'function' && reading) ? toRomaji(reading) : '';
        this.close();
        if (window.__JP_OPEN_FEEDBACK_MODAL) {
          window.__JP_OPEN_FEEDBACK_MODAL({
            category: 'wrong_reading',
            word,
            currentReading: reading,
            currentRomaji: romaji,
            currentMeaning: meaning,
            source: 'Quick Search (Alt+S)'
          });
        }
      });
    }

    // Gắn sự kiện xem nét viết Kanji
    const strokeBtn = card.querySelector('.jp-qs-stroke-btn');
    if (strokeBtn) {
      strokeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const char = strokeBtn.getAttribute('data-kanji');
        if (window.__JP_OPEN_STROKE_MODAL) {
          this.close();
          window.__JP_OPEN_STROKE_MODAL(char);
        }
      });
    }
  }

  /**
   * Toàn bộ CSS đóng gói nội tuyến bên trong Shadow DOM
   * Cách ly 100% với styling của trang web ngoài (ChatGPT, YouTube, Facebook...)
   */
  getStyles() {
    return `
      :host {
        all: initial !important;
        font-size: 14px !important;
        line-height: 1.5 !important;
        letter-spacing: normal !important;
        text-align: left !important;
        direction: ltr !important;
      }
      :host([hidden]) {
        display: none !important;
      }
      *, *::before, *::after {
        box-sizing: border-box !important;
        margin: 0;
        padding: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif;
        line-height: 1.4;
        letter-spacing: normal;
        text-transform: none;
        text-indent: 0;
      }

      .jp-qs-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(10, 15, 29, 0.78);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        display: flex;
        align-items: flex-start;
        justify-content: center;
        padding-top: 8vh;
        z-index: 2147483646;
        pointer-events: auto;
        user-select: none;
        -webkit-user-select: none;
      }

      .jp-qs-modal {
        width: 92%;
        max-width: 680px;
        max-height: 85vh;
        background: #0f172a !important;
        opacity: 1 !important;
        border: 1.5px solid rgba(56, 189, 248, 0.45) !important;
        box-shadow: 0 30px 80px rgba(0, 0, 0, 0.95), 0 0 0 1px rgba(56, 189, 248, 0.3) !important;
        border-radius: 16px;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        animation: qsFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        color: #f8fafc;
        pointer-events: auto;
        user-select: text;
        -webkit-user-select: text;
      }

      @keyframes qsFadeIn {
        from { opacity: 0; transform: translateY(-12px) scale(0.98); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      .jp-qs-header {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 16px 20px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        background: rgba(30, 41, 59, 0.5);
      }

      .jp-qs-icon {
        font-size: 20px;
        display: flex;
        align-items: center;
        flex-shrink: 0;
      }

      .jp-qs-input {
        flex: 1;
        background: transparent;
        border: none;
        outline: none;
        font-size: 16px;
        color: #f8fafc;
        font-weight: 500;
        line-height: 1.4;
        padding: 0;
      }

      .jp-qs-input::placeholder {
        color: #64748b;
        font-size: 14.5px;
      }

      .jp-qs-close {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #94a3b8;
        width: 30px;
        height: 30px;
        border-radius: 8px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 15px;
        font-weight: bold;
        flex-shrink: 0;
        transition: all 0.15s ease;
        pointer-events: auto !important;
        user-select: none;
      }

      .jp-qs-close:hover {
        background: #ef4444 !important;
        border-color: #ef4444 !important;
        color: #ffffff !important;
        transform: scale(1.05);
      }

      .jp-qs-toolbar {
        display: flex;
        align-items: center;
        padding: 8px 18px;
        background: rgba(15, 23, 42, 0.95);
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        gap: 8px;
        overflow-x: auto;
      }

      .jp-qs-mode-bar {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .jp-qs-mode-btn {
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #94a3b8;
        height: 28px;
        line-height: 28px;
        padding: 0 9px;
        border-radius: 14px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.15s ease;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        box-sizing: border-box;
        flex-shrink: 0;
      }

      .jp-qs-mode-btn:hover {
        background: rgba(56, 189, 248, 0.15);
        color: #e2e8f0;
        border-color: rgba(56, 189, 248, 0.3);
      }

      .jp-qs-mode-btn.active {
        background: #38bdf8;
        color: #0f172a;
        border-color: #38bdf8;
        font-weight: 700;
        box-shadow: 0 2px 8px rgba(56, 189, 248, 0.3);
      }

      .jp-qs-mode-btn[data-mode="ai"].active {
        background: linear-gradient(135deg, #a855f7 0%, #38bdf8 100%);
        color: #ffffff;
        border-color: #c084fc;
        box-shadow: 0 2px 10px rgba(168, 85, 247, 0.4);
      }

      .jp-qs-tags {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        padding: 8px 18px;
        background: rgba(255, 255, 255, 0.02);
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        overflow: visible;
      }

      .jp-qs-tag {
        -webkit-appearance: none;
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        vertical-align: middle;
        box-sizing: border-box;
        height: 28px;
        line-height: 1 !important;
        padding: 0 12px;
        border-radius: 14px;
        font-size: 12px;
        font-weight: 500;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Hiragino Sans", "Meiryo", sans-serif;
        background: rgba(56, 189, 248, 0.1);
        border: 1px solid rgba(56, 189, 248, 0.25);
        color: #38bdf8;
        cursor: pointer;
        white-space: nowrap;
        user-select: none;
        outline: none;
        flex-shrink: 0;
        transition: all 0.15s ease;
        margin: 0;
      }

      .jp-qs-tag:hover, .jp-qs-tag:focus-visible {
        background: #0284c7 !important;
        border-color: #38bdf8 !important;
        color: #ffffff !important;
        box-shadow: 0 2px 8px rgba(56, 189, 248, 0.35) !important;
      }

      .jp-qs-results {
        flex: 1 1 auto;
        overflow-y: auto;
        padding: 14px 20px 24px 20px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-height: calc(85vh - 180px);
        overscroll-behavior: contain;
      }

      .jp-qs-results::-webkit-scrollbar,
      .jp-qs-tags::-webkit-scrollbar,
      .jp-qs-toolbar::-webkit-scrollbar {
        width: 6px;
        height: 5px;
      }
      .jp-qs-results::-webkit-scrollbar-track,
      .jp-qs-tags::-webkit-scrollbar-track,
      .jp-qs-toolbar::-webkit-scrollbar-track {
        background: transparent;
      }
      .jp-qs-results::-webkit-scrollbar-thumb,
      .jp-qs-tags::-webkit-scrollbar-thumb,
      .jp-qs-toolbar::-webkit-scrollbar-thumb {
        background: rgba(56, 189, 248, 0.25);
        border-radius: 4px;
      }
      .jp-qs-results::-webkit-scrollbar-thumb:hover,
      .jp-qs-tags::-webkit-scrollbar-thumb:hover,
      .jp-qs-toolbar::-webkit-scrollbar-thumb:hover {
        background: rgba(56, 189, 248, 0.5);
      }

      .jp-qs-empty {
        text-align: center;
        padding: 40px 20px;
        color: #94a3b8;
        font-size: 14px;
        line-height: 1.6;
      }

      .jp-qs-credit { margin-top: 12px; font-size: 11.5px; }
      .jp-qs-credit a { color: #7dd3fc; }
      .jp-qs-extra { color: #cbd5e1; line-height: 1.55; font-size: 13px; overflow-wrap: anywhere; }
      .jp-qs-extra summary { color: #7dd3fc; font-size: 12px; cursor: pointer; }

      .jp-qs-section-title {
        font-size: 11.5px;
        font-weight: 700;
        color: #94a3b8;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        padding: 6px 4px 2px 4px;
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .jp-qs-manual-online-bar {
        display: flex;
        justify-content: center;
        padding: 10px 0 4px 0;
      }

      .jp-qs-manual-online-btn {
        background: rgba(56, 189, 248, 0.08);
        border: 1px dashed rgba(56, 189, 248, 0.4);
        color: #38bdf8;
        padding: 8px 16px;
        border-radius: 8px;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-family: inherit;
      }

      .jp-qs-manual-online-btn:hover {
        background: rgba(56, 189, 248, 0.2);
        border-color: #38bdf8;
        color: #ffffff;
        transform: translateY(-1px);
        box-shadow: 0 2px 8px rgba(56, 189, 248, 0.25);
      }

      .jp-qs-loading-card {
        background: rgba(56, 189, 248, 0.08);
        border: 1px dashed rgba(56, 189, 248, 0.4);
        border-radius: 12px;
        padding: 14px 18px;
        display: flex;
        align-items: center;
        gap: 10px;
        color: #7dd3fc;
        font-size: 13.5px;
        animation: qsPulse 1.6s infinite ease-in-out;
      }

      @keyframes qsPulse {
        0%, 100% { opacity: 0.75; transform: scale(0.995); }
        50% { opacity: 1; transform: scale(1); }
      }

      .jp-qs-card {
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 12px;
        padding: 12px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        transition: all 0.15s ease;
        cursor: pointer;
      }

      .jp-qs-card:hover {
        background: rgba(56, 189, 248, 0.08);
        border-color: rgba(56, 189, 248, 0.35);
        transform: translateX(3px);
      }

      .jp-qs-hero-card {
        align-items: flex-start;
        flex-direction: column;
        overflow-wrap: anywhere;
        background: linear-gradient(135deg, rgba(56, 189, 248, 0.16), rgba(16, 185, 129, 0.1));
        border: 1.5px solid rgba(56, 189, 248, 0.45);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
      }

      .jp-qs-hero-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
        flex-wrap: wrap;
      }

      .jp-qs-hero-badge {
        font-size: 11px;
        font-weight: 700;
        color: #38bdf8;
        background: rgba(56, 189, 248, 0.2);
        padding: 2px 8px;
        border-radius: 4px;
      }

      .jp-qs-hero-source {
        font-size: 15px;
        color: #cbd5e1;
        background: rgba(255, 255, 255, 0.06);
        padding: 2px 7px;
        border-radius: 4px;
      }

      .jp-qs-hero-target {
        font-size: 19px;
        font-weight: 700;
        color: #ffffff;
        line-height: 1.5;
        user-select: text;
        -webkit-user-select: text;
      }

      .jp-qs-hero-sub {
        font-size: 13px;
        color: #b7cedf;
        line-height: 1.55;
        margin-top: 4px;
      }

      .jp-qs-suggestion {
        display: grid;
        gap: 3px;
        width: 100%;
        padding: 10px 14px;
        font-size: 13px;
        text-align: left;
        color: #dbeafe;
        background: #12273b;
        border: 1px solid #265176;
        border-radius: 10px;
        cursor: pointer;
      }
      .jp-qs-suggestion b, .jp-qs-suggestion span + span { color: #7dd3fc; }
      .jp-qs-suggestion:hover { border-color: #38bdf8; }
      @media (max-width: 590px) {
        .jp-qs-card { flex-direction: column; align-items: flex-start; }
        .jp-qs-actions { flex-wrap: wrap; max-width: 100%; }
      }

      .jp-qs-reverse-card {
        background: linear-gradient(135deg, rgba(56, 189, 248, 0.14), rgba(16, 185, 129, 0.09));
        border: 1.5px solid rgba(56, 189, 248, 0.45);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
      }

      .jp-qs-reverse-badge {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 2px;
      }

      .jp-qs-reverse-badge span:first-child {
        font-size: 11px;
        font-weight: 700;
        color: #38bdf8;
        background: rgba(56, 189, 248, 0.18);
        padding: 2px 7px;
        border-radius: 4px;
      }

      .jp-qs-source-pill {
        font-size: 11px;
        color: #cbd5e1;
        background: rgba(255, 255, 255, 0.06);
        padding: 2px 7px;
        border-radius: 4px;
      }

      .jp-qs-vocab-hero {
        font-size: 23px !important;
        color: #38bdf8 !important;
        font-weight: 800 !important;
      }

      .jp-qs-synonyms-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 4px;
      }

      .jp-qs-syn-pill {
        font-size: 11.5px;
        color: #7dd3fc;
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.25);
        padding: 1px 6px;
        border-radius: 4px;
      }

      .jp-qs-card-left {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }

      .jp-qs-word-title {
        display: flex;
        align-items: baseline;
        gap: 10px;
        flex-wrap: wrap;
      }

      .jp-qs-vocab {
        font-size: 19px;
        font-weight: 700;
        color: #f8fafc;
      }

      .jp-qs-reading {
        font-size: 14.5px;
        color: #38bdf8;
        font-weight: 600;
      }

      .jp-qs-kata {
        font-size: 11.5px;
        color: #fb923c;
        background: rgba(251, 146, 60, 0.15);
        border: 1px solid rgba(251, 146, 60, 0.35);
        padding: 1px 6px;
        border-radius: 4px;
        font-weight: 600;
        letter-spacing: 0.3px;
      }

      .jp-qs-romaji {
        font-size: 13px;
        color: #94a3b8;
        font-style: italic;
      }

      .jp-qs-meaning {
        font-size: 13.5px;
        color: #e2e8f0;
        line-height: 1.4;
      }

      .jp-qs-type-badge {
        font-size: 11px;
        color: #a78bfa;
      }

      .jp-qs-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .jp-qs-action-btn {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.15);
        color: #f1f5f9;
        border-radius: 8px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }

      .jp-qs-action-btn:hover {
        background: #38bdf8;
        color: #0f172a;
        border-color: #38bdf8;
      }

      .jp-qs-action-btn.btn-ai {
        color: #c084fc;
        border-color: rgba(168, 85, 247, 0.4);
        background: rgba(168, 85, 247, 0.12);
      }

      .jp-qs-action-btn.btn-ai:hover {
        background: #a855f7;
        color: #ffffff;
        border-color: #a855f7;
        box-shadow: 0 0 10px rgba(168, 85, 247, 0.5);
      }

      .jp-qs-kanji-card {
        border-left: 3.5px solid #38bdf8;
      }

      .jp-qs-kanji-header {
        display: flex;
        align-items: center;
        gap: 14px;
        width: 100%;
      }

      .jp-qs-kanji-big {
        font-size: 30px;
        font-weight: 700;
        color: #38bdf8;
        min-width: 44px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.25);
        border-radius: 10px;
        flex-shrink: 0;
      }

      .jp-qs-kanji-info {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }

      .jp-qs-kanji-hv {
        font-size: 15px;
        font-weight: 700;
        color: #fcd34d;
      }

      .jp-qs-kanji-readings {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        font-size: 11px;
      }

      .tag-on {
        color: #f472b6;
        background: rgba(236, 72, 153, 0.15);
        padding: 2px 6px;
        border-radius: 4px;
        border: 1px solid rgba(236, 72, 153, 0.3);
      }

      .tag-kun {
        color: #38bdf8;
        background: rgba(56, 189, 248, 0.15);
        padding: 2px 6px;
        border-radius: 4px;
        border: 1px solid rgba(56, 189, 248, 0.3);
      }

      .tag-jlpt {
        color: #34d399;
        background: rgba(52, 211, 153, 0.15);
        padding: 2px 6px;
        border-radius: 4px;
        border: 1px solid rgba(52, 211, 153, 0.3);
      }

      .jp-qs-kanji-meaning {
        font-size: 12.5px;
        color: #cbd5e1;
      }

      .jp-qs-stroke-btn {
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.35);
        color: #38bdf8;
        border-radius: 8px;
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;
        flex-shrink: 0;
      }

      .jp-qs-stroke-btn:hover {
        background: #38bdf8;
        color: #0f172a;
      }

      .jp-qs-action-btn.btn-report {
        color: #fbbf24;
        border-color: rgba(245, 158, 11, 0.35);
        background: rgba(245, 158, 11, 0.1);
      }

      .jp-qs-action-btn.btn-report:hover {
        background: #f59e0b;
        color: #0b1120;
        border-color: #f59e0b;
      }

      .jp-api-badge {
        font-size: 10.5px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 5px;
        background: rgba(56, 189, 248, 0.15);
        color: #38bdf8;
        border: 1px solid rgba(56, 189, 248, 0.35);
      }

      .jp-api-badge.ai {
        background: rgba(168, 85, 247, 0.18);
        color: #c084fc;
        border-color: rgba(168, 85, 247, 0.42);
      }

      .jp-qs-footer {
        padding: 10px 20px;
        background: rgba(0, 0, 0, 0.35);
        border-top: 1px solid rgba(255, 255, 255, 0.06);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        font-size: 12px;
        color: #64748b;
        flex-wrap: wrap;
      }

      .jp-qs-footer-keys {
        display: flex;
        align-items: center;
        gap: 14px;
        flex-wrap: wrap;
      }

      .jp-qs-footer kbd {
        background: rgba(255, 255, 255, 0.1);
        padding: 2px 6px;
        border-radius: 4px;
        color: #94a3b8;
        font-family: inherit;
        font-size: 11px;
      }

      .jp-qs-footer-report-btn {
        background: rgba(245, 158, 11, 0.12);
        border: 1px solid rgba(245, 158, 11, 0.32);
        color: #fbbf24;
        padding: 3px 9px;
        border-radius: 6px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .jp-qs-footer-report-btn:hover {
        background: rgba(245, 158, 11, 0.25);
        border-color: #fbbf24;
        color: #ffffff;
      }
    `;
  }
}

// Khởi tạo instance toàn cục gắn vào window
const quickSearchPalette = new QuickSearchPalette();
if (typeof window !== 'undefined') {
  window.quickSearchPalette = quickSearchPalette;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { QuickSearchPalette, quickSearchPalette };
}
