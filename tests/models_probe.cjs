// Optional benchmark. Uses a temporary profile and may download Whisper and
// M2M100. Set ZYNO_BENCH_PROFILE to a dedicated test directory for warm runs.
const { chromium } = require('playwright-core');

async function benchmark(run) {
  const ctx = await chromium.launchPersistentContext(process.env.ZYNO_BENCH_PROFILE || '', {
    ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }),
    headless: true, ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-extension-debugging']
  });
  try {
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: process.cwd() });
    const sw = ctx.serviceWorkers().find(w => w.url().includes(id)) || await ctx.waitForEvent('serviceworker');
    const doc = await ctx.newPage();
    doc.on('console', m => {
      if (m.text().startsWith('BENCH') || m.type() === 'error') console.log(m.text().slice(0, 170));
    });
    await doc.goto('chrome-extension://' + id + '/offscreen/offscreen.html');
    await doc.evaluate(() => {
      for (const method of ['transcribe', 'translate', 'load']) {
        const original = BrowserCaption.prototype[method];
        BrowserCaption.prototype[method] = async function (...args) {
          const start = performance.now();
          const result = await original.apply(this, args);
          console.log('BENCH', method, Math.round(performance.now() - start), 'ms',
            result?.provider || result?.error || '', result?.text?.length || result?.translatedText?.length || 0);
          return result;
        };
      }
    });
    console.log(await doc.evaluate(async () => ({
      version: chrome.runtime.getManifest().version, isolated: crossOriginIsolated, cores: navigator.hardwareConcurrency,
      native: await globalThis.Translator?.availability({ sourceLanguage: 'ja', targetLanguage: 'vi' })
    })));
    await run({ ctx, sw, doc });
  } finally { await ctx.close(); }
}

module.exports = benchmark;
if (require.main === module) {
  benchmark(async ({ doc }) => {
    console.log(await doc.evaluate(async () => {
      const cap = new BrowserCaption({ whisperBrowserDevice: 'wasm' }, () => {});
      await cap.load();
      const lines = ['今日は何を食べますか？', '毎朝、駅まで歩いて行きます。', '明日は学校に行きます。'];
      const results = [];
      for (const text of lines) {
        const result = await cap.translate(text, 'ja', 'vi');
        results.push(result);
        if (result.error) break;
      }
      cap.close();
      return results;
    }));
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
