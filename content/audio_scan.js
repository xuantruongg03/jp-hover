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
    this.sense = timeline.overlay.config.whisperBrowserModel === 'sense-ja';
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

  async consume(audio, start) {
    const left = audio.getChannelData(0);
    const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : null;
    const limit = Math.min(left.length, Math.floor((this.end - start) * 16000));
    const offset = Math.max(0, Math.round((this.cursor - start) * 16000));
    // Split on speech pauses, preserving a partial phrase across packet boundaries.
    for (let i = offset; i < limit && !this.done; i += 320) {
      const frame = left.slice(i, Math.min(i + 320, limit));
      if (right) {
        for (let j = 0; j < frame.length; j++) frame[j] = (frame[j] + right[i + j]) / 2;
      }
      this.cursor = start + (i + frame.length) / 16000;
      const rms = ZynoAudioUtils.computeRms(frame);
      const release = this.sense ? this.threshold * 0.23 : this.threshold;
      if (!this.samples) {
        if (rms < this.threshold) {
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
      const dialogue = this.automatic && this.sense;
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
    const bytes = new Uint8Array(Int16Array.from(samples, x => Math.round(Math.max(-1, Math.min(1, x)) * 32767)).buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const pcm = btoa(binary);
    let result;
    do {
      if (!this.video.paused && this.video.currentTime > end + 0.2 && !this.keepOpening(start)) return;
      result = await chrome.runtime.sendMessage({ action: 'LIVE_CAPTION_SCAN_PART', session: this.session, pcm });
      if (result?.retry) await this.wait(80);
      if (this.done) return;
    } while (result?.retry);
    if (!result || result.cancelled || result.error) throw new Error(result?.error || 'Phiên nhận diện đã dừng.');
    if (!result.text) return;
    const language = this.timeline.direction === 'auto'
      ? (/^(vi|vietnamese)$/i.test(result.language) ? 'vi' : 'ja') : this.timeline.direction.split('-')[0];
    const inputStart = this.cursor - samples.length / 16000;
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
    this.timeline.tick();
    this.timeline.overlay.syncControlsUI();
    // CaptionTimeline translates independently in playback order. A cold
    // translator (including a model download) must never stall recognition.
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
    this.abort.abort();
    clearTimeout(this.timeout);
    this.wake?.();
    this.preRoll.length = 0;
    this.frames.length = 0;
    this.timeline.endScan(null);
    if (message && !this.automatic && this.timeline.overlay.isActive) this.timeline.overlay.showError(message);
  }
}
