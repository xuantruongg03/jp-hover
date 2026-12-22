// Timed subtitles belong to the playing video. Only prepare the next few lines,
// and always use the media clock (including pauses, seeks and rate changes).
class CaptionTimeline {
  constructor(overlay) {
    this.overlay = overlay;
    this.scans = new WeakMap();
    this.active = false;
    this.onSeek = () => {
      this.opening = null;
      if (this.scanner) {
        this.scanner.seeked = true;
        return this.clearLine();
      }
      this.clearLine();
      if (this.prepared) return this.syncPrepared();
      this.notifySource();
    };
  }

  notifySource() {
    return chrome.runtime.sendMessage({
      action: 'LIVE_CAPTION_TIMELINE', session: this.session, active: this.active,
      scanning: Boolean(this.scanner), prepared: Boolean(this.prepared)
    }).catch(() => null);
  }

  async toggleScan() {
    if (this.scanner || this.prepared) this.manualStop = this.scanKey;
    if (this.scanner) return this.scanner.cancel();
    if (this.prepared) {
      this.scans.delete(this.video);
      this.stop();
      return;
    }
    const v = this.overlay.findActiveVideo();
    this.sync(v);
    if (this.scanner || this.prepared) return;
    if (!this.video || !AudioTranscriptScan.eligible(v) || v.seeking || v.duration - v.currentTime < 1) {
      return this.overlay.showError('Chọn video đã tải xong thông tin và còn ít nhất 1 giây. Livestream dùng chế độ nghe trực tiếp.');
    }
    this.manualStop = null;
    return this.startScan(new AudioTranscriptScan(this));
  }

  async startScan(scan) {
    this.busy = null;
    this.current = null;
    clearTimeout(this.timer);
    this.overlay.clearSegment();
    this.active = true;
    this.scanner = scan;
    this.opening = null;
    this.openingSeen = 0;
    this.rows = scan.rows;
    this.tick();
    this.overlay.syncControlsUI();
    const ready = await this.notifySource();
    if (this.scanner !== scan) return;
    if (!ready?.success) return scan.cancel('Chưa kết nối được với bộ nhận diện.');
    scan.startReading();
  }

  endScan(prepared) {
    clearTimeout(this.timer);
    if (!prepared) {
      this.busy = null;
      this.retryAfter = Date.now() + 8000;
    }
    this.scanner = null;
    this.prepared = prepared;
    if (prepared) this.scans.set(this.video, { key: this.scanKey, prepared });
    if (!prepared) {
      this.overlay.clearSegment();
      this.current = null;
    }
    this.active = !!prepared;
    this.rows = prepared?.rows;
    this.firstRow = this.lastCue = null;
    this.notifySource();
    this.overlay.syncControlsUI();
    if (prepared) {
      this.tick();
    }
  }

  syncPrepared() {
    const at = this.video.currentTime;
    const inside = at >= this.prepared.start - 0.05 && at < this.prepared.end;
    if (inside === this.active) return;
    this.active = inside;
    this.clearLine();
    this.notifySource();
    this.overlay.syncControlsUI();
  }

  clearLine() {
    this.current = null;
    if (this.overlay.currentSegment) this.overlay.clearSegment();
  }

  stop() {
    this.scanner?.cancel();
    this.prepared = null;
    clearTimeout(this.timer);
    this.video?.removeEventListener('seeking', this.onSeek);
    if (this.enabledTrack?.mode === 'hidden') this.enabledTrack.mode = 'disabled';
    if (this.enabledTarget?.mode === 'hidden') this.enabledTarget.mode = 'disabled';
    this.enabledTrack = null;
    this.enabledTarget = null;
    this.lastTargetCue = null;
    this.video = null;
    this.track = null;
    this.youtubeTrack = null;
    this.lastCue = null;
    this.firstRow = null;
    this.rows = null;
    this.opening = null;
    this.busy = null;
    this.translationSeconds = 0;
    if (this.active) {
      this.active = false;
      this.notifySource();
      this.clearLine();
    }
    this.overlay.syncControlsUI();
  }

