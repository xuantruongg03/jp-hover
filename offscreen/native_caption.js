// Only constructed for explicitly selected loopback models. Never falls back
// to an internet provider or starts a second browser model.
class NativeCaption {
  constructor(config, onStatus) {
    this.denoise = config.whisperBrowserModel === 'native-clean';
    this.onStatus = onStatus;
    this.controller = new AbortController();
  }

  async load() {
    const info = await localCaptionRequest('health', {}, this.controller.signal);
    this.onStatus('ZYNO Local · ' + (this.denoise ? 'GTCRN · ' : '') + info.model);
  }

  clean(samples) {
    return localCaptionRequest('clean', samples, this.controller.signal);
  }

  // Live tab audio has no future buffer. Group 20 ms worklet frames for
  // one filter call, retaining 200 ms of input for context across packets.
  // Run at most one call at a time and cap waiting audio at half a second.
  filterLive(pcm, time, generation, deliver, fail) {
    if (this.live?.generation !== generation) {
      this.live = { generation, frames: [], count: 0, tail: new Int16Array(0) };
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
    state.frames = [];
    state.count = 0;
    this.clean(input).then(clean => {
      if (this.live !== state || state.failed) return;
      state.busy = false;
      for (const frame of frames) {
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

  // The service loads all three models before accepting requests.
  prepareTranslation() {}
  warmChrome() {}
  resetTranslation() { this.translationVersion = (this.translationVersion || 0) + 1; }
  close() { this.live = null; this.controller.abort(); }
}
