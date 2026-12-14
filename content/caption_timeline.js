// Timed subtitles belong to the playing video. Only prepare the next few lines,
// and always use the media clock (including pauses, seeks and rate changes).
class CaptionTimeline {
  constructor(overlay) {
    this.overlay = overlay;
    this.scans = new WeakMap();
    this.active = false;
    this.onSeek = () => {
      if (this.scanner) return this.clearLine();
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
    if (this.scanner) return this.scanner.cancel();
    if (this.prepared) {
      this.scans.delete(this.video);
      this.stop();
      return;
    }
    const v = this.overlay.findActiveVideo();
    this.sync(v);
    if (!this.video || !AudioTranscriptScan.eligible(v) || v.seeking || v.duration - v.currentTime < 1) {
      return this.overlay.showError('Chọn video đã tải xong thông tin và còn ít nhất 1 giây. Livestream dùng chế độ nghe trực tiếp.');
    }
    this.busy = null;
    this.current = null;
    clearInterval(this.timer);
    this.overlay.clearSegment();
    this.active = true;
    const scan = this.scanner = new AudioTranscriptScan(this);
    this.rows = scan.rows;
    this.timer = setInterval(() => this.tick(), 100);
    this.overlay.syncControlsUI();
    const ready = await this.notifySource();
    if (this.scanner !== scan) return;
    if (!ready?.success) return scan.cancel('Chưa kết nối được với bộ nhận diện.');
    scan.startReading();
  }

  endScan(prepared) {
    clearInterval(this.timer);
    this.busy = null;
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
      this.timer = setInterval(() => this.tick(), 100);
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
    clearInterval(this.timer);
    this.video?.removeEventListener('seeking', this.onSeek);
    if (this.enabledTrack?.mode === 'hidden') this.enabledTrack.mode = 'disabled';
    this.enabledTrack = null;
    this.video = null;
    this.track = null;
    this.lastCue = null;
    this.firstRow = null;
    this.rows = null;
    this.busy = null;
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
      config.whisperBrowserTranslation, config.whisperUseTimeline, video?.currentSrc,
      location.pathname, location.search].join('|');
    if (this.video !== video || this.key !== key || !isActive) this.stop();
    if (!video || !isActive || config.whisperPreset !== 'browser') return;
    if (!this.video) {
      this.video = video;
      this.key = key;
      this.session = session;
      this.direction = config.whisperDirection || 'ja-vi';
      video.addEventListener('seeking', this.onSeek);
      // Keep text only, scoped to the same media element, video and language.
      // A popup toggle or a scroll out of view must not cost another full pass.
      this.scanKey = [video.currentSrc, location.pathname, location.search, this.direction,
        config.whisperBrowserTranslation, config.whisperBrowserModel].join('|');
      const cached = this.scans.get(video);
      if (cached?.key === this.scanKey) return this.endScan(cached.prepared);
    }
    if (this.scanner || this.prepared) return;
    if (config.whisperUseTimeline === false || isPaused) return;
    const player = video.closest('#movie_player');
    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.srcObject ||
        player?.matches('.ad-showing, .ytp-live, .ytp-live-stream')) {
      if (this.active) this.stop();
      return;
    }
    if (this.loadTrack()) return;
    if (player && /(^|\.)youtube\.com$/.test(location.hostname)) this.loadTranscript();
  }

  accepts(language) {
    return (language === 'ja' || language === 'vi') &&
      (this.direction === 'auto' || this.direction.startsWith(language + '-'));
  }

  loadTrack() {
    const tracks = Array.from(this.video.textTracks).filter(t =>
      ['subtitles', 'captions'].includes(t.kind) && this.accepts(t.language.split('-')[0]));
    const track = tracks.find(t => t.mode === 'showing') || tracks.find(t => t.mode === 'hidden') || tracks[0];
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
      if (this.rows && !this.firstRow) this.stop();
      return false;
    }
    if (this.lastCue === cues[cues.length - 1] && this.rows) return true;
    this.lastCue = cues[cues.length - 1];
    const rows = Array.from(cues, cue => ({
      start: cue.startTime, end: cue.endTime,
      text: (cue.text?.includes('<') ? cue.getCueAsHTML?.().textContent || cue.text : cue.text || '').trim()
    }));
    this.use(rows, track.language.split('-')[0]);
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
      if (this.active) this.stop();
      return;
    }
    this.use(rows, language);
  }

  use(rows, language) {
    this.rows = rows.filter(row => row.text && row.start >= 0 && row.end > row.start);
    if (!this.rows.length) return this.stop();
    this.language = language;
    if (!this.active) {
      this.active = true;
      this.notifySource();
      this.clearLine();
      this.overlay.syncControlsUI();
      this.timer = setInterval(() => this.tick(), 100);
    }
    this.tick();
  }

  tick() {
    if (this.prepared) this.syncPrepared();
    if (!this.active || this.overlay.isPaused || this.video.seeking || !this.video.isConnected) return;
    const now = this.video.currentTime;
    let lo = 0, hi = this.rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.rows[mid].start <= now) lo = mid + 1;
      else hi = mid;
    }
    const current = lo > 0 && this.rows[lo - 1].end > now ? this.rows[lo - 1] : null;
    if (this.current !== current) {
      if (!current) this.clearLine();
      else {
        this.current = current;
        this.display(current);
      }
    }
    if (this.scanner || this.busy || this.overlay.config.whisperShowTranslation === false) return;
    for (let i = current ? lo - 1 : lo; i < this.rows.length; i++) {
      const row = this.rows[i];
      if (row.start > now + 15) break;
      if (!row.result && row.text.length <= 500) {
        this.translate(row);
        break;
      }
    }
  }

  async translate(row) {
    this.busy = row;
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
    if (this.overlay.isPaused && this.current === row) this.current = null;
    if (this.current === row && !this.overlay.isPaused && !this.video.seeking &&
        this.video.currentTime >= row.start && this.video.currentTime < row.end) this.display(row);
  }

  display(row) {
    const ja = (row.language || this.language) === 'ja';
    const result = row.result || {};
    const translated = result.translatedText || '';
    const pending = !row.result && row.text.length <= 500 && this.overlay.config.whisperShowTranslation !== false;
    this.overlay.renderSegment({
      session: this.session, direction: ja ? 'ja-vi' : 'vi-ja', sourceText: row.text,
      capturedAt: Date.now(), japaneseText: ja ? row.text : translated,
      vietnameseText: ja ? translated : row.text, translatedText: translated,
      translationProvider: result.provider, warning: result.warning
    }, !pending);
  }
}
