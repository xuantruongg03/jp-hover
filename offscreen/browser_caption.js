// Each capture owns its worker and translator sessions.
class BrowserCaption {
  constructor(config, onStatus, onTranslationStatus = () => {}) {
    this.modelId = 'onnx-community/whisper-' + (config.whisperBrowserModel === 'base' ? 'base' : 'tiny');
    this.useGpu = config.whisperBrowserDevice !== 'wasm';
    this.onStatus = onStatus;
    this.onTranslationStatus = onTranslationStatus;
    this.translationVersion = 0;
    this.retryAt = 0;
    this.retried = false;
    this.translators = new Map();
    this.closed = false;
  }

  async load() {
    if (this.useGpu) {
      try {
        this.useGpu = Boolean(await navigator.gpu?.requestAdapter());
      } catch (_) {
        this.useGpu = false;
      }
    }
    if (this.closed) throw new DOMException('Đã dừng', 'AbortError');
    try {
      await this.startWorker();
    } catch (error) {
      await this.switchToCpu(error);
    }
  }

  startWorker() {
    this.worker = new Worker('whisper_worker.js', { type: 'module' });
    this.worker.onmessage = ({ data }) => {
      if (data.status) this.onStatus(data.status);
      else if (data.error) this.reject(new Error(data.error));
      else this.resolve(data.result || data.ready);
    };
    this.worker.onerror = event => this.reject(new Error(event.message || 'Không thể nạp thư viện Whisper.'));
    return this.request({ init: { modelId: this.modelId, devicePreference: this.useGpu ? 'webgpu' : 'wasm' } });
  }

