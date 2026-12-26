// Read buffered audio independently of the visible player. The media clock
// is read-only: starting, stopping and completing a scan never control playback.
class AudioTranscriptScan {
  constructor(timeline) {
    this.timeline = timeline;
    this.video = timeline.video;
    this.source = this.video.currentSrc;
    this.session = timeline.session;
    this.start = this.cursor = this.video.currentTime;
    this.end = Math.min(this.video.duration, this.start + 3600);
    this.rows = [];
    this.frames = [];
    this.preRoll = [];
    this.levels = [];
    this.levelSum = this.levelCount = this.noiseGate = 0;
    const model = timeline.overlay.config.whisperBrowserModel;
    this.native = Boolean(globalThis.JPConstants?.nativeCaption?.(model));
    this.autoFilter = model === 'native-ja';
    this.denoise = this.autoFilter || model === 'native-clean';
    this.sense = model === 'sense-ja' || globalThis.JPConstants?.nativeCaption?.(model);
    this.samples = this.quiet = 0;
    this.threshold = Math.max(0.003, Number(timeline.overlay.config.whisperSilenceThreshold) || 0.012);
    this.abort = new AbortController();
    this.youtube = /(^|\.)youtube\.com$/.test(location.hostname);
  }

  static eligible(video) {
    return video && Number.isFinite(video.duration) && video.duration > 0 && !video.srcObject &&
      !video.mediaKeys && video.currentSrc && !video.closest('#movie_player.ad-showing, #movie_player.ytp-live, #movie_player.ytp-live-stream');
  }

  packet(at) {
    return AudioTranscriptScan.packet(this.video, at);
  }

  static packet(video, at) {
    let packet;
    const receive = event => { packet = event.detail; };
    video.addEventListener('zyno:audio-packet', receive);
    video.dispatchEvent(new CustomEvent('zyno:read-audio', { detail: at }));
    video.removeEventListener('zyno:audio-packet', receive);
    if (Number.isFinite(packet?.start) && packet.start >= 0 &&
        packet.header instanceof ArrayBuffer && packet.header.byteLength <= 16384 &&
        packet.bytes instanceof ArrayBuffer && packet.bytes.byteLength <= 512 * 1024) return packet;
  }

  async localAudio() {
    // A same-page File/Blob is already in the browser. Do not re-fetch remote
    // video URLs or decode a long recording into one unbounded AudioBuffer.
    if (!this.source.startsWith('blob:') || this.video.duration > 600 ||
        new URL(this.source).origin !== location.origin) return null;
    const response = await fetch(this.source, { signal: this.abort.signal });
    const size = Number(response.headers.get('content-length'));
    if (!response.ok || !(size > 0 && size <= 32 * 1024 * 1024)) return null;
    return this.decoder.decodeAudioData(await response.arrayBuffer());
  }

  async startReading() {
    try {
      this.decoder = new OfflineAudioContext(1, 1, 16000);
      if (this.youtube) {
        await this.readBuffered();
      } else {
        const audio = await this.localAudio();
        if (!audio) return this.unavailable();
        await this.consume(audio, 0);
      }
      if (this.done) return;
      await this.flush();
      if (this.done) return;
      if (!this.rows.length) return this.cancel('Không nhận diện được lời thoại. Đang nghe trực tiếp.');
      this.done = true;
      this.timeline.endScan({ start: this.start, end: this.end, rows: this.rows, automatic: this.automatic });
    } catch (error) {
      if (!this.done) this.cancel('Đã chuyển về nghe trực tiếp. ' + error.message);
    }
  }

  unavailable() {
    this.cancel('Không có âm thanh nạp sẵn để quét. Đang trở lại chế độ phụ đề thông thường.');
  }