  // Called by the overlay's existing player/geometry poll, not on each frame.
  sync(video) {
    const { config, session, isActive, isPaused } = this.overlay;
    if ((this.scanner || this.prepared) && this.video.isConnected && !video) video = this.video;
    const key = [session, config.whisperDirection, config.whisperShowTranslation,
      config.whisperBrowserTranslation, config.whisperUseTimeline, config.whisperYouTubeTranslation, video?.currentSrc,
      location.pathname, location.search].join('|');
    if (this.video !== video || this.key !== key || !isActive) this.stop();
    if (!video || !isActive || config.whisperPreset !== 'browser') return;
    if (!this.video) {
      this.video = video;
      this.key = key;
      if (this.session !== session || this.lastSource !== video.currentSrc) {
        this.lastSource = video.currentSrc;
        this.manualStop = null;
        this.retryAfter = 0;
      }
      this.session = session;
      this.direction = config.whisperDirection || 'ja-vi';
      video.addEventListener('seeking', this.onSeek);
      // Keep text only, scoped to the same media element, video and language.
      // A popup toggle or a scroll out of view must not cost another full pass.
      this.scanKey = [video.currentSrc, location.pathname, location.search, this.direction,
        config.whisperBrowserTranslation, config.whisperBrowserModel].join('|');
      const cached = this.scans.get(video);
      if (cached?.key === this.scanKey && (!cached.prepared.automatic || config.whisperUseTimeline !== false)) {
        return this.endScan(cached.prepared);
      }
    }
    if ((this.prepared && !this.prepared.automatic) || (this.scanner && !this.scanner.automatic)) return;
    if (config.whisperUseTimeline === false || isPaused) return;
    const player = video.closest('#movie_player');
    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.srcObject ||
        player?.matches('.ad-showing, .ytp-live, .ytp-live-stream')) {
      if (this.active) this.stop();
      return;
    }
    if (this.loadTrack() || this.video !== video) return;
    if (!player || !/(^|\.)youtube\.com$/.test(location.hostname)) return;
    const track = this.overlay.youtubeCaptions?.get(video, this.direction, config.whisperShowTranslation !== false,
      config.whisperYouTubeTranslation);
    if (track) {
      if (track === this.youtubeTrack) return;
      this.youtubeTrack = track;
      return this.useCues(track.cues, track.paired, track.language);
    }
    if (this.prepared) return;
    this.loadTranscript();
    if (this.active || this.video !== video || this.manualStop === this.scanKey ||
        Date.now() < this.overlay.youtubeCaptions?.waitUntil ||
        Date.now() < this.retryAfter || video.seeking || video.duration - video.currentTime < 1 ||
        !AudioTranscriptScan.eligible(video)) return;
    // Prefer timed text. When only buffered speech is available, switch from
    // tab capture automatically once a complete audio packet covers the playhead.
    const scan = new AudioTranscriptScan(this);
    const packet = scan.packet(video.currentTime);
    if (packet && packet.start <= video.currentTime + 0.05 && video.currentTime - packet.start < 11) {
      scan.automatic = true;
      // A cold extension may be ready a fraction of a second after playback.
      // Include the opening syllables without seeking the visible player.
      if (this.overlay.timelineOnly && video.currentTime < 5) {
        const first = packet.start > 0.05 ? scan.packet(0) : packet;
        if (first && first.start <= 0.05) scan.start = scan.cursor = first.start;
      }
      this.startScan(scan);
    }
  }

  accepts(language) {
    return (language === 'ja' || language === 'vi') &&
      (this.direction === 'auto' || this.direction.startsWith(language + '-'));
  }

  loadTrack() {
    const available = Array.from(this.video.textTracks).filter(t => ['subtitles', 'captions'].includes(t.kind));
    const tracks = available.filter(t => this.accepts(t.language.split('-')[0]));
    const track = tracks.find(t => t.mode === 'showing') ||
      (tracks.includes(this.track) && this.track.mode === 'hidden' && this.track) ||
      tracks.find(t => t.mode === 'hidden') || tracks[0];
    if (this.track && track !== this.track) {
      this.stop();
      return true;
    }
    if (!track) return false;
    this.track = track;
    if (track.mode === 'disabled' && !this.enabledTrack) {
      this.enabledTrack = track;
      track.mode = 'hidden';
    }
    const cues = track.cues;
    if (!cues?.length) {
      if (this.rows && !this.firstRow && !this.scanner && !this.prepared && !this.youtubeTrack) this.stop();
      return false;
    }
    const language = track.language.split('-')[0];
    const other = language === 'ja' ? 'vi' : 'ja';
    const target = this.overlay.config.whisperShowTranslation !== false &&
      available.find(t => t.language.split('-')[0] === other);
    if (target && target.mode === 'disabled' && !this.enabledTarget) {
      this.enabledTarget = target;
      target.mode = 'hidden';
    }
    this.youtubeTrack = null;
    return this.useCues(cues, target?.cues, language);
  }

  // A publisher may divide the same sentence differently across languages.
  // Accept adjacent pieces only if their outer edges agree on both tracks.
  // Keep the original source timestamps for seeking and sentence replay.
  static alignTracks(rows, paired, provider) {
    const matches = (start, end, first, last) => {
      const tolerance = Math.min(0.35, (end - start) * 0.1);
      return end > start && end - start <= 12 &&
        Math.abs(start - first) <= tolerance && Math.abs(end - last) <= tolerance;
    };
    const adjacent = (end, start) => start >= end - 0.12 && start <= end + 0.45;
    const assign = (row, text) => { row.result = { translatedText: text, provider }; };
    let index = 0;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      while (index < paired.length && paired[index].end <= row.start) index++;
      let best = 0.6, candidate;
      for (let i = index; i < paired.length && paired[i].start < row.end; i++) {
        const target = paired[i];
        if (!target.text) continue;
        const overlap = Math.min(target.end, row.end) - Math.max(target.start, row.start);
        const score = overlap / Math.max(row.end - row.start, target.end - target.start);
        if (score >= best) { best = score; candidate = target; }
        if (Math.abs(target.start - row.start) > 0.35 ||
            Math.min(row.end - row.start, target.end - target.start) < 0.5) continue;
        let joined = target.text;
        for (let j = i + 1; j < paired.length && j <= i + 3; j++) {
          const part = paired[j];
          if (!part.text || !adjacent(paired[j - 1].end, part.start) || part.start >= row.end) break;
          joined += ' ' + part.text;
          if (joined.length > 500) break;
          if (matches(row.start, row.end, target.start, part.end)) {
            assign(row, joined);
            break;
          }
        }
        if (row.result) break;
        for (let j = r + 1; j < rows.length && j <= r + 3; j++) {
          if (!adjacent(rows[j - 1].end, rows[j].start) || rows[j].start >= target.end) break;
          if (matches(target.start, target.end, row.start, rows[j].end)) {
            for (let k = r; k <= j; k++) assign(rows[k], target.text);
            r = j;
            break;
          }
        }
        if (row.result) break;
      }
      if (!row.result && candidate) assign(row, candidate.text);
    }
  }

  useCues(cues, paired, language) {
    const lastTarget = paired?.[paired.length - 1];
    if (this.lastCue === cues[cues.length - 1] && this.lastTargetCue === lastTarget && this.rows) return true;
    this.scanner?.cancel();
    if (this.prepared?.automatic) {
      this.prepared = null;
      this.active = false;
      this.scans.delete(this.video);
    }
    this.busy = null;
    this.opening = null;
    this.lastCue = cues[cues.length - 1];
    this.lastTargetCue = lastTarget;
    const plainText = cue => (cue.text?.includes('<') ? cue.getCueAsHTML?.().textContent || cue.text : cue.text || '').trim();
    const rows = Array.from(cues, cue => ({
      start: cue.startTime, end: cue.endTime, text: plainText(cue)
    }));
    // Prefer an aligned human subtitle over another inference or network call.
    // Do not pair by index: intro titles and missing lines shift entire tracks.
    if (paired?.length) CaptionTimeline.alignTracks(rows, Array.from(paired, cue => {
      const text = plainText(cue);
      return { start: cue.startTime, end: cue.endTime,
        text: globalThis.ZynoAudioUtils?.isCaptionLoop(text) ? '' : text };
    }), this.youtubeTrack?.translated ? 'YouTube tự dịch' : 'Phụ đề gốc');
    this.use(rows, language);
    return true;
  }

  loadTranscript() {
    // Use the transcript already displayed by YouTube. No private player API,
    // automatic clicks, video downloads or requests for other languages.
    const selector = 'transcript-segment-view-model, ytd-transcript-segment-renderer';
    const first = document.querySelector(selector);
    if (!first) {
      if (this.firstRow) this.stop();
      return;
    }
    if (first === this.firstRow && first.textContent === this.firstText &&
        first.parentElement?.childElementCount === this.siblingCount) return;
    this.firstRow = first;
    this.firstText = first.textContent;
    this.siblingCount = first.parentElement?.childElementCount;
    const rows = [];
    for (const el of document.querySelectorAll(selector)) {
      const stamp = el.querySelector('.ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp')?.textContent.trim();
      const text = el.querySelector('span[role="text"], .segment-text')?.textContent.trim();
      if (!text || !/^\d+(?::\d{2}){1,2}$/.test(stamp)) continue;
      const start = stamp.split(':').reduce((total, part) => total * 60 + Number(part), 0);
      const prev = rows.at(-1);
      if (prev && start === prev.start) {
        prev.text += ' ' + text;
        continue;
      }
      if (prev) prev.end = Math.min(prev.end, start);
      rows.push({ start, end: Math.min(start + 12, this.video.duration), text });
    }
    const sample = rows.slice(0, 12).map(row => row.text).join(' ');
    const language = /[\u3040-\u30ff]/u.test(sample) ? 'ja'
      : /[ăâđêôơưạ-ỹ]/iu.test(sample) ? 'vi' : '';
    if (!this.accepts(language)) {
      if (this.active && !this.scanner) this.stop();
      return;
    }
    this.scanner?.cancel();
    this.firstRow = first;
    this.use(rows, language);
  }

  use(rows, language) {
    this.rows = rows.filter(row => row.text && row.start >= 0 && row.end > row.start &&
      !globalThis.ZynoAudioUtils?.isCaptionLoop(row.text));
    if (!this.rows.length) return this.stop();
    this.language = language;
    if (!this.active) {
      this.active = true;
      this.notifySource();
      this.clearLine();
      this.overlay.syncControlsUI();
    }
    this.tick();
  }

  // Keep a single timer. Near a prepared cue, wake at its media timestamp
  // instead of waiting for the next 100 ms poll. Recheck the media clock
  // on every wake so buffering and speed changes never advance the text.
  scheduleTick(until = Infinity) {
    const rate = this.video.playbackRate;
    const delay = this.video.paused || !(rate > 0) ? 100 : Math.min(100, Math.max(8, Math.ceil(until * 1000 / rate)));
    this.timer = setTimeout(() => this.tick(), delay);
  }

  tick() {
    clearTimeout(this.timer);
    if (this.prepared) this.syncPrepared();
    if (!this.video || (!this.active && !this.prepared)) return;
    if (!this.active || this.overlay.isPaused || this.video.seeking || !this.video.isConnected) {
      return this.scheduleTick();
    }
    const now = this.video.currentTime;
    let lo = 0, hi = this.rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.rows[mid].start <= now) lo = mid + 1;
      else hi = mid;
    }
    let current = lo > 0 && this.rows[lo - 1].end > now ? this.rows[lo - 1] : null;
    // Save late opening cues for replay, but never displace a current cue.
    // Inspect each new ASR row once, and only during uninterrupted startup.
    let first = current ? lo - 1 : lo;
    if (this.scanner?.keepOpening?.(now)) first = Math.min(first, this.openingSeen);
    const config = this.overlay.config;
    if (config.whisperShowTranslation !== false && config.whisperBrowserTranslation !== 'online') {
      // The local phrase table remains available while the worker loads.
      for (let i = first; i < this.rows.length && this.rows[i].start <= now + 15; ++i) {
        const row = this.rows[i];
        if (row.result || row.checked || (row.language || this.language) !== 'ja' || row.text.length > 500) continue;
        row.checked = true;
        const phrase = globalThis.translatePhrase?.(row.text);
        if (phrase) row.result = { translatedText: phrase, provider: 'Mẫu câu' };
      }
    }
    if (current || now >= this.openingUntil) this.opening = null;
    if (this.scanner?.keepOpening?.(now)) {
      while (this.openingSeen < lo) {
        const row = this.rows[this.openingSeen++];
        if (row.end > now) continue;
        if (current || row !== this.rows[lo - 1]) this.display(row, true);
        else {
          this.opening = row;
          this.openingUntil = now + 1.25;
        }
      }
    }
    if (this.opening) current = this.opening;
    // Keep the previous line through a brief natural breath. Never resurrect
    // a line after a seek or extend beyond the next cue or a long silence.
    const next = this.rows[lo]?.start ?? Infinity;
    if (!current && this.current && this.current === this.rows[lo - 1] &&
        next - this.current.end <= 0.45 && now < next) current = this.current;
    const end = this.opening ? this.openingUntil : current?.end;
    const boundary = Math.min(end > now ? end : Infinity, next);
    this.scheduleTick(boundary - now);
    if (this.current !== current) {
      if (!current) this.clearLine();
      else {
        this.current = current;
        this.display(current);
      }
    }
    if (this.busy || this.overlay.config.whisperShowTranslation === false) return;
    // If inference usually lasts longer than the current line has left,
    // prepare the next line first. A pause or replay still fills any gaps.
    const readyAt = this.video.paused ? now : now + this.translationSeconds * this.video.playbackRate;
    let fallback;
    for (let i = current ? lo - 1 : lo; i < this.rows.length; i++) {
      const row = this.rows[i];
      if (row.start > now + 15) break;
      if (row.result || row.text.length > 500) continue;
      if (row.end > readyAt) {
        this.translate(row);
        return;
      }
      fallback ??= row;
    }
    if (fallback) return this.translate(fallback);
    // Fill small gaps in replay history once current and upcoming cues
    // are ready. Never request an entire skipped range after a seek.
    for (let i = lo - 1; i >= Math.max(0, lo - 8); --i) {
      const row = this.rows[i];
      if (row.segment && !row.result && row.text.length <= 500 && row.end >= now - 20) {
        return this.translate(row);
      }
    }
  }

  async translate(row) {
    this.busy = row;
    const started = performance.now();
    try {
      const result = await chrome.runtime.sendMessage({
        action: 'LIVE_CAPTION_CUE', session: this.session, text: row.text, language: row.language || this.language
      });
      row.result = result || {};
    } catch (_) {
      row.result = {};
    }
    if (this.busy !== row) return;
    this.busy = null;
    if (row.result.translatedText && row.result.provider !== 'Từ điển') {
      // Bound the influence of a cold download. Avoid a chain of missed
      // subtitles after the model becomes ready.
      const elapsed = Math.min(3, (performance.now() - started) / 1000);
      this.translationSeconds = this.translationSeconds ? 0.65 * this.translationSeconds + 0.35 * elapsed : elapsed;
    }
    if (this.overlay.isPaused && this.current === row) this.current = null;
    if (this.current === row && !this.overlay.isPaused && !this.video.seeking &&
        this.video.currentTime >= row.start && (this.video.currentTime < row.end || this.opening === row)) {
      this.display(row);
    } else if (row.segment && row.result.translatedText) {
      this.overlay.updateHistoryTranslation(row.segment, row.result);
    }
    this.tick();
  }

  display(row, historyOnly = false) {
    const ja = (row.language || this.language) === 'ja';
    const result = row.result || {};
    const translated = result.translatedText || '';
    const segment = {
      session: this.session, direction: ja ? 'ja-vi' : 'vi-ja', sourceText: row.text,
      pending: !row.result && this.overlay.config.whisperShowTranslation !== false && row.text.length <= 500,
      recoveredBy: row.recoveredBy, recovered: this.opening === row, mediaKey: this.scanKey, start: row.start, end: row.end,
      cueDelayMs: translated && !historyOnly && !this.video.seeking
        ? Math.round(1000 * Math.max(0, this.video.currentTime - row.start)) : null,
      capturedAt: Date.now(), japaneseText: ja ? row.text : translated,
      vietnameseText: ja ? translated : row.text, translatedText: translated,
      translationProvider: result.provider, warning: result.warning
    };
    if (!row.result) row.segment = segment;
    if (historyOnly) this.overlay.rememberSegment(segment);
    else this.overlay.renderSegment(segment);
  }
}
