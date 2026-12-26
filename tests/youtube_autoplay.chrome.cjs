// Run with a real WebM/Opus or fragmented M4A file and the imported SenseVoice model.
// Only the watch page and player are local fixtures. Chrome handles MSE,
// unpacked MV3 scripts, decoding, speech recognition and translation.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const [modelDir, audio, ...following] = process.argv.slice(2);
const native = ['native-ja', 'native-clean', 'native-raw'].includes(modelDir);
const online = audio?.startsWith('https://www.youtube.com/watch?');
if (following.length && (online || following.some(file => /^https?:/u.test(file)))) {
  throw new Error('Run each public URL separately, without local media fixtures.');
}

// With a reference onset, dropping the first cue must never pass as a
// fast translation of "the first observed line". Supply one time per file.
const onsets = process.env.FIRST_ONSETS_MS?.split(',').map(Number);
if (onsets) {
  assert.equal(onsets.length, following.length + 1);
  assert.ok(onsets.every(n => Number.isFinite(n) && n >= 0));
}

async function main() {
  const ctx = await chromium.launchPersistentContext('', {
    ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }),
    headless: true, ignoreDefaultArgs: ['--disable-extensions', '--mute-audio'],
    args: ['--enable-unsafe-extension-debugging', '--autoplay-policy=no-user-gesture-required']
  });
  let page, sw, prepared, standbyMs = 0;
  try {
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: process.cwd() });
    sw = ctx.serviceWorkers().find(w => w.url().includes(id)) || await ctx.waitForEvent('serviceworker');
    const setup = await ctx.newPage();
    if (!native) {
      await setup.goto('chrome-extension://' + id + '/popup/models.html#sense-ja');
      await setup.waitForFunction(() => document.querySelector('#status').textContent.includes('Chưa lưu'));
      await setup.locator('#files').setInputFiles(['model.int8.onnx', 'tokens.txt'].map(n => path.resolve(modelDir, n)));
      await setup.waitForFunction(() => document.querySelector('#status').textContent.includes('Đã lưu'));
      await require('./import_translation.cjs')(setup);
    } else {
      assert.ok(!process.env.STANDBY_MS && !process.env.WAIT_READY, 'Start the native process before this test');
      await setup.goto('chrome-extension://' + id + '/popup/popup.html');
      await setup.locator('#whisper-browser-model').selectOption(modelDir, { force: true });
      await setup.waitForFunction(async selected =>
        (await chrome.storage.local.get('jpSettings')).jpSettings.whisperBrowserModel === selected, modelDir);
      await setup.waitForFunction(() => document.querySelector('#native-state').textContent.includes('sẵn sàng'), null, { timeout: 5000 });
    }
    await sw.evaluate(async ({ standby, model }) => {
      const { jpSettings } = await chrome.storage.local.get('jpSettings');
      await chrome.storage.local.set({ jpSettings: { ...jpSettings, whisperBrowserModel: model,
        whisperStandby: standby, whisperShowFurigana: false, whisperBrowserTranslation: 'local', whisperDirection: 'ja-vi' } });
    }, { standby: Boolean(process.env.STANDBY_MS || process.env.WAIT_READY), model: native ? modelDir : 'sense-ja' });
    await setup.close();
    if (process.env.STANDBY_MS || process.env.WAIT_READY) {
      // A separate readiness benchmark. Never wait after opening the video.
      const started = Date.now();
      if (process.env.STANDBY_MS) await new Promise(resolve => setTimeout(resolve, Number(process.env.STANDBY_MS)));
      do {
        prepared = await sw.evaluate(() => chrome.runtime.sendMessage({
          target: 'offscreen', action: 'OFFSCREEN_STANDBY_STATUS'
        }).catch(() => null));
        if (!process.env.WAIT_READY || (prepared?.speech && prepared.translation)) break;
        if (Date.now() - started > 60000) throw Error('Timed out preparing browser models');
        await new Promise(resolve => setTimeout(resolve, 100));
      } while (true);
      standbyMs = Date.now() - started;
      console.log('Preload before navigation (ms)', standbyMs, prepared);
      const before = await sw.evaluate(async () => ({
        loaded: (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length,
        captures: (await chrome.tabCapture.getCapturedTabs()).length, active: liveCaptionState.active
      }));
      assert.deepEqual(before, { loaded: 1, captures: 0, active: false });
    }
    page = await ctx.newPage();
    page.on('pageerror', err => console.error(err.message));
    if (!online && process.env.BROWSE_MS) {
      const home = 'https://www.youtube.com/';
      await page.route(home, route => route.fulfill({ contentType: 'text/html', body: '<title>Local home</title>' }));
      await page.goto(home);
      await page.waitForTimeout(Number(process.env.BROWSE_MS));
    }
    await checkVideo(audio, 0);
    for (const [index, next] of following.entries()) {
      const before = await sw.evaluate(async () => (await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT']
      }))[0]?.documentId);
      assert.ok(before);
      await checkVideo(next, index + 1);
      const after = await sw.evaluate(async () => (await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT']
      }))[0]?.documentId);
      if (!native) assert.equal(after, before, 'Changing videos reloaded the offscreen document');
    }
  } finally { await ctx.close(); }

  async function checkVideo(audio, index) {
    const url = online ? audio : 'https://www.youtube.com/watch?v=localSpeech' + (index || '');
    let failedTrackRequests = 0;
    if (!online) {
      const missing = process.env.BROKEN_TRACK === '1';
      const tracks = missing ? `<script>window.ytInitialPlayerResponse = {
        videoDetails: { videoId: 'localSpeech${index || ''}' },
        captions: { playerCaptionsTracklistRenderer: { captionTracks: [{
          languageCode: 'ja', baseUrl: 'https://www.youtube.com/api/timedtext?v=localSpeech${index || ''}&lang=ja'
        }] } }
      };</script>` : '';
      if (missing) await page.route('https://www.youtube.com/api/timedtext*', route => {
        failedTrackRequests++;
        return route.fulfill({ status: 403, body: '' });
      });
      await page.route(url, route => route.fulfill({ contentType: 'text/html',
        body: '<div id="movie_player"><video style="width:960px;height:540px"></video></div>' + tracks }));
    }
    console.log('Chrome', ctx.browser().version(), online ? url : 'Local MSE player');
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#movie_player video');
    const playback = page.evaluate(async ({ encoded, mime }) => {
      const video = document.querySelector('#movie_player video');
      const events = [], lines = [], shortGaps = [];
      let clearedAt;
      for (const name of ['pause', 'seeking', 'ratechange', 'volumechange']) {
        video.addEventListener(name, () => { if (!video.ended) events.push([name, video.currentTime]); });
      }
      let observed, startedAt;
      function watch() {
        const root = document.querySelector('#jp-live-caption-root')?.shadowRoot;
        if (!root || observed) return;
        observed = true;
        startedAt = video.currentTime;
        const record = () => {
          const original = root.querySelector('#jp-lc-primary')?.textContent;
          const sub = root.querySelector('#jp-lc-secondary');
          if (!original || !sub || !/[ぁ-ヿ一-龯0-9０-９]/u.test(original)) {
            if (lines.length) clearedAt ??= video.currentTime;
            return;
          }
          if (clearedAt != null) {
            const gap = video.currentTime - clearedAt;
            if (gap >= 0 && gap <= 0.45) shortGaps.push(Math.round(gap * 1000));
            clearedAt = null;
          }
          const translation = sub.hidden ? '' : sub.textContent;
          const t = video.currentTime;
          const meta = root.querySelector('#jp-lc-meta');
          const start = Number(meta.dataset.start);
          if (lines.at(-1)?.original !== original || lines.at(-1)?.start !== start) {
            lines.push({ t, original, start, end: Number(meta.dataset.end) });
          }
          if (translation && !lines.at(-1).translation) Object.assign(lines.at(-1), { translatedAt: t, translation,
            provider: meta.dataset.provider || '', recovered: meta.dataset.recovered === 'true' });
        };
        new MutationObserver(record).observe(root, { childList: true, subtree: true, characterData: true, attributes: true });
        record();
      }
      new MutationObserver(watch).observe(document.body, { childList: true, subtree: true });
      watch();
      if (encoded) {
        const stream = new MediaSource();
        video.src = URL.createObjectURL(stream);
        await new Promise(resolve => stream.onsourceopen = resolve);
        const buffer = stream.addSourceBuffer(mime);
        const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
        const append = chunk => new Promise((resolve, reject) => {
          buffer.onupdateend = resolve;
          buffer.onerror = () => reject(Error('MSE append failed'));
          buffer.appendBuffer(chunk);
        });
        const play = video.play();
        // Coalesced init data, split cluster bodies and multiple clusters.
        for (let i = 0; i < bytes.length; i += 75521) await append(bytes.subarray(i, i + 75521));
        stream.endOfStream();
        await play;
      }
      const openedAt = video.currentTime;
      const timeout = encoded && Number.isFinite(video.duration) ? Math.max(35000, 10000 + video.duration * 1000) : 35000;
      await Promise.race([new Promise(r => video.addEventListener('ended', r)), new Promise(r => setTimeout(r, timeout))]);
      return { startedAt, openedAt, time: video.currentTime, ended: video.ended, lines, events, shortGaps,
        status: document.querySelector('#jp-live-caption-root')?.shadowRoot.querySelector('#jp-lc-status-text')?.textContent };
    }, {
      encoded: online ? null : fs.readFileSync(audio).toString('base64'),
      mime: audio.endsWith('.m4a') ? 'audio/mp4; codecs="mp4a.40.2"' : 'audio/webm; codecs="opus"'
    });
    if (process.env.SCREENSHOT) {
      await page.waitForSelector('#jp-lc-secondary:visible');
      await page.locator('#jp-lc-card').screenshot({ path: process.env.SCREENSHOT });
    }
    const result = await playback;
    const state = await sw.evaluate(async () => ({
      timelineOnly: liveCaptionState.timelineOnly, active: liveCaptionState.active,
      captures: (await chrome.tabCapture.getCapturedTabs()).length
    }));
    const first = result.lines[0];
    const onsetMs = onsets?.[index] ?? first?.start * 1000;
    const firstLagMs = Number.isFinite(first?.translatedAt) && Number.isFinite(onsetMs)
      ? Math.round(first.translatedAt * 1000 - onsetMs) : null;
    const report = JSON.stringify({ ...result, ...state, firstLagMs, referenceOnsetMs: onsets?.[index],
      standbyMs: index ? 0 : standbyMs, prepared: index ? undefined : prepared, browseMs: index ? 0 : Number(process.env.BROWSE_MS || 0)
    }, null, 2);
    if (process.env.REPORT) {
      const file = index ? process.env.REPORT + '.' + index + '.json' : process.env.REPORT;
      fs.writeFileSync(file, report + '\n');
    }
    console.log(report);
    assert.equal(state.captures, 0);
    assert.ok(state.active && state.timelineOnly && result.lines.length);
    assert.ok(result.lines.some(line => line.translation), 'No Vietnamese line reached the overlay');
    if (!online) {
      if (process.env.BROKEN_TRACK === '1') assert.equal(failedTrackRequests, 1);
      if (process.env.NO_FLASH === '1') assert.deepEqual(result.shortGaps, []);
      assert.ok(result.ended);
      assert.deepEqual(result.events, []);
    }
    if (process.env.REFERENCES) {
      const expected = JSON.parse(fs.readFileSync(process.env.REFERENCES, 'utf8'));
      assert.deepEqual(result.lines.map(line => [line.original.replace(/[。？]$/u, ''), line.translation]), expected);
    }
    if (onsets) assert.ok(Math.abs(first.start * 1000 - onsetMs) < 500, 'Opening cue missing or misaligned');
    if (process.env.MAX_FIRST_LAG_MS) {
      assert.ok(firstLagMs !== null && firstLagMs >= 0 && firstLagMs < Number(process.env.MAX_FIRST_LAG_MS)
        && first.translatedAt < first.end, 'Missed first translation deadline');
    }
    if (process.env.EXPECT_LINES) assert.equal(result.lines.length, Number(process.env.EXPECT_LINES));
    if (process.env.REQUIRE_TRANSLATION) assert.ok(result.lines.every(line => line.translation));
    if (process.env.MAX_LAG_MS) for (const line of result.lines) {
      assert.ok(line.translatedAt >= line.start && line.translatedAt < line.end && 1000 * (line.translatedAt - line.start) < Number(process.env.MAX_LAG_MS),
        'Translation missed cue deadline: ' + line.original);
    }
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
