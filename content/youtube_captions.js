// Isolated world. Treat everything received from the page as untrusted.
class YouTubeCaptions {
  constructor(onReady) {
    this.onReady = onReady;
  }

  static tracks(video, id) {
    let detail;
    const receive = event => { detail = event.detail; };
    video.addEventListener('zyno:tracks', receive);
    video.dispatchEvent(new CustomEvent('zyno:read-tracks'));
    video.removeEventListener('zyno:tracks', receive);
    if (typeof detail !== 'string' || detail.length > 110000) return [];
    const valid = [];
    try {
      const list = JSON.parse(detail);
      if (!Array.isArray(list)) return [];
      for (const item of list.slice(0, 12)) {
        if (!['ja', 'vi'].includes(item?.lang) || typeof item.url !== 'string') continue;
        const url = new URL(item.url);
        const q = url.searchParams;
        if (url.origin !== location.origin || url.pathname !== '/api/timedtext' ||
            url.username || url.password || q.has('tlang') || q.getAll('v').length !== 1 ||
            q.get('v') !== id || q.get('lang')?.split('-')[0] !== item.lang) continue;
        const automatic = item.automatic === true || q.get('kind') === 'asr';
        q.set('fmt', 'json3');
        valid.push({ url: url.href, lang: item.lang, automatic, canTranslate: item.canTranslate === true });
      }
    } catch (_) { return []; }
    return valid.sort((a, b) => Number(a.automatic) - Number(b.automatic));
  }

  static cues(data, duration) {
    if (!Array.isArray(data?.events)) return [];
    const cues = [];
    for (const event of data.events.slice(0, 30000)) {
      if (!Array.isArray(event?.segs) || !Number.isFinite(event.tStartMs)) continue;
      const startTime = event.tStartMs / 1000;
      if (startTime < 0 || startTime >= duration) continue;
      const text = event.segs.map(part => typeof part?.utf8 === 'string' ? part.utf8 : '')
        .join('').replace(/\s+/gu, ' ').trim();
      if (!text || text.length > 500 || ZynoAudioUtils.isCaptionLoop(text)) continue;
      const previous = cues.at(-1);
      if (previous && startTime < previous.startTime) continue;
      const seconds = Number.isFinite(event.dDurationMs) && event.dDurationMs > 0 ? event.dDurationMs / 1000 : 3;
      const endTime = Math.min(duration, startTime + seconds);
      if (previous && previous.endTime > startTime) {
        // Rolling ASR windows overlap. Avoid redisplaying an unchanged line.
        if (previous.text === text || previous.startTime === startTime) {
          previous.text = text;
          previous.endTime = Math.max(previous.endTime, endTime);
          continue;
        }
        previous.endTime = startTime;
      }
      cues.push({ startTime, endTime, text });
    }
    return cues;
  }

  static async read(track, duration, signal) {
    if (!track) return [];
    try {
      const res = await fetch(track.url, {
        mode: 'same-origin', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        signal: AbortSignal.any([signal, AbortSignal.timeout(4000)])
      });
      if (!res.ok || !res.body) return [];
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let bytes = 0, json = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 4 * 1024 * 1024) { await reader.cancel(); return []; }
        json += decoder.decode(value, { stream: true });
      }
      return YouTubeCaptions.cues(JSON.parse(json + decoder.decode()), duration);
    } catch (_) { return []; } // Unavailable tracks must leave audio usable.
  }

  reset() {
    this.request?.abort();
    this.request = this.bundle = this.video = null;
    this.nextCheck = this.waitUntil = 0;
  }

  get(video, direction, translate, allowYouTubeTranslation = false) {
    const id = JPConstants.youtubeWatchId(location.href);
    if (!id || !AudioTranscriptScan.eligible(video) || video.ended || document.hidden) return null;
    const key = [id, video.currentSrc, direction, translate, allowYouTubeTranslation].join('|');
    if (this.video !== video || this.key !== key) {
      this.reset();
      this.video = video;
      this.key = key;
    }
    if (this.request || Date.now() < this.nextCheck) return this.bundle;
    this.nextCheck = Date.now() + 1000;
    const tracks = YouTubeCaptions.tracks(video, id);
    const source = tracks.find(t => t.lang === (direction === 'vi-ja' ? 'vi' : 'ja')) ||
      (direction === 'auto' && tracks[0]);
    if (!source) return null;
    let target = translate && tracks.find(t => !t.automatic && t.lang !== source.lang);
    // Opt-in only. Ask YouTube for an advertised language of this track.
    // The request contains no local transcript, translation or audio.
    let translated = false;
    if (translate && !target && allowYouTubeTranslation && source.lang === 'ja' && source.canTranslate) {
      const url = new URL(source.url);
      url.searchParams.set('tlang', 'vi');
      target = { url: url.href };
      translated = true;
    }
    const request = this.request = new AbortController();
    // Give the player's tracks a short head start before loading any speech
    // model. The media clock never stops while the request is in progress.
    this.waitUntil = Date.now() + 450;
    const read = track => YouTubeCaptions.read(track, video.duration, request.signal);
    // Don't block a usable original for the 4 s network timeout of a
    // second language. Give a paired response a short grace period, then
    // start local translation. Replace it only with a valid late track.
    const primary = read(source), secondary = read(target);
    primary.then(async cues => {
      const publish = paired => {
        if (request.signal.aborted || this.video !== video || id !== JPConstants.youtubeWatchId(location.href)) return;
        this.waitUntil = 0;
        if (cues.length) this.bundle = { cues, paired, language: source.lang, automatic: source.automatic, translated };
        this.onReady();
      };
      if (!cues.length || !target) return publish([]);
      let timer;
      const early = await Promise.race([secondary, new Promise(resolve => { timer = setTimeout(resolve, 120); })]);
      clearTimeout(timer);
      publish(early || []);
      if (!early) {
        const late = await secondary;
        if (late.length) publish(late);
      }
    });
    return null;
  }
}