  async readBuffered() {
    let previousStart;
    while (!this.done && this.cursor < this.end - 0.05) {
      if (!this.video.isConnected || this.video.currentSrc !== this.source || !AudioTranscriptScan.eligible(this.video)) {
        return this.cancel();
      }
      const now = this.video.currentTime;
      if (now < this.start - 0.2 || now >= this.end) return this.cancel();
      // A seek can jump past many clusters. Never request their media again.
      const at = this.keepOpening(this.cursor) ? this.cursor : Math.max(this.cursor, now);
      const packet = this.packet(at);
      if (!packet || packet.start === previousStart || packet.start > at + 1) {
        if (previousStart === undefined) return this.unavailable();
        // Do not hold the last words indefinitely at a packet boundary.
        // Use media time so pausing or buffering never times out a scan.
        if (this.samples && now >= this.cursor - 0.5) await this.flush();
        if (this.done) return;
        if (now >= this.cursor + 0.5) return this.unavailable();
        await this.wait(now >= this.cursor - 1 ? 100 : 400);
        continue;
      }
      const data = await new Blob([packet.header, packet.bytes]).arrayBuffer();
      const audio = await this.decoder.decodeAudioData(data);
      if (this.done) return;
      if (packet.start + audio.duration < at - 0.2) return this.unavailable();
      if (packet.start > this.cursor + 0.25) {
        await this.flush();
        this.preRoll.length = 0;
        this.cursor = packet.start;
      }
      await this.consume(audio, packet.start);
      previousStart = packet.start;
    }
  }

  // A room mic can stay above the fixed release threshold between speakers.
  // Estimate the floor from the quietest 160 ms in the last ~6 s. Require
  // clear contrast with speech and cap the gate so soft voices survive.
  observeNoise(rms) {
    this.levelSum += rms;
    if (++this.levelCount < 8) return;
    this.levels.push(this.levelSum / this.levelCount);
    this.levelCount = this.levelSum = 0;
    if (this.levels.length > 38) this.levels.shift();
    const floor = Math.min(...this.levels);
    const loud = Math.max(...this.levels);
    this.noiseGate = loud > 8 * floor ? Math.min(floor * 2.2, this.threshold * 1.5, loud * 0.1) : 0;
  }

  async consume(audio, start) {
    const left = audio.getChannelData(0);
    const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : null;
    const limit = Math.min(left.length, Math.floor((this.end - start) * 16000));
    const offset = Math.max(0, Math.round((this.cursor - start) * 16000));
    if (!this.denoise) return this.consumeFrames(left, right, start, offset, limit);
    // Filter the analysis copy before detecting pauses. Do not alter the player.
    // Bound IPC even for a long local File and retain a little filter context.
    // Shorten the opening packet, then give the denoiser longer context
    // on subsequent packets. Never wait for more data to fill a packet.
    const block = this.autoFilter && this.cursor - this.start < 1 ? 32000 : 64000;
    for (let i = offset; i < limit && !this.done; i += block) {
      const stop = Math.min(i + block, limit);
      const mono = left.slice(i, stop);
      if (right) {
        for (let j = 0; j < mono.length; j++) mono[j] = (mono[j] + right[i + j]) / 2;
      }
      const at = start + i / 16000;
      const prefix = this.filterTail && Math.abs(this.filterEnd - at) < 0.05 ? this.filterTail : [];
      if (!prefix.length) this.wasMusic = false;
      const input = new Float32Array(prefix.length + mono.length);
      input.set(prefix);
      input.set(mono, prefix.length);
      const result = await this.sendPcm(input, at, start + stop / 16000, true);
      if (this.done || !result) return;
      // Very short MSE fragments must accumulate enough contiguous audio
      // for the classifier. The extra prefix never advances the media clock.
      this.filterTail = input.slice(this.autoFilter && mono.length < 14400 ? -14400 : -3200);
      this.filterEnd = start + stop / 16000;
      this.wasMusic = !result.bypass;
      if (result.bypass) {
        await this.consumeFrames(mono, null, at, 0, mono.length);
        continue;
      }
      const bytes = Uint8Array.from(atob(result.pcm), c => c.charCodeAt(0));
      if (bytes.length !== input.length * 2) throw Error('Sai độ dài âm thanh đã lọc.');
      const clean = Float32Array.from(new Int16Array(bytes.buffer, prefix.length * 2), x => x / 32768);
      await this.consumeFrames(clean, null, at, 0, clean.length, mono);
    }
  }

