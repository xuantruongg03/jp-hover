// Each capture owns its worker and translator sessions.
class BrowserCaption {
  constructor(config, onStatus, onTranslationStatus = () => {}) {
    this.modelId = 'onnx-community/whisper-' + (['base', 'short-base'].includes(config.whisperBrowserModel) ? 'base' : 'tiny');
    this.short = ['short-tiny', 'short-base'].includes(config.whisperBrowserModel);
    this.sense = config.whisperBrowserModel === 'sense-ja';
    this.useGpu = !this.sense && !this.short && config.whisperBrowserDevice !== 'wasm';
    this.onStatus = onStatus;
    this.onTranslationStatus = onTranslationStatus;
    this.translationVersion = 0;
    this.requestNumber = 0;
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
    return this.request({ init: { sense: this.sense, short: this.short, modelId: this.modelId, devicePreference: this.useGpu ? 'webgpu' : 'wasm' } });
  }

  request(message) {
    return new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
      // Keep a copy for retry only for engines that can fall back to standard Tiny/Base on CPU.
      this.worker.postMessage(message, message.pcm && !this.useGpu && !this.short ? [message.pcm.buffer] : []);
    });
  }

  async switchToCpu(error) {
    if (this.closed || (!this.useGpu && !this.short)) throw error;
    const fallback = this.short ? 'Đang nạp mô hình chuẩn · CPU…' : 'Đang chuyển sang CPU…';
    this.short = false;
    // ORT chains session creation and inference. A failed chain needs a fresh worker.
    this.worker?.terminate();
    this.useGpu = false;
    this.onStatus(fallback);
    await this.startWorker();
  }

  // Exercise the actual inference kernels before the first page arrives.
  // This is local silence and its output is deliberately discarded.
  async primeSenseVoice() {
    if (this.sense && !this.closed) await this.transcribe(new Float32Array(3200), 'ja');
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

  async chromeSession(sourceLanguage, targetLanguage) {
    if (!globalThis.Translator || this.closed) return null;
    const key = sourceLanguage + '-' + targetLanguage;
    let session = this.translators.get(key);
    if (!session) {
      // Share creation (including availability) between warm-up and speech.
      // A download requires a user gesture in the popup.
      session = (async () => {
        const options = { sourceLanguage, targetLanguage };
        if (await Translator.availability(options) !== 'available' || this.closed) return null;
        return Translator.create(options);
      })().catch(() => null);
      this.translators.set(key, session);
    }
    const translator = await session;
    if (!translator && this.translators.get(key) === session) this.translators.delete(key);
    return this.closed ? null : translator;
  }

  async translateWithChrome(text, sourceLanguage, targetLanguage) {
    const translator = await this.chromeSession(sourceLanguage, targetLanguage);
    if (!translator) return '';
    try {
      return await translator.translate(text, { signal: AbortSignal.timeout(5000) });
    } catch (_) {
      const key = sourceLanguage + '-' + targetLanguage;
      if (await this.translators.get(key) === translator) {
        this.translators.delete(key);
        translator.destroy?.();
      }
      return '';
    }
  }

  async warmChrome(direction) {
    if (direction === 'auto') {
      await Promise.all([this.chromeSession('ja', 'vi'), this.chromeSession('vi', 'ja')]);
    } else {
      await this.chromeSession(...(direction === 'vi-ja' ? ['vi', 'ja'] : ['ja', 'vi']));
    }
  }

  async prepareTranslation(direction, prime = false, allowModel = true) {
    const [source, target] = direction === 'vi-ja' ? ['vi', 'ja'] : ['ja', 'vi'];
    const version = this.translationVersion;
    if (await this.chromeSession(source, target)) {
      if (!this.closed && version === this.translationVersion) this.translationReady = true;
      return;
    }
    if (!allowModel || this.closed || version !== this.translationVersion || this.translationWorker ||
        this.translationFailed || this.waitingLine) return;
    this.waitingLine = { text: '', direction, prime, resolve() {} };
    this.processTranslation();
  }

  async translate(text, sourceLanguage, targetLanguage, onPartial, phrasesOnly = false) {
    const direction = sourceLanguage + '-' + targetLanguage;
    if (!['ja-vi', 'vi-ja'].includes(direction) || this.closed) return {};
    const version = this.translationVersion;
    const request = ++this.requestNumber;
    // Exact standalone responses are available even during a model download.
    if (direction === 'ja-vi') {
      const phrase = text.normalize('NFKC').replace(/\s+/gu, '').replace(/[。！？!?、]+$/u, '');
      const meaning = BrowserCaption.responses.get(phrase);
      if (meaning) return { translatedText: meaning, provider: 'Từ điển' };
    }
    if (phrasesOnly) return { empty: true };
    const native = await this.translateWithChrome(text, sourceLanguage, targetLanguage);
    if (this.closed || version !== this.translationVersion) return { skipped: true };
    if (native) return { translatedText: native, provider: 'Chrome' };
    // A slow Chrome failure must not displace a newer local request.
    if (onPartial && request !== this.requestNumber) return { skipped: true };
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
      this.waitingLine = { text, direction, resolve, onPartial };
      this.processTranslation();
    });
  }

  static responses = new Map([
    ['でしょ', 'Đúng không?'], ['でしょう', 'Đúng không?'], ['そうでしょ', 'Đúng vậy chứ?'],
    ['そうですね', 'Đúng vậy.'], ['そうです', 'Đúng vậy.'], ['はい', 'Vâng.'], ['いいえ', 'Không.'],
    ['うん', 'Ừ.'], ['こんにちは', 'Xin chào.'], ['ありがとう', 'Cảm ơn.'],
    ['ありがとうございます', 'Cảm ơn bạn.'], ['すみません', 'Xin lỗi.'],
    ['ありがとうございました', 'Xin cảm ơn.'], ['どういたしまして', 'Không có gì.'],
    ['こんばんは', 'Chào buổi tối.'], ['おはよう', 'Chào buổi sáng.'],
    ['おはようございます', 'Chào buổi sáng.'], ['さようなら', 'Tạm biệt.'],
    ['またね', 'Hẹn gặp lại.'], ['じゃあね', 'Hẹn gặp lại.'],
    ['お疲れ様です', 'Bạn đã vất vả rồi.'], ['お疲れ様でした', 'Bạn đã vất vả rồi.'],
    ['よろしくお願いします', 'Mong bạn giúp đỡ.'], ['もう一度お願いします', 'Xin nhắc lại một lần nữa.'],
    ['もう1度お願いします', 'Xin nhắc lại một lần nữa.'],
    ['大丈夫ですか', 'Bạn ổn chứ?'], ['分かりました', 'Tôi hiểu rồi.'],
    ['わかりました', 'Tôi hiểu rồi.'], ['わかりません', 'Tôi không hiểu.'],
    ['分かりません', 'Tôi không hiểu.'], ['ごめんなさい', 'Tôi xin lỗi.'],
    ['ちょっと待ってください', 'Vui lòng chờ chút.'], ['いただきます', 'Mời mọi người ăn cơm.'],
    ['おいしいです', 'Ngon quá.'], ['美味しいです', 'Ngon quá.']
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
          if (data.partial) {
            this.currentLine?.onPartial?.(data.partial);
            return;
          }
          if (data.status) {
            this.refreshTranslationTimeout();
            this.onTranslationStatus(data.status);
            return;
          }
          if (data.error) return this.resetTranslation(data.error);
          clearTimeout(this.translationTimeout);
          if (data.ready || data.translatedText) this.translationReady = true;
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
      this.translationWorker.postMessage({
        direction, text, stream: Boolean(this.currentLine.onPartial), prime: Boolean(this.currentLine.prime)
      });
    } catch (error) {
      this.resetTranslation(error.message);
    }
  }

  refreshTranslationTimeout() {
    clearTimeout(this.translationTimeout);
    this.translationTimeout = setTimeout(() => this.resetTranslation('Tải gói dịch quá lâu.'), 180000);
  }

  resetTranslation(error = '') {
    this.translationReady = false;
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
      session.then(translator => translator?.destroy()).catch(() => {});
    }
    this.translators.clear();
  }
}
