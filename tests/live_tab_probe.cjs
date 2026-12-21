// Real Chrome MV3 integration: grant activeTab by invoking the action through
// CDP, play local audio in the tab, observe final text on the visible overlay.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const [modelDir, ...clips] = process.argv.slice(2);
if (!clips.length) throw Error('Usage: node tests/live_tab_probe.cjs MODEL_DIR CLIP.wav [...]');
const model = process.env.MODEL || 'base';
assert.ok(['tiny', 'base', 'sense-ja'].includes(model));
const modelId = model === 'sense-ja' ? model : 'short-' + model;
const assets = model === 'sense-ja' ? ['model.int8.onnx', 'tokens.txt'] : ['encoder.int8.onnx', 'decoder.int8.onnx', 'tokens.txt'].map(name => model + '-' + name);
const files = new Map();
clips.forEach((file, i) => files.set('/audio/' + i, file));
for (const file of files.values()) fs.accessSync(file);

async function main() {
  const server = http.createServer((req, res) => {
    if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Local audio</title>');
    const file = files.get(req.url);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let ctx;
  try {
    ctx = await chromium.launchPersistentContext('', {
      ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' }),
      headless: true, ignoreDefaultArgs: ['--disable-extensions', '--mute-audio'],
      args: ['--enable-unsafe-extension-debugging', '--autoplay-policy=no-user-gesture-required']
    });
    const cdp = await ctx.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: process.cwd() });
    const sw = ctx.serviceWorkers().find(w => w.url().includes(id)) || await ctx.waitForEvent('serviceworker');
    const setup = await ctx.newPage();
    await setup.goto('chrome-extension://' + id + '/popup/models.html#' + modelId);
    await setup.waitForFunction(() => document.querySelector('#status').textContent === 'Chưa lưu gói này.');
    await setup.locator('#files').setInputFiles(assets.map(name => path.resolve(modelDir, name)));
    await setup.waitForFunction(() => !document.querySelector('#files').disabled, null, { timeout: 60000 });
    assert.equal(await setup.locator('#status').textContent(), 'Đã lưu gói trên máy.');
    await require('./import_translation.cjs')(setup);
    await setup.close();
    const page = await ctx.newPage();
    await page.goto(origin);
    await page.bringToFront();
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const tab = targetInfos.find(t => t.url === page.url());
    assert.ok(tab, 'Chrome with Extensions.triggerAction and tab targets required');
    await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId });
    const start = await sw.evaluate(async ({ modelId, direction, mode }) => {
      const [tab] = await chrome.tabs.query({ currentWindow: true, active: true });
      const result = await startLiveCaptionForTab(tab.id, {
        whisperPreset: 'browser', whisperBrowserModel: modelId, whisperDirection: direction,
        whisperShowTranslation: true, whisperBrowserTranslation: mode, whisperShowFurigana: false,
        whisperUseTimeline: false, whisperPreloadTranslation: true
      });
      return { success: result.success, error: result.error };
    }, { modelId, mode: process.env.PHRASES_ONLY ? 'phrases' : 'local', direction: process.env.DIRECTION || 'ja-vi' });
    assert.ok(start.success, start.error);
    await page.waitForFunction(() => document.querySelector('#jp-live-caption-root')?.shadowRoot);
    await page.waitForFunction(model => document.querySelector('#jp-live-caption-root')?.shadowRoot
      .querySelector('#jp-lc-status-text')?.textContent.includes(model === 'sense-ja' ? 'SenseVoice · Nhật · CPU'
        : 'Whisper ' + (model === 'tiny' ? 'Tiny' : 'Base') + ' nhanh · CPU'), model, { timeout: 60000 });
    assert.equal(await sw.evaluate(async () => (await chrome.tabCapture.getCapturedTabs())
      .some(tab => tab.tabId === liveCaptionState.tabId && tab.status === 'active')), true);
    const rows = await page.evaluate(async ({ files, gap }) => {
      const ctx = new AudioContext();
      const buffers = await Promise.all(files.map(async (pcm, i) => {
        const data = await (await fetch('/audio/' + i)).arrayBuffer();
        if (!pcm) return ctx.decodeAudioData(data);
        const audio = ctx.createBuffer(1, data.byteLength / 4, 16000);
        audio.copyToChannel(new Float32Array(data), 0);
        return audio;
      }));
      const root = document.querySelector('#jp-live-caption-root').shadowRoot;
      const primary = root.querySelector('#jp-lc-primary');
      const secondary = root.querySelector('#jp-lc-secondary');
      const meta = root.querySelector('#jp-lc-meta');
      const rows = [], ends = [];
      let last;
      const observer = new MutationObserver(() => {
        const status = meta.textContent;
        const { segment, direction, pending } = meta.dataset;
        if (meta.hidden || !segment) return;
        const reverse = direction === 'vi-ja' && !secondary.hidden;
        const text = (reverse ? secondary : primary).textContent;
        if (last?.segment !== segment) {
          last = { segment, text, originalAt: ctx.currentTime };
          rows.push(last);
        }
        if (pending === 'false' && !secondary.hidden && !last.translation) {
          last.translation = (reverse ? primary : secondary).textContent;
          last.finalAt = ctx.currentTime;
        }
        last.status = status.split(' • Rê')[0];
      });
      observer.observe(meta.parentElement, { childList: true, subtree: true, characterData: true });
      await ctx.resume();
      let at = ctx.currentTime + 0.5;
      for (const audio of buffers) {
        const node = ctx.createBufferSource();
        node.buffer = audio;
        node.connect(ctx.destination);
        node.start(at);
        const samples = audio.getChannelData(0);
        ends.push(at + (samples.findLastIndex(s => Math.abs(s) >= 0.012) + 1) / audio.sampleRate);
        at += audio.duration + gap;
      }
      await new Promise(r => setTimeout(r, (at - ctx.currentTime + 4) * 1000));
      observer.disconnect();
      await ctx.close();
      return { rows, ends };
    }, { files: clips.map(f => f.endsWith('.pcm')), gap: Number(process.env.GAP_MS || 400) / 1000 });
    await sw.evaluate(() => stopLiveCaption());
    const { rows: lines, ends } = rows;
    const expected = process.env.REFERENCES && JSON.parse(fs.readFileSync(process.env.REFERENCES, 'utf8'));
    const limit = Number(process.env.MAX_DELAY_MS);
    if (expected || limit) {
      for (const [i, line] of lines.entries()) {
        if (i >= ends.length) continue;
        line.originalMs = Math.round(1000 * (line.originalAt - ends[i]));
        if (line.translation) line.delayMs = Math.round(1000 * (line.finalAt - ends[i]));
      }
    }
    rows.browser = ctx.browser().version();
    rows.model = modelId;
    console.log(JSON.stringify(rows, null, 2));
    if (limit || expected) {
      assert.equal(lines.length, clips.length, 'Requires one recognized line per clip');
      if (expected) assert.equal(expected.length, clips.length);
      const normalize = text => text.normalize('NFKC').replace(/[。！？?!、\s]/gu, '');
      for (const [i, line] of lines.entries()) {
        assert.ok(line.translation, 'Missing translation at clip ' + i);
        assert.ok(line.originalMs >= 0 && line.delayMs >= 0, 'Result before clip end at ' + i);
        if (limit) assert.ok(line.delayMs < limit, 'Delay above budget at clip ' + i);
        if (expected) {
          assert.ok([].concat(expected[i][0]).map(normalize).includes(normalize(line.text)), 'Transcript ' + i);
          assert.equal(line.translation, expected[i][1], 'Translation ' + i);
        }
      }
    }
    assert.ok(rows.rows.length > 0, 'No speech recognized');
    if (process.env.REQUIRE_TRANSLATION === '1') assert.ok(rows.rows.every(row => row.translation));
  } finally {
    await ctx?.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