  async consumeFrames(left, right, start, offset, limit, original) {
    // Split on speech pauses, preserving a partial phrase across packet boundaries.
    for (let i = offset; i < limit && !this.done; i += 320) {
      const frame = left.slice(i, Math.min(i + 320, limit));
      if (right) {
        for (let j = 0; j < frame.length; j++) frame[j] = (frame[j] + right[i + j]) / 2;
      }
      this.cursor = start + (i + frame.length) / 16000;
      // GTCRN finds pauses under music but can also erase weak consonants.
      // Detect on its output. Keep most of the original signal for SenseVoice.
      const rms = ZynoAudioUtils.computeRms(frame) * (original ? 1.45 : 1);
      if (original) {
        for (let j = 0; j < frame.length; j++) frame[j] = frame[j] * 0.2 + original[i + j] * 0.8;
      }
      const dialogue = this.automatic && this.sense;
      if (dialogue) this.observeNoise(rms);
      const release = this.sense ? Math.max(this.threshold * 0.23, this.noiseGate) : this.threshold;
      if (!this.samples) {
        if (rms < Math.max(this.threshold, this.noiseGate * 1.3)) {
          // Keep weak initial consonants, even across contiguous packets.
          this.preRoll.push({ frame, rms });
          if (this.preRoll.length > 14) this.preRoll.shift();
          continue;
        }
        // The recognizer gets up to 280 ms of context. The visible cue starts
        // with the voice, not with the start of that context.
        let lead = 0;
        for (let j = this.preRoll.length - 1; j >= 0 && lead < 960; j--) {
          if (this.preRoll[j].rms < this.threshold * 0.25) break;
          lead += this.preRoll[j].frame.length;
        }
        this.speechStart = Math.max(this.start, start + (i - lead) / 16000);
        for (const entry of this.preRoll) this.frames.push(entry.frame);
        this.preRoll.length = 0;
      }
      this.frames.push(frame);
      this.samples += frame.length;
      this.quiet = rms >= release ? 0 : this.quiet + frame.length;
      // Buffered conversation has enough context to keep short hesitations
      // together, then cut at a breath instead of in the middle of a word.
      // The onset includes up to 280 ms of look-behind for the encoder.
      // Do not count that padding as speech when choosing a pause length.
      const speech = Math.round((this.cursor - this.speechStart) * 16000) - this.quiet;
      const silence = !dialogue ? 5600 : speech < 22400 ? 8960 : speech < 46400 ? 5120 : 2560;
      if (this.quiet >= silence || this.samples >= (dialogue ? 88000 : 64000)) await this.flush();
    }
  }

  // A cold model can become ready after the first sentence. Keep only a
  // short, contiguous opening buffer. Never chase old packets across seeks.
  keepOpening(at) {
    return this.automatic && !this.seeked && this.start < 1.5 && at < 10 && this.video.currentTime < 10;
  }

