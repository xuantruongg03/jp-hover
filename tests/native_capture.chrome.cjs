// Optional integration test. Requires a running backend and a Japanese WebM.
// Drive actual tab capture with a Blob, no timed text or MSE read-ahead.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');

async function run(model, file) {
  assert.ok(['native-clean', 'native-ja', 'native-raw'].includes(model) && file);
  const audio = fs.readFileSync(file).toString('base64');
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
    await popup.locator('#whisper-browser-model').selectOption(model, { force: true });
    await popup.waitForFunction(() => document.querySelector('#native-state').textContent.includes('sẵn sàng'),
      null, { timeout: 5000 });
    await sw.evaluate(async () => {
      const { jpSettings } = await chrome.storage.local.get('jpSettings');
      await chrome.storage.local.set({ jpSettings: { ...jpSettings, whisperUseTimeline: false, whisperShowFurigana: false } });
    });
    const p = await ctx.newPage();
    const url = 'http://localhost/capture';
    await p.route(url, route => route.fulfill({ contentType: 'text/html', body: '<audio></audio>' }));
    await p.goto(url);
    await p.evaluate(encoded => {
      const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      document.querySelector('audio').src = URL.createObjectURL(new Blob([bytes], { type: 'audio/webm' }));
    }, audio);
    const tabs = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    await cdp.send('Extensions.triggerAction', { id, targetId: tabs.targetInfos.find(t => t.url === url).targetId });
    await popup.reload();
    await popup.waitForFunction(selected => document.querySelector('#whisper-browser-model').value === selected, model);
    await popup.evaluate(() => document.querySelector('#btn-toggle-live-caption').click());
    const recording = () => sw.evaluate(async () =>
      (await chrome.tabCapture.getCapturedTabs()).some(t => t.status === 'active'));
    for (let n = 0; n < 80 && !await recording(); n++) await p.waitForTimeout(50);
    assert.ok(await recording(), 'expected real Chrome tab audio');
    await p.evaluate(() => document.querySelector('audio').play());
    const translated = p.locator('#jp-lc-secondary');
    await translated.waitFor({ state: 'visible', timeout: 15000 });
    const time = await p.evaluate(() => document.querySelector('audio').currentTime);
    const ja = await p.locator('#jp-lc-primary').innerText();
    const vi = await translated.innerText();
    assert.match(ja, /[ぁ-ヿ一-龯]/u);
    assert.match(vi, /[a-z]/i);
    console.log({ model, time, ja, vi });
    await sw.evaluate(() => stopLiveCaption());
    for (let n = 0; n < 60 && await recording(); n++) await p.waitForTimeout(50);
    assert.ok(!await recording(), 'capture must stop');
  } finally {
    await ctx.close();
  }
}
run(...process.argv.slice(2)).catch(err => { console.error(err); process.exitCode = 1; });
