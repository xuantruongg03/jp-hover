// Real Chrome MV3, real popup controls, no downloads. A local watch-page
// fixture supplies timed text. Inject transient and persistent capture errors.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');

async function main() {
  const ctx = await chromium.launchPersistentContext('', {
    ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }),
    headless: true, ignoreDefaultArgs: ['--disable-extensions', '--mute-audio'],
    args: ['--enable-unsafe-extension-debugging', '--autoplay-policy=no-user-gesture-required']
  });
  try {
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: process.cwd() });
    const sw = ctx.serviceWorkers().find(w => w.url().includes(id)) || await ctx.waitForEvent('serviceworker');
    const popup = await ctx.newPage();
    await popup.goto('chrome-extension://' + id + '/popup/popup.html');
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    const url = 'https://www.youtube.com/watch?v=first';
    await p.route(url, route => route.fulfill({ contentType: 'text/html',
      body: '<div id="movie_player" class="ad-showing"><video style="width:960px;height:540px"></video></div>' }));
    await p.goto(url);
    await p.evaluate(async () => {
      const video = document.querySelector('video');
      // Build a short silent WAV with finite duration and no network requests.
      const bytes = new Uint8Array(44 + 8000 * 30).fill(128);
      const view = new DataView(bytes.buffer);
      for (const [pos, key] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
        for (let i = 0; i < key.length; i++) bytes[pos + i] = key.charCodeAt(i);
      }
      for (const [pos, n] of [[4,bytes.length-8],[16,16],[20,65537],[24,8000],[28,8000],[32,524289],[40,bytes.length-44]]) {
        view.setUint32(pos,n,true);
      }
      video.src = URL.createObjectURL(new Blob([bytes], {type:'audio/wav'}));
      const ja = video.addTextTrack('subtitles', 'Japanese', 'ja');
      ja.mode = 'hidden';
      ja.addCue(new VTTCue(0, 30, '駅はどこですか？'));
      await video.play();
    });
    const state = () => sw.evaluate(async () => ({
      active: liveCaptionState.active, auto: !!liveCaptionState.autoDocument,
      timelineOnly: liveCaptionState.timelineOnly, captures: (await chrome.tabCapture.getCapturedTabs()).filter(t => t.status === 'active').length
    }));
    const wait = async check => {
      for (let i = 0; i < 80; i++) {
        if (check(await state())) return;
        await p.waitForTimeout(50);
      }
      throw Error(JSON.stringify(await state()));
    };
    const clickPopup = async active => {
      // Keep the player tab in front while invoking the extension page's handler.
      await popup.reload();
      await popup.waitForFunction(active => document.getElementById('btn-toggle-live-caption').classList.contains('is-recording') === active, active, { polling:50, timeout:4000 });
      await popup.evaluate(() => document.getElementById('btn-toggle-live-caption').click());
    };
    await p.waitForTimeout(300);
    assert.equal((await state()).active, false, 'skip preroll ads');
    await p.evaluate(() => document.querySelector('#movie_player').classList.remove('ad-showing'));
    await p.getByText('Nhà ga ở đâu?', { exact:true }).waitFor();
    assert.deepEqual(await state(), { active:true, auto:true, timelineOnly:true, captures:0 });
    await clickPopup(true);
    await wait(s => !s.active);
    await p.waitForTimeout(1000);
    assert.equal((await state()).active, false, 'manual dismissal survives player events');
    await clickPopup(false);
    await p.getByText('Nhà ga ở đâu?', { exact:true }).waitFor();
    assert.deepEqual(await state(), { active:true, auto:false, timelineOnly:true, captures:0 });
    await clickPopup(true);
    await wait(s => !s.active);
    await p.evaluate(() => {
      history.pushState({}, '', '/watch?v=second');
      document.dispatchEvent(new Event('yt-navigate-finish'));
    });
    await wait(s => s.auto);
    await sw.evaluate(async () => {
      const { jpSettings } = await chrome.storage.local.get('jpSettings');
      await chrome.storage.local.set({ jpSettings: { ...jpSettings, whisperAutoYouTube:false } });
    });
    await wait(s => !s.active);
    await p.waitForTimeout(550);
    assert.equal((await state()).active, false, 'disabled');
    console.log('Passed ad skip, auto start, manual dismissal, popup start without capture, SPA navigation and opt-out.');
    // Explicit capture still works on a page that has no YouTube packets.
    const local = 'http://localhost/watch';
    await p.route(local, route => route.fulfill({ contentType: 'text/html', body: '<title>Playback</title>' }));
    await p.goto(local);
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type:'tab' }] });
    const targetId = targetInfos.find(t => t.url === local).targetId;
    await cdp.send('Extensions.triggerAction', { id, targetId });
    await sw.evaluate(() => {
      const getId = getTabCaptureStreamId;
      self.attempts = 0;
      getTabCaptureStreamId = async tabId => {
        if (++self.attempts === 1) throw Error('Error starting tab capture');
        return getId(tabId);
      };
    });
    await clickPopup(false);
    await wait(s => s.active && !s.timelineOnly && s.captures === 1);
    assert.equal(await sw.evaluate(() => self.attempts), 2);
    await sw.evaluate(() => stopLiveCaption());
    await wait(s => !s.active && !s.captures);
    console.log('Passed one transient tab-capture failure, real Chrome capture on retry, and clean stop.');
    await sw.evaluate(() => {
      self.attempts = 0;
      getTabCaptureStreamId = async () => {
        self.attempts++;
        throw Error('Error starting tab capture');
      };
    });
    await clickPopup(false);
    await popup.waitForFunction(() => document.querySelector('#jp-popup-toast')?.textContent
      .includes('Chrome không mở được âm thanh tab'), null, { polling:50, timeout:4000 });
    assert.equal(await sw.evaluate(() => self.attempts), 2);
    assert.equal((await state()).active, false);
    assert.equal(await popup.locator('#btn-toggle-live-caption').isDisabled(), false);
    console.log('Passed bounded retry, actionable error and unlocked popup after a persistent failure.');
  } finally { await ctx.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