  async flush() {
    const count = this.samples;
    const speech = count - this.quiet;
    const frames = this.frames;
    this.frames = [];
    this.samples = this.quiet = 0;
    if (speech < 2400 || this.done) return;
    const start = this.speechStart;
    const end = Math.min(this.end, start + Math.max(0.65, count / 16000));
    // Do not queue an hour of catch-up work after a seek or a slow cold start.
    if (!this.video.paused && this.video.currentTime > end + 0.2 && !this.keepOpening(start)) return;
    const samples = ZynoAudioUtils.concatFloat32Arrays(frames);
    const result = await this.recognize(samples, start, end);
    if (!result?.text || this.done) return;
    const language = this.timeline.direction === 'auto'
      ? (/^(vi|vietnamese)$/i.test(result.language) ? 'vi' : 'ja') : this.timeline.direction.split('-')[0];
    const inputStart = this.cursor - samples.length / 16000;
    const firstRow = this.rows.length;
    let from = start, index = 0;
    for (const point of result.boundaries || []) {
      const at = inputStart + point.seconds;
      // Keep brief interjections with their next sentence. A cue needs
      // enough screen time to read, even in rapid conversation.
      if (at - from < 0.75 || end - at < 0.65) continue;
      const text = result.text.slice(index, point.index).trim();
      if (text) this.rows.push({ start: from, end: at, text, language, recoveredBy: result.recoveredBy });
      index = point.index;
      from = at;
    }
    this.rows.push({ start: from, end, text: result.text.slice(index).trim(), language, recoveredBy: result.recoveredBy });
    // Resolve a homophone only when recent, adjacent speech establishes
    // the topic. Do not pass dictionary rewrites to the external translator.
    if (this.native && language === 'ja') {
      for (let i = firstRow; i < this.rows.length; i++) {
        const row = this.rows[i];
        const recent = this.rows.slice(Math.max(0, i - 3), i).filter(r => row.start - r.end < 5);
        const reading = globalThis.translatePhrase?.inContext?.(row.text, recent.map(r => r.text));
        if (reading) {
          row.text = reading.text;
          row.recoveredBy = 'SenseVoice · ngữ cảnh';
        }
      }
    }
    // Publish immediately. A second pass must never block this cue.
    this.timeline.tick();
    this.timeline.overlay.syncControlsUI();
    const previous = this.context;
    this.context = null;
    if (!this.automatic || !this.sense || language !== 'ja' || this.done || this.seeked ||
        (!this.native && this.rows.length !== firstRow + 1) || start < this.video.currentTime + 3) return;
    // One batch may contain a greeting and a question. The question still
    // benefits from the answer in the next batch. Keep the original audio
    // including the greeting, but align a repair only to the relevant row.
    const current = { row: this.rows[firstRow], inputStart, samples, multiple: this.rows.length > firstRow + 1 };
    if (previous && previous.row === this.rows[firstRow - 1]) await this.refine(previous, current);
    if (!this.done && !this.seeked) this.context = { ...current, row: this.rows.at(-1) };
  }

  recognize(samples, start, end) {
    return this.sendPcm(samples, start, end, false);
  }

