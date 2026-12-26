// Real Chrome playback, audio decoding and extension messaging. Stub the model
// outputs, tab capture and (with --youtube) the buffered packet. No external media.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await chromium.launchPersistentContext('', {
    ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }),
    headless: true, ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-extension-debugging']
  });
  try {
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: process.cwd() });
    const sw = ctx.serviceWorkers().find(w => w.url().includes(id)) || await ctx.waitForEvent('serviceworker');
    const doc = await ctx.newPage();
    await doc.goto('chrome-extension://' + id + '/offscreen/offscreen.html');
    await doc.evaluate(() => {
      window.ctx = new AudioContext();
      // A detached destination can be collected while Chrome is still
      // connecting the worklet, ending its track in the middle of startup.
      window.destination = ctx.createMediaStreamDestination();
      navigator.mediaDevices.getUserMedia = async () => destination.stream;
      window.tones = [];
      window.pendingTranslation = new Promise(resolve => { window.finishDownload = resolve; });
      BrowserCaption.prototype.prepareTranslation = async () => {};
      BrowserCaption.prototype.load = async () => {};
      BrowserCaption.prototype.transcribe = async pcm => {
        await new Promise(resolve => setTimeout(resolve, 200));
        let changes = 0, sound = 0;
        for (let i = 1; i < pcm.length; i++) {
          if (pcm[i - 1] < 0 && pcm[i] >= 0) changes++;
          if (pcm[i]) sound++;
        }
        tones.push(changes * 16000 / sound);
        return { text: '音声' + tones.length, language: 'ja' };
      };
      BrowserCaption.prototype.translate = async text => {
        await pendingTranslation;
        return { translatedText: 'vi ' + text };
      };
    });
    // This test owns a simulated live session. The automatic no-capture
    // startup path is exercised separately in caption_start.chrome.cjs.
    // Wait for onInstalled to finish writing the initial settings. Otherwise
    // its default auto-start can replace this fixture's simulated capture.
    await doc.waitForFunction(async () => !!(await chrome.storage.local.get('jpSettings')).jpSettings,
      null, { timeout: 6000 });
    await sw.evaluate(async () => {
      const { jpSettings } = await chrome.storage.local.get('jpSettings');
      await chrome.storage.local.set({ jpSettings: { ...jpSettings, whisperAutoYouTube: false } });
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', err => console.log(err.message));
    const automatic = process.argv.includes('--youtube');
    const url = automatic ? 'https://www.youtube.com/watch?v=fixture' : 'http://localhost/watch';
    await p.route(url, route => route.fulfill({contentType: 'text/html',
      body: '<div id="movie_player"><video style="width:960px;height:540px"></video></div>' }));
    await p.goto(url);
    await p.evaluate(async automatic => {
      const buffer = new ArrayBuffer(44 + 48000 * 8);
      const view = new DataView(buffer);
      for (const [offset, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
        for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
      }
      for (const [offset, value] of [[4, buffer.byteLength - 8], [16, 16], [20, 65537], [24, 48000],
        [28, 48000], [32, 524289], [40, buffer.byteLength - 44]]) view.setUint32(offset, value, true);
      for (let n = 44; n < buffer.byteLength; n++) {
        const time = (n - 44) / 48000;
        const tone = time < 1 ? 100 : time < 3.4 ? 440 : time < 4.5 ? 0 : 650;
        view.setUint8(n, Math.round(128 + Math.sin(time * 2 * Math.PI * tone) * 90));
      }
      const v = window.video = document.querySelector('video');
      if (automatic) v.addEventListener('zyno:read-audio', () => {
        v.dispatchEvent(new CustomEvent('zyno:audio-packet', {
          detail: { start: 0, header: buffer.slice(0, 44), bytes: buffer.slice(44) }
        }));
      });
      v.src = URL.createObjectURL(new Blob([buffer], {type:'audio/wav'}));
      await new Promise(r => v.oncanplay = r);
      v.playbackRate = 1.25;
      v.currentTime = 1;
      await new Promise(r => v.onseeked = r);
    }, automatic);
    await sw.evaluate(async automatic => {
      const { jpSettings } = await chrome.storage.local.get('jpSettings');
      if (jpSettings.whisperAutoYouTube !== false) throw Error('fixture lost its auto-start opt-out');
      const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
      const config = { whisperPreset:'browser', whisperUseTimeline:automatic, whisperShowTranslation:true,
        whisperBrowserTranslation:'local', whisperDirection:'ja-vi', whisperShowFurigana:false };
      const response = await chrome.runtime.sendMessage({ action:'OFFSCREEN_START_CAPTURE', target:'offscreen', config });
      if (!response.success) throw Error(response.error);
      Object.assign(liveCaptionState, { active:true, tabId:tab.id, startedAt:Date.now(), config });
      broadcastLiveCaptionState();
    }, automatic);
    const scan = p.locator('#jp-lc-scan-btn');
    const state = () => p.evaluate(() => [video.currentTime, video.playbackRate, video.muted, video.paused, video.preservesPitch]);
    await p.evaluate(async () => {
      await video.play();
      window.events = [];
      for (const type of ['pause','play','volumechange','seeking','ratechange']) {
        video.addEventListener(type, () => events.push(type));
      }
    });
    const before = await state();
    if (!automatic) await scan.click();
    try {
      await p.getByText('Xóa bản quét', {exact:true}).waitFor();
      assert.equal(await doc.evaluate(() => tones.length), 2);
      assert.equal(await p.locator('#jp-lc-primary').textContent(), '音声1');
      assert.equal(await p.locator('#jp-lc-secondary').isVisible(), false);
      await doc.evaluate(() => finishDownload());
      await p.getByText('vi 音声1', {exact:true}).waitFor();
    } catch (err) {
      console.log(await state(), await p.locator('#jp-lc-card').innerText(), await doc.evaluate(() => tones));
      throw err;
    }
    const after = await state();
    assert.ok(after[0] > before[0]);
    assert.deepEqual(after.slice(1), [1.25, false, false, true]);
    assert.deepEqual(await p.evaluate(() => events), []);
    await p.evaluate(() => video.pause());
    await sw.evaluate(async () => {
      await chrome.tabs.sendMessage(liveCaptionState.tabId, { action:'LIVE_CAPTION_STATE', state:{active:false} });
      liveCaptionState.startedAt = Date.now();
      broadcastLiveCaptionState();
    });
    await p.getByText('Xóa bản quét', {exact:true}).waitFor();
    await p.evaluate(() => { video.currentTime = 5.7; });
    await p.getByText('vi 音声2', {exact:true}).waitFor();
    await p.evaluate(() => { video.currentTime = 2; });
    await p.getByText('vi 音声1', {exact:true}).waitFor();
    const tones = await doc.evaluate(() => window.tones);
    console.log('Scanned frequencies', tones);
    assert.equal(tones.length, 2);
    assert.ok(Math.abs(tones[0]-440) < 28 && Math.abs(tones[1]-650) < 35);
    await scan.click();
    await p.getByText('Quét nền', {exact:true}).waitFor();
    const paused = await state();
    await scan.click();
    await p.getByText('Dừng quét', {exact:true}).click();
    assert.deepEqual(await state(), paused);
    console.log('Passed normal uninterrupted playback, bilingual timeline, cache, seek, deletion and cancellation while paused.');
  } finally { await ctx.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