  request(message) {
    return new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
      // Keep a copy for retry only when WebGPU is in use.
      this.worker.postMessage(message, message.pcm && !this.useGpu ? [message.pcm.buffer] : []);
    });
  }

  async switchToCpu(error) {
    if (!this.useGpu || this.closed) throw error;
    // ORT chains session creation and inference. A failed chain needs a fresh worker.
    this.worker?.terminate();
    this.useGpu = false;
    this.onStatus('Đang chuyển sang CPU…');
    await this.startWorker();
  }

  async transcribe(pcm, language) {
    if (this.closed) throw new DOMException('Đã dừng', 'AbortError');
    try {
      return await this.request({ pcm, language });
    } catch (error) {
      await this.switchToCpu(error);
      return this.request({ pcm, language });
    }
  }

  async translateWithChrome(text, sourceLanguage, targetLanguage) {
    if (!globalThis.Translator || this.closed) return '';
    const key = sourceLanguage + '-' + targetLanguage;
    try {
      if (!this.translators.has(key)) {
        const options = { sourceLanguage, targetLanguage };
        // A download requires a user gesture in the popup.
        if (await Translator.availability(options) !== 'available' || this.closed) return '';
        this.translators.set(key, Translator.create(options));
      }
      const translator = await this.translators.get(key);
      return await translator.translate(text, { signal: AbortSignal.timeout(5000) });
    } catch (_) {
      this.translators.delete(key);
      return '';
    }
  }

  // Start the download while Whisper is still listening to the first phrase.
  async prepareTranslation(direction) {
    const [sourceLanguage, targetLanguage] = direction === 'vi-ja' ? ['vi', 'ja'] : ['ja', 'vi'];
    const version = this.translationVersion;
    try {
      if (globalThis.Translator && await Translator.availability({ sourceLanguage, targetLanguage }) === 'available') return;
    } catch (_) {}
    if (this.closed || version !== this.translationVersion || this.translationWorker || this.translationFailed) return;
    this.waitingLine = { text: '', direction, resolve() {} };
    this.processTranslation();
  }

  async translate(text, sourceLanguage, targetLanguage) {
    const direction = sourceLanguage + '-' + targetLanguage;
    if (!['ja-vi', 'vi-ja'].includes(direction) || this.closed) return {};
    const version = this.translationVersion;
    const native = await this.translateWithChrome(text, sourceLanguage, targetLanguage);
    if (this.closed || version !== this.translationVersion) return { skipped: true };
    if (native) return { translatedText: native, provider: 'Chrome' };
    // Standalone responses are often dropped or repeated by M2M100.
    if (direction === 'ja-vi') {
      const phrase = text.replace(/\s+/gu, '').replace(/[。！？!?、]+$/u, '');
      const meaning = BrowserCaption.responses.get(phrase);
      if (meaning) return { translatedText: meaning, provider: 'Từ điển' };
    }
    if (this.translationFailed) {
      if (!this.retryAt || Date.now() < this.retryAt || navigator.onLine === false) {
        return { error: this.translationFailed, retryPending: Boolean(this.retryAt) };
      }
      this.translationFailed = '';
      this.retryAt = 0;
      this.retried = true;
    }

    // Keep the newest waiting line while the model is loading or the CPU is busy.
    return new Promise(resolve => {
      this.waitingLine?.resolve({ skipped: true });
      this.waitingLine = { text, direction, resolve };
      this.processTranslation();
    });
  }

  static responses = new Map([
    ['でしょ', 'Đúng không?'], ['でしょう', 'Đúng không?'], ['そうでしょ', 'Đúng vậy chứ?'],
    ['そうですね', 'Đúng vậy.'], ['そうです', 'Đúng vậy.'], ['はい', 'Vâng.'], ['いいえ', 'Không.'],
    ['うん', 'Ừ.'], ['こんにちは', 'Xin chào.'], ['ありがとう', 'Cảm ơn.'],
    ['ありがとうございます', 'Cảm ơn bạn.'], ['すみません', 'Xin lỗi.']
  ]);

  processTranslation() {
    if (this.currentLine || !this.waitingLine || this.closed) return;
    this.currentLine = this.waitingLine;
    this.waitingLine = null;
    try {
      if (!this.translationWorker) {
        const worker = new Worker('translation_worker.js', { type: 'module' });
        this.translationWorker = worker;
        this.onTranslationStatus('Đang nạp gói dịch…');
        worker.onmessage = ({ data }) => {
          if (worker !== this.translationWorker) return;
          if (data.status) {
            this.refreshTranslationTimeout();
            this.onTranslationStatus(data.status);
            return;
          }
          if (data.error) return this.resetTranslation(data.error);
          clearTimeout(this.translationTimeout);
          this.retried = false;
          this.onTranslationStatus('');
          this.currentLine.resolve(data);
          this.currentLine = null;
          this.processTranslation();
        };
        worker.onerror = event => {
          if (worker === this.translationWorker) this.resetTranslation(event.message || 'Lỗi M2M100');
        };
      }
      const { direction, text } = this.currentLine;
      this.refreshTranslationTimeout();
      this.translationWorker.postMessage({ direction, text });
    } catch (error) {
      this.resetTranslation(error.message);
    }
  }

  refreshTranslationTimeout() {
    clearTimeout(this.translationTimeout);
    this.translationTimeout = setTimeout(() => this.resetTranslation('Tải gói dịch quá lâu.'), 180000);
  }

  resetTranslation(error = '') {
    this.translationVersion++;
    this.translationFailed = error;
    // Retry transient failures once on a later utterance. Never upload
    // captions or loop indefinitely on a failed model download.
    if (!error) this.retried = false;
    const transient = /fetch|network|offline|timeout|quá lâu|HTTP (408|429|5\d\d)/i.test(error);
    this.retryAt = transient && !this.retried ? Date.now() + 15000 : 0;
    clearTimeout(this.translationTimeout);
    this.translationWorker?.terminate();
    this.translationWorker = null;
    this.onTranslationStatus('');
    const result = error ? { error, retryPending: Boolean(this.retryAt) } : { skipped: true };
    this.currentLine?.resolve(result);
    this.waitingLine?.resolve(result);
    this.currentLine = this.waitingLine = null;
  }

  close() {
    this.closed = true;
    this.resetTranslation();
    this.worker?.terminate();
    this.reject?.(new DOMException('Đã dừng', 'AbortError'));
    for (const session of this.translators.values()) {
      session.then(translator => translator.destroy()).catch(() => {});
    }
    this.translators.clear();
  }
}
