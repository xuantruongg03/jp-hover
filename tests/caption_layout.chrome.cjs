// Run from the extension root with playwright-core and Chrome installed.
// Uses a disposable Chrome profile. No microphone, network or model downloads.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

async function checkLayout(page, anchored = true) {
  await page.bringToFront();
  await page.waitForFunction(anchored => {
    const panel = document.querySelector('#jp-live-caption-root')?.shadowRoot?.querySelector('.jp-lc-wrapper');
    if (!panel || panel.hidden) return false;
    const box = panel.getBoundingClientRect();
    const video = document.querySelector('#player video').getBoundingClientRect();
    const left = Math.max(0, video.left);
    const right = Math.min(innerWidth, video.right);
    const bottom = Math.min(innerHeight, video.bottom);
    return box.top >= Math.max(0, video.top) && box.left >= left && box.right <= right && box.bottom <= bottom &&
      (!anchored || (Math.abs(box.left + box.right - left - right) < 3 && Math.abs(bottom - box.bottom - 54) < 2));
  }, anchored, { timeout: 5000, polling: 50 });
}

async function main() {
  const ctx = await chromium.launchPersistentContext('', {
    ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }),
    headless: true, ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging'], viewport: { width: 1280, height: 800 }
  });
  try {
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: process.cwd() });
    const doc = await ctx.newPage();
    const warnings = [];
    doc.on('console', msg => { if (msg.text().includes('powerPreference')) warnings.push(msg.text()); });
    await doc.goto('chrome-extension://' + id + '/offscreen/offscreen.html');
    const gpu = await doc.evaluate(async () => {
      await import('./model_runtime.js');
      const { env } = await import('./vendor/ort.webgpu.min.mjs');
      const hint = env.webgpu.powerPreference;
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: hint });
      return { hint, available: Boolean(adapter) };
    });
    assert.equal(gpu.hint, undefined);
    assert.deepEqual(warnings, []);
    console.log('WebGPU adapter', gpu.available, 'without powerPreference');
    const sw = ctx.serviceWorkers().find(w => w.url().includes(id)) || await ctx.waitForEvent('serviceworker');
    async function tab(name, width) {
      const page = await ctx.newPage();
      const url = 'http://localhost/' + name;
      await page.route(url, r => r.fulfill({ contentType: 'text/html', body:
        '<style>body{height:1800px;margin:0}#player{position:absolute;top:100px;left:50px;width:' + width +
        'px;height:480px}video{width:100%;height:100%}</style><body>' +
        '<video style="position:absolute;left:-2000px;width:1600px"></video><div id="player"><video></video></div></body>' }));
      await page.goto(url);
      const tabId = await sw.evaluate(async url => (await chrome.tabs.query({ url }))[0].id, url);
      return { page, tabId };
    }
    async function show({ page, tabId }, direction) {
      await page.bringToFront();
      await sw.evaluate(async ({ tabId, direction }) => {
        const previous = liveCaptionState.tabId;
        if (previous) await chrome.tabs.sendMessage(previous, { action:'LIVE_CAPTION_STATE', state:{active:false} });
        Object.assign(liveCaptionState, { active:true, tabId, startedAt: Date.now(), config:{whisperShowFurigana:false} });
        await chrome.tabs.sendMessage(tabId, { action:'LIVE_CAPTION_STATE', state:getLiveCaptionSnapshot() });
        const ja = '今日はいい天気です。', vi = 'Hôm nay trời đẹp.';
        await chrome.tabs.sendMessage(tabId, { action:'LIVE_CAPTION_SUBTITLE', segment:{
          session:liveCaptionState.startedAt, direction, japaneseText:ja, vietnameseText:vi,
          sourceText:direction === 'ja-vi' ? ja : vi, translatedText:direction === 'ja-vi' ? vi : ja
        } });
      }, { tabId, direction });
      assert.equal(await page.locator('#jp-lc-primary').textContent(), '今日はいい天気です。');
      assert.equal(await page.locator('#jp-lc-secondary').textContent(), 'Hôm nay trời đẹp.');
      assert.equal(await page.locator('.jp-lc-lang-tag').count(), 0);
    }
    async function geometry(page) {
      return Promise.all(['#jp-lc-card', '#jp-lc-drag-handle', '#jp-lc-primary', '#jp-lc-stop-btn']
        .map(selector => page.locator(selector).boundingBox()));
    }
    async function stressLayout({ page, tabId }) {
      const before = await geometry(page);
      for (const phase of ['long', 'pending', 'warning']) {
        await sw.evaluate(async ({ tabId, phase }) => {
          const text = 'これは長い文章です。'.repeat(22);
          await chrome.tabs.sendMessage(tabId, { action: 'LIVE_CAPTION_SUBTITLE', segment: {
            session: liveCaptionState.startedAt, direction: 'ja-vi', sourceText: text, japaneseText: text,
            translatedText: phase === 'long' ? 'Xin chào. '.repeat(45) : '', pending: phase === 'pending',
            warning: phase === 'warning' ? 'Đang thử lại. '.repeat(18) : ''
          } });
        }, { tabId, phase });
        await page.waitForTimeout(120);
        assert.deepEqual(await geometry(page), before, phase);
        assert.ok(await page.locator('#jp-lc-primary').evaluate(el => el.scrollHeight > el.clientHeight));
        if (phase === 'warning') assert.ok(await page.locator('#jp-lc-error').isVisible());
      }
    }
    const a = await tab('a', 1100);
    const b = await tab('b', 580);
    await show(a, 'ja-vi');
    await checkLayout(a.page);
    await stressLayout(a);
    const handle = a.page.locator('#jp-lc-drag-handle');
    const start = await handle.boundingBox();
    await a.page.mouse.move(start.x + 12, start.y + 12);
    await a.page.mouse.down();
    await a.page.mouse.move(100, 170, { steps: 4 });
    await a.page.mouse.up();
    const dragged = await handle.boundingBox();
    assert.ok(dragged.y < start.y - 100);
    await show(b, 'vi-ja');
    await checkLayout(b.page);
    assert.equal(await handle.isVisible(), false);
    await b.page.evaluate(() => window.scrollTo(0, 120));
    await checkLayout(b.page);
    await b.page.setViewportSize({ width: 520, height: 395 });
    await checkLayout(b.page);
    await stressLayout(b);
    await b.page.evaluate(() => document.querySelector('#player').requestFullscreen());
    await checkLayout(b.page);
    await b.page.evaluate(() => document.exitFullscreen());
    await checkLayout(b.page);
    await show(a, 'ja-vi');
    await checkLayout(a.page, false);
    assert.ok(Math.abs((await handle.boundingBox()).y - dragged.y) < 2);
    await handle.dblclick({ position: { x: 12, y: 12 } });
    await checkLayout(a.page);
    console.log('Passed tab switch, both directions, scrolling, resize, fullscreen, drag and reset');
    await doc.evaluate(() => {
      window.requests = [];
      chrome.runtime.onMessage.addListener((msg, sender, reply) => {
        if (msg.action !== 'OFFSCREEN_TRANSLATE') return;
        requests.push(msg.text);
        reply({ translatedText: 'vi ' + msg.text, provider: 'test' });
      });
    });
    await a.page.evaluate(async () => {
      const video = document.querySelector('#player video');
      const buffer = new ArrayBuffer(44 + 8000 * 60);
      const view = new DataView(buffer);
      for (const [offset, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
        for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
      }
      for (const [offset, value] of [[4, buffer.byteLength - 8], [16, 16], [20, 65537], [24, 8000],
        [28, 8000], [32, 524289], [40, buffer.byteLength - 44]]) view.setUint32(offset, value, true);
      const loaded = new Promise(resolve => video.onloadedmetadata = resolve);
      video.src = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
      await loaded;
      const track = video.addTextTrack('subtitles', 'Japanese', 'ja');
      for (const [start, text] of [[0, '一'], [5, '二'], [30, '三']]) track.addCue(new VTTCue(start, start + 4, text));
      track.mode = 'disabled';
    });
    await sw.evaluate(async () => {
      Object.assign(liveCaptionState.config, { whisperPreset: 'browser', whisperDirection: 'ja-vi', whisperUseTimeline: true });
      broadcastLiveCaptionState();
    });
    await doc.waitForFunction(() => requests.length >= 2, null, { timeout: 5000 });
    assert.deepEqual(await doc.evaluate(() => requests), ['一', '二']);
    assert.equal(await a.page.locator('#jp-lc-secondary').textContent(), 'vi 一');
    const seek = async (at, expected) => {
      await a.page.evaluate(at => { document.querySelector('#player video').currentTime = at; }, at);
      await a.page.waitForFunction(expected => {
        const el = document.querySelector('#jp-live-caption-root').shadowRoot.querySelector('#jp-lc-secondary');
        return !el.hidden && el.textContent === expected;
      }, expected, { timeout: 3000 });
    };
    const beforeSilence = await geometry(a.page);
    await a.page.evaluate(() => { document.querySelector('#player video').currentTime = 4.4; });
    await a.page.locator('#jp-lc-secondary').waitFor({ state: 'hidden', timeout: 2000 });
    await a.page.waitForTimeout(150);
    assert.deepEqual(await geometry(a.page), beforeSilence, 'silence');
    await seek(5, 'vi 二');
    assert.deepEqual(await geometry(a.page), beforeSilence, 'next cue');
    console.log('Caption geometry unchanged for long text, pending, errors, silence and next cue.');
    await seek(31, 'vi 三');
    await seek(1, 'vi 一');
    assert.deepEqual(await doc.evaluate(() => requests), ['一', '二', '三']);
    await a.page.evaluate(() => {
      const vi = document.querySelector('#player video').addTextTrack('subtitles', 'Vietnamese', 'vi');
      vi.addCue(new VTTCue(0, 0.4, 'Mở đầu'));
      vi.addCue(new VTTCue(0.5, 4.1, 'Một'));
      vi.addCue(new VTTCue(5.1, 8.9, 'Hai'));
      vi.mode = 'disabled';
    });
    await seek(1.2, 'Một');
    await seek(7, 'Hai');
    await a.page.locator('#jp-lc-replay-btn').click();
    await a.page.waitForFunction(() => {
      const video = document.querySelector('#player video');
      return !video.paused && video.currentTime >= 5 && video.currentTime < 6;
    }, null, { timeout: 3000 });
    assert.deepEqual(await doc.evaluate(() => requests), ['一', '二', '三']);
    await sw.evaluate(() => {
      liveCaptionState.config.whisperUseTimeline = false;
      broadcastLiveCaptionState();
    });
    await a.page.waitForFunction(() => Array.from(document.querySelector('#player video').textTracks)
      .every(t => t.mode === 'disabled'), null, { timeout: 3000 });
    // Restoring track modes happens in the page before the MV3 worker
    // receives the timeline-off message. Check both sides of that handoff.
    const deadline = Date.now() + 3000;
    while (await sw.evaluate(() => liveCaptionState.timeline) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(await sw.evaluate(() => liveCaptionState.timeline), false);
    console.log('Passed timed captions, 15s lookahead, seeks, cache and return to live audio.');
  } finally {
    await ctx.close();
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