  async sendPcm(samples, start, end, clean) {
    const bytes = new Uint8Array(Int16Array.from(samples, x => Math.round(Math.max(-1, Math.min(1, x)) * 32767)).buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const pcm = btoa(binary);
    let result;
    do {
      if (!this.video.paused && this.video.currentTime > end + 0.2 && !this.keepOpening(start)) return;
      result = await chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_SCAN_PART', session: this.session, pcm, clean, wasMusic: this.wasMusic });
      if (result?.retry) await this.wait(80);
      if (this.done) return;
    } while (result?.retry);
    if (!result || result.cancelled || result.error) throw new Error(result?.error || 'Phiên nhận diện đã dừng.');
    return result;
  }

  // Listen across a pause when the first pass isolated a very short word
  // group. Keep only the previous PCM block. A real time gap is preserved
  // so that the second pass can be split at the original acoustic onset.
  async refine(previous, current) {
    const a = previous.row, b = current.row;
    const lead = () => (a.start - this.video.currentTime) / Math.max(1, this.video.playbackRate || 1);
    if (lead() < 3 || b.start - a.end > 1.25 || Math.min(a.end - a.start, b.end - b.start) > 2 ||
        (globalThis.translatePhrase?.(a.text) && globalThis.translatePhrase?.(b.text))) return;
    const offset = Math.round((current.inputStart - previous.inputStart) * 16000);
    const length = offset + current.samples.length;
    if (offset <= 0 || length > 6.95 * 16000) return;
    const pair = new Float32Array(length);
    pair.set(previous.samples.subarray(0, offset));
    pair.set(current.samples, offset);
    let result;
    try { result = await this.recognize(pair, a.start, b.end); } catch (_) { return; }
    if (this.done || this.seeked || this.video.seeking || lead() < 0.4 || !result?.text) return;
    const split = b.start - previous.inputStart;
    const cut = result.offsets?.find(t => t.seconds >= split - 0.12);
    if (!cut?.index || cut.seconds > split + 0.36 || cut.index >= result.text.length) return;
    const aligned = at => {
      const t = result.offsets.find(p => p.seconds >= at - previous.inputStart - 0.12);
      return t && t.seconds <= at - previous.inputStart + 0.30 ? t.index : null;
    };
    const left = previous.multiple ? aligned(a.start) : 0;
    const right = current.multiple ? aligned(b.end) : result.text.length;
    const candidate = [left == null ? '' : result.text.slice(left, cut.index).trim(),
      right == null ? '' : result.text.slice(cut.index, right).trim()];
    for (const [i, original] of [a, b].entries()) {
      const next = candidate[i];
      // Keep a trusted standalone reading. A replacement needs both an
      // acoustic match and a complete local parse, never just a shared prefix.
      if (original.segment || globalThis.translatePhrase?.(original.text) ||
          !AudioTranscriptScan.related(original.text, next, i === 1 ? a.text : '')) continue;
      const translatedText = globalThis.translatePhrase?.(next);
      if (!translatedText) continue;
      const revised = { start: original.start, end: original.end, text: next, language: 'ja',
        recoveredBy: 'SenseVoice · ngữ cảnh', result: { translatedText, provider: 'Mẫu câu' } };
      const index = this.rows.indexOf(original);
      if (index < 0) continue;
      this.rows[index] = revised;
      if (original === b) current.row = revised;
    }
    if (!this.done) this.timeline.tick();
  }

  static related(first, second, previous = '') {
    const clean = t => t.normalize('NFKC').replace(/[\s\p{P}]/gu, '');
    const a = clean(first), b = clean(second);
    if (a.length < 3 || b.length < 3 || Math.max(a.length, b.length) > 48 || a === b) return false;
    // Bounded edit distance. Allow a misheard character and filler, but
    // never replace a number, polarity or a wholly different utterance.
    const facts = value => value.match(/[零一二三四五六七八九十百千\d]|ない|ません|なかった/gu)?.join('') || '';
    if (facts(a) !== facts(b)) return false;
    let costs = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next.push(Math.min(next[j - 1] + 1, costs[j] + 1, costs[j - 1] + (a[i - 1] !== b[j - 1])));
      }
      costs = next;
    }
    if (costs[b.length] <= Math.max(1, Math.floor(Math.max(a.length, b.length) / 3))) return true;
    // In a continued list, an item just named in the previous cue is
    // independent evidence. Allow one extra character error only then.
    const repeated = /^([ぁ-ヿ一-龯]{4,12})と$/u.exec(b);
    return !!repeated && a.endsWith('と') && a.length >= 4 &&
      clean(previous).includes(repeated[1]) && costs[b.length] === 2;
  }

  wait(ms) {
    return new Promise(resolve => {
      this.wake = resolve;
      this.timeout = setTimeout(resolve, ms);
    });
  }

  cancel(message = '') {
    if (this.done) return;
    this.done = true;
    this.context = null;
    this.abort.abort();
    clearTimeout(this.timeout);
    this.wake?.();
    this.preRoll.length = 0;
    this.frames.length = 0;
    this.timeline.endScan(null);
    if (message && !this.automatic && this.timeline.overlay.isActive) this.timeline.overlay.showError(message);
  }
}
