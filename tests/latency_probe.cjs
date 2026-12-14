// Optional real model + playback benchmark. Pass a public YouTube watch URL.
// Use --manual to test the scan button instead of automatic source selection.
const benchmark = require('./models_probe.cjs');
const url = process.argv[2];
if (!/^https:\/\/(www\.)?youtube\.com\/watch\?/.test(url)) {
  throw new Error('Usage: node tests/latency_probe.cjs <YouTube watch URL> [--manual]');
}

benchmark(async ({ ctx, sw, doc }) => {
  await doc.evaluate(() => {
    const context = new AudioContext();
    navigator.mediaDevices.getUserMedia = async () => context.createMediaStreamDestination().stream;
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(24000);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 });
  await page.waitForFunction(() => document.querySelector('#movie_player video')?.currentTime > 0.5);
  await page.evaluate(() => {
    const video = window.video = document.querySelector('#movie_player video');
    window.events = [];
    for (const type of ['ratechange', 'play', 'pause', 'volumechange', 'seeking']) {
      video.addEventListener(type, () => events.push([type, video.currentTime]));
    }
  });
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const config = {
      whisperPreset: 'browser', whisperUseTimeline: true, whisperBrowserDevice: 'wasm',
      whisperShowTranslation: true, whisperBrowserTranslation: 'local',
      whisperDirection: 'ja-vi', whisperShowFurigana: false
    };
    const res = await chrome.runtime.sendMessage({ action: 'OFFSCREEN_START_CAPTURE', target: 'offscreen', config });
    if (!res.success) throw new Error(res.error);
    Object.assign(liveCaptionState, { active: true, tabId: tab.id, startedAt: Date.now(), config });
    broadcastLiveCaptionState();
  });
  const scan = page.locator('#jp-lc-scan-btn');
  if (process.argv.includes('--manual') && await scan.textContent() === 'Quét nền') await scan.click();
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(3000);
    console.log(await page.evaluate(() => {
      const root = document.querySelector('#jp-live-caption-root')?.shadowRoot;
      return {
        time: Math.round(video.currentTime), status: root?.querySelector('#jp-lc-status-text')?.textContent,
        original: root?.querySelector('#jp-lc-primary')?.textContent?.length,
        translated: root?.querySelector('#jp-lc-secondary')?.hidden === false
      };
    }));
  }
  console.log('events', await page.evaluate(() => events));
}).catch(error => { console.error(error); process.exitCode = 1; });
