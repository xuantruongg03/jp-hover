// Only constructed for explicitly selected loopback models. Never falls back
// to an internet provider or starts a second browser model.
class NativeCaption {
  constructor(config, onStatus) {
    this.autoFilter = config.whisperBrowserModel === 'native-ja';
    this.denoise = this.autoFilter || config.whisperBrowserModel === 'native-clean';
    this.onStatus = onStatus;
    this.controller = new AbortController();
  }

  async load() {
    const info = await localCaptionRequest('health', {}, this.controller.signal);
    if (this.autoFilter && !info.music) throw Error('Cần cập nhật ZYNO Local bằng backend/start.py --install.');
    this.label = info.model;
    this.showFilter(!this.autoFilter && this.denoise);
  }

  showFilter(enabled) {
    if (!this.label || enabled === this.filterShown) return;
    this.filterShown = enabled;
    const filter = enabled ? 'Lọc nền · ' : this.autoFilter ? 'Tự động · ' : '';
    this.onStatus('ZYNO Local · ' + filter + this.label);
  }

  async detect(samples, wasMusic) {
    // A higher threshold for switching on than switching off keeps short
    // drum breaks from toggling the filter. Ignore unreliable short tails.
    if (samples.length < 14400) return !!wasMusic;
    const { score } = await localCaptionRequest('music', samples.subarray(-32000), this.controller.signal);
    if (!Number.isFinite(score)) throw Error('Bộ nhận diện nhạc trả dữ liệu không hợp lệ.');
    return score >= (wasMusic ? 0.10 : samples.length < 22400 ? 0.25 : 0.20);
  }

  async clean(samples, wasMusic = false, live = null) {
    if (this.autoFilter) {
      let enabled;
      if (live) {
        // Keep two seconds locally, send just one classifier window per
        // ~800 ms. GTCRN still receives only the small block with context.
        if (live.history.length >= 14400 && live.sinceCheck >= 12800) {
          live.sinceCheck = 0;
          live.music = await this.detect(live.history, live.music);
          if (this.live !== live) return null;
        }
        enabled = !!live.music;
      } else {
        enabled = await this.detect(samples, wasMusic);
      }
      this.showFilter(enabled);
      if (!enabled) return null;
    }
    return localCaptionRequest('clean', samples, this.controller.signal);
  }

  // Live tab audio has no future buffer. Group 20 ms worklet frames for
  // one filter call, retaining 200 ms of input for context across packets.
  // Run at most one call at a time and cap waiting audio at half a second.
  filterLive(pcm, time, generation, deliver, fail) {
    if (this.live?.generation !== generation) {
      this.live = { generation, frames: [], count: 0, tail: new Int16Array(0), history: new Int16Array(0), sinceCheck: 0 };
    }
    const state = this.live;
    if (state.failed) return;
    state.frames.push({ pcm, time });
    state.count += pcm.length;
    if (state.count > 8000) {
      state.failed = true;
      fail(Error('Lọc nền không theo kịp. Hãy chọn ZYNO Local không lọc.'));
      return;
    }
    if (state.count < 2560 || state.busy) return;
    state.busy = true;
    const frames = state.frames;
    const input = new Int16Array(state.tail.length + state.count);
    input.set(state.tail);
    let offset = state.tail.length;
    for (const frame of frames) {
      for (const x of frame.pcm) input[offset++] = Math.round(Math.max(-1, Math.min(1, x)) * 32767);
    }
    offset = state.tail.length;
    state.tail = input.slice(-3200);
    if (this.autoFilter) {
      const keep = state.history.subarray(-Math.max(1, 32000 - state.count));
      const history = new Int16Array(keep.length + state.count);
      history.set(keep);
      history.set(input.subarray(offset), keep.length);
      state.sinceCheck += state.count;
      state.history = history;
    }
    state.frames = [];
    state.count = 0;
    this.clean(input, false, state).then(clean => {
      if (this.live !== state || state.failed) return;
      state.busy = false;
      for (const frame of frames) {
        if (!clean) {
          let power = 0;
          for (const value of frame.pcm) power += value * value;
          deliver(frame.pcm, Math.sqrt(power / frame.pcm.length), frame.time);
          continue;
        }
        const voice = clean.subarray(offset, offset + frame.pcm.length);
        offset += frame.pcm.length;
        let energy = 0;
        const mixed = frame.pcm.map((sample, i) => {
          const filtered = voice[i] / 32768;
          energy += filtered * filtered;
          return 0.8 * sample + 0.2 * filtered;
        });
        deliver(mixed, Math.sqrt(energy / voice.length) * 1.45, frame.time);
      }
    }, error => {
      if (this.live !== state || state.failed) return;
      state.failed = true;
      fail(error);
    });
  }

  transcribe(pcm) {
    // Both live and buffered paths have applied the selected filter before VAD.
    const samples = Int16Array.from(pcm, x => Math.round(Math.max(-1, Math.min(1, x)) * 32767));
    return localCaptionRequest('speech', samples, this.controller.signal);
  }

  async translate(text, source, target, onPartial, phrasesOnly) {
    if (source !== 'ja' || target !== 'vi') return { skipped: true };
    const phrase = text.normalize('NFKC').replace(/\s+/gu, '').replace(/[。！？!?、]+$/u, '');
    const meaning = BrowserCaption.responses.get(phrase);
    if (meaning) return { translatedText: meaning, provider: 'Từ điển' };
    if (phrasesOnly) return { empty: true };
    const version = this.translationVersion;
    const result = await localCaptionRequest('translate', { text }, this.controller.signal);
    return version === this.translationVersion ? result : { skipped: true };
  }

  // The service loads all models before accepting requests.
  prepareTranslation() {}
  warmChrome() {}
  resetTranslation() { this.translationVersion = (this.translationVersion || 0) + 1; }
  close() { this.live = null; this.controller.abort(); }
}
