// Test the two extension worlds and visible bilingual overlay in Chrome.
// All YouTube routes here are local fixtures, with no preloaded speech models.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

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
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    const requests = [], errors = [];
    let respondLate;
    const waiting = new Promise(resolve => { respondLate = resolve; });
    page.on('pageerror', error => errors.push(error.message));
    const ja = ['今日は休みじゃないです。', '午後三時に来てください。'];
    const vi = ['Hôm nay tôi vẫn làm việc.', 'Hãy đến lúc ba giờ chiều.'];
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/watch') return route.fulfill({ contentType: 'text/html',
        body: '<div id="movie_player"><video style="width:960px;height:540px"></video></div>' });
      if (url.pathname !== '/api/timedtext') return route.abort();
      const lang = url.searchParams.get('tlang') || url.searchParams.get('lang'), video = url.searchParams.get('v');
      requests.push([url.origin, video, lang, url.searchParams.get('fmt'), url.searchParams.get('kind')]);
      const cue = (tStartMs, dDurationMs, utf8) => ({ tStartMs, dDurationMs, segs: [{ utf8 }] });
      if (video === 'broken') return route.fulfill({ status: 403 });
      if (video === 'lagged') {
        if (lang === 'vi') await waiting;
        return route.fulfill({ json: { events: lang === 'ja'
          ? [cue(0, 18000, '水をください。')]
          : [cue(0, 17000, 'Vui lòng cho tôi nước.')] } });
      }
      const events = video === 'second' || video === 'translated'
        ? [cue(0, 19000, lang === 'ja' ? '昨日映画を見ました。' : 'Hôm qua tôi đã xem phim.')]
        : lang === 'ja' ? [cue(0, 4200, ja[0]), cue(5000, 4000, ja[1])]
          : [cue(0, 400, 'Lời mở đầu'), cue(460, 3750, vi[0]), cue(5100, 3900, vi[1])];
      return route.fulfill({ json: { events } });
    });
    await page.goto('https://www.youtube.com/watch?v=first');
    await page.evaluate(async () => {
      const player = document.querySelector('#movie_player');
      const video = player.querySelector('video');
      window.changeTrack = id => {
        const v = lang => location.origin + '/api/timedtext?v=' + id + '&lang=' + lang;
        player.getPlayerResponse = () => ({
          videoDetails: { videoId: id }, playabilityStatus: { status: 'OK' },
          captions: { playerCaptionsTracklistRenderer: { translationLanguages: [{ languageCode: 'vi' }], captionTracks: [
            { languageCode: 'ja', baseUrl: 'https://example.org/api/timedtext?v=first&lang=ja' },
            { languageCode: 'ja', baseUrl: v('ja') + '&tlang=en' },
            { languageCode: 'ja', baseUrl: v('ja') + '&kind=asr', kind: 'asr' },
            { languageCode: 'ja', baseUrl: v('ja'), isTranslatable: true },
            ...(id === 'translated' ? [] : [{ languageCode: 'vi', baseUrl: v('vi') }])
          ] } }
        });
        history.replaceState({}, '', '/watch?v=' + id);
        document.dispatchEvent(new Event('yt-navigate-finish'));
      };
      window.changeTrack('first');
      const bytes = new Uint8Array(44 + 8000 * 30);
      for (const [offset, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) bytes.set(new TextEncoder().encode(text), offset);
      for (const [offset, n] of [[4,bytes.length-8],[16,16],[20,65537],[24,8000],[28,8000],[32,524289],[40,bytes.length-44]]) {
        new DataView(bytes.buffer).setUint32(offset,n,true);
      }
      video.src = URL.createObjectURL(new Blob([bytes], { type:'audio/wav' }));
      await video.play();
    });
    const visible = async (source, target, provider = 'Phụ đề gốc') => {
      await page.getByText(target, { exact: true }).first().waitFor();
      assert.equal(await page.locator('#jp-lc-primary').evaluate(el => {
        const copy = el.cloneNode(true);
        copy.querySelectorAll('rt').forEach(el => el.remove());
        return copy.textContent;
      }), source);
      assert.equal(await page.locator('#jp-lc-meta').getAttribute('data-provider'), provider);
    };
    await visible(ja[0], vi[0]);
    const firstMs = await page.locator('video').evaluate(v => Math.round(v.currentTime * 1000));
    const tooltip = await page.locator('#jp-lc-meta').getAttribute('title');
    assert.match(tooltip, /mốc đầu câu \d+ ms/u);
    console.log('First paired caption (ms)', firstMs);
    assert.ok(firstMs < 1000, 'The first paired caption missed its deadline');
    await page.evaluate(() => { document.querySelector('video').currentTime = 5.5; });
    await visible(ja[1], vi[1]);
    await page.evaluate(() => window.changeTrack('second'));
    await visible('昨日映画を見ました。', 'Hôm qua tôi đã xem phim.');
    await page.evaluate(() => window.changeTrack('broken'));
    await page.waitForTimeout(1000);
    assert.equal(await page.locator('#jp-lc-secondary').isVisible(), false);
    assert.equal(requests.length, 6);
    const popup = await ctx.newPage();
    await popup.goto('chrome-extension://' + id + '/popup/popup.html');
    const option = popup.locator('#opt-youtube-translation');
    assert.equal(await option.isChecked(), false);
    await option.evaluate(el => el.click());
    await popup.waitForFunction(async () => (await chrome.storage.local.get('jpSettings')).jpSettings.whisperYouTubeTranslation);
    await popup.close();
    await page.bringToFront();
    await page.evaluate(() => window.changeTrack('translated'));
    await visible('昨日映画を見ました。', 'Hôm qua tôi đã xem phim.', 'YouTube tự dịch');
    assert.deepEqual(requests.filter(entry => entry[1] === 'translated').map(entry => entry[2]), ['ja', 'vi']);
    for (const [origin, , , fmt, kind] of requests) {
      assert.equal(origin, 'https://www.youtube.com');
      assert.equal(fmt, 'json3');
      assert.equal(kind, null);
    }
    // A stalled secondary track must not hold the original hostage.
    await page.evaluate(() => window.changeTrack('lagged'));
    await visible('水をください。', 'Cho tôi nước.', 'Mẫu câu');
    respondLate();
    await visible('水をください。', 'Vui lòng cho tôi nước.');
    assert.deepEqual(errors, []);
    assert.equal(await sw.evaluate(async () => (await chrome.tabCapture.getCapturedTabs()).length), 0);
    console.log('Passed advertised tracks, human over ASR, timing, seek, video change, failed request and no tab capture.');
  } finally { await ctx.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
