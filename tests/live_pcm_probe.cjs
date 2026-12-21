// Offline integration test. Replace tabCapture with a real Web Audio stream
// and extension IPC with an in-page bus. Use the shipped worker, WASM, VAD,
// service-worker handlers and overlay. Offline by default. The optional ALLOW_MODEL_DOWNLOADS=1 enables HF downloads.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const [modelDir, ...clips] = process.argv.slice(2);
if (!clips.length) throw Error('Usage: node tests/live_pcm_probe.cjs MODEL_DIR AUDIO.f32le [...]');
const model = process.env.MODEL === 'base' ? 'base' : 'tiny';
const models = ['encoder.int8.onnx', 'decoder.int8.onnx', 'tokens.txt'].map(name => model + '-' + name);
const files = new Map(models.map(file => ['/' + file, path.join(modelDir, file)]));
clips.forEach((clip, index) => files.set('/clip/' + index, clip));
for (const file of files.values()) fs.accessSync(file);
for (const file of ['utils/phrase_translation.js', 'background.js', 'content/caption_timeline.js', 'content/live_caption.js',
  'offscreen/offscreen.html', 'offscreen/audio_utils.js', 'offscreen/browser_caption.js',
  'offscreen/offscreen.js', 'offscreen/vad_processor.js', 'offscreen/whisper_worker.js',
  'offscreen/browser_whisper.js', 'offscreen/translation_worker.js', 'offscreen/short_whisper.js',
  'offscreen/model_runtime.js', 'offscreen/local_models.js', 'offscreen/sense_voice.js', ...fs.readdirSync('offscreen/vendor').map(f => 'offscreen/vendor/' + f)]) {
  files.set('/' + file, file);
}

function timings(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted.at(-1)
  };
}

async function main() {
  const server = http.createServer((req, res) => {
    const file = files.get(req.url);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Content-Type': file.endsWith('js') ? 'text/javascript' : file.endsWith('.wasm')
        ? 'application/wasm' : file.endsWith('html') ? 'text/html' : 'application/octet-stream'
    });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio']
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('console', msg => {
      if (msg.type() === 'error' || msg.type() === 'warning') console.error(msg.text().slice(0, 300));
    });
    page.on('pageerror', e => errors.push(e.message));
    await page.context().route('https://**/*', route => {
      const host = new URL(route.request().url()).hostname;
      if (process.env.ALLOW_MODEL_DOWNLOADS === '1' && /(^|\.)(huggingface\.co|hf\.co)$/.test(host)) {
        return route.continue();
      }
      return route.abort();
    });
    await page.addInitScript(() => {
      const event = { addListener() {} };
      const listeners = [];
      window.lines = [];
      window.chrome = {
        storage: { onChanged: event }, commands: { onCommand: event },
        tabs: { onRemoved: event, async sendMessage(tab, msg) {
          listeners[2](structuredClone(msg));
          if (msg.segment?.update && msg.segment.id === zynoLiveCaption.currentSegment?.id) {
            const { direction, sourceText, latencyMs, displayMs, translatedText, translationProvider, queueMs } = zynoLiveCaption.currentSegment;
            if (translatedText && (zynoLiveCaption.secondaryBox.hidden ||
                !zynoLiveCaption.shadow.getElementById('jp-lc-body').textContent.includes(translatedText))) {
              window.failure = 'Missing translation in overlay';
            }
            lines.push({ direction, sourceText, latencyMs, displayMs, translatedText, translationProvider, queueMs });
          }
        } },
        runtime: {
          onInstalled: event, onStartup: event,
          getURL: file => location.origin + '/' + file,
          onMessage: { addListener(fn) { listeners.push(fn); } },
          sendMessage(msg) {
            if (msg.fatal) window.failure = msg.error;
            return new Promise(resolve => {
              const listener = listeners[msg.target === 'offscreen' ? 0 : 1];
              if (listener(msg, {}, resolve) !== true) resolve();
            });
          }
        }
      };
      window.playback = new AudioContext();
      window.output = playback.createMediaStreamDestination();
      navigator.mediaDevices.getUserMedia = async () => output.stream;
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/offscreen/offscreen.html');
    for (const url of ['/utils/phrase_translation.js', '/background.js', '/content/caption_timeline.js', '/content/live_caption.js']) {
      await page.addScriptTag({ url });
    }
    await page.evaluate(async ({ names, direction, model }) => {
      const cache = await caches.open('zyno-short-whisper-v1');
      for (const name of names) {
        await cache.put('https://huggingface.co/csukuangfj/sherpa-onnx-whisper-' + model + '/resolve/main/' + name,
          await fetch('/' + name));
      }
      const switchToCpu = BrowserCaption.prototype.switchToCpu;
      BrowserCaption.prototype.switchToCpu = function (error) {
        window.failure = 'Unexpected fallback: ' + error.message;
        return switchToCpu.call(this, error);
      };
      const config = { whisperPreset: 'browser', whisperBrowserModel: 'short-' + model, whisperDirection: direction, whisperShowFurigana: false,
        whisperShowTranslation: true, whisperBrowserTranslation: 'local', whisperUseTimeline: false };
      Object.assign(liveCaptionState, { active: true, tabId: 7, startedAt: Date.now(), config });
      broadcastLiveCaptionState();
      const result = await chrome.runtime.sendMessage({ target: 'offscreen', action: 'OFFSCREEN_START_CAPTURE', config });
      if (!result.success) throw Error(result.error);
    }, { names: models, model, direction: process.env.DIRECTION || 'ja-vi' });
    await page.waitForFunction(() => window.failure || liveCaptionState.modelStatus.includes('nhanh · CPU'));
    assert.equal(await page.evaluate(() => window.failure), undefined);
    for (let i = 0; i < clips.length; i++) {
      const count = await page.evaluate(async i => {
        const pcm = new Float32Array(await (await fetch('/clip/' + i)).arrayBuffer());
        const source = playback.createBufferSource();
        source.buffer = playback.createBuffer(1, pcm.length, 16000);
        source.buffer.copyToChannel(pcm, 0);
        source.connect(output);
        const count = lines.length;
        source.start();
        await new Promise(resolve => { source.onended = resolve; });
        return count;
      }, i);
      await page.waitForFunction(n => window.failure || lines.length > n, count, { timeout: process.env.ALLOW_MODEL_DOWNLOADS === '1' ? 300000 : 10000 });
      assert.equal(await page.evaluate(() => window.failure), undefined);
      if (process.env.CONTINUOUS === '1') {
        await page.waitForTimeout(3000);
        assert.equal(await page.evaluate(() => window.failure), undefined);
      }
      console.log(path.basename(clips[i]), await page.evaluate(n => lines.slice(n), count));
    }
    const results = await page.evaluate(async () => {
      await chrome.runtime.sendMessage({ target: 'offscreen', action: 'OFFSCREEN_STOP_CAPTURE' });
      return lines;
    });
    assert.deepEqual(errors, []);
    if (process.env.CONTINUOUS === '1') assert.ok(results.length > clips.length, 'Expected multiple lines');
    else assert.equal(results.length, clips.length, 'Use one short utterance per clip');
    assert.ok(results.every(row => row.sourceText && row.latencyMs > 0 && row.displayMs >= row.latencyMs));
    const translated = results.filter(row => row.translatedText);
    console.log('Recognized:', results.length, 'translated:', translated.length);
    console.log({
      recognitionMs: timings(results.map(row => row.latencyMs)),
      queueMs: timings(results.map(row => row.queueMs)),
      translationDisplayMs: timings(translated.map(row => row.displayMs))
    });
    if (process.env.EXPECT_LINES) assert.equal(results.length, Number(process.env.EXPECT_LINES));
    if (process.env.EXPECT_DIRECTIONS) {
      assert.deepEqual(results.map(row => row.direction), process.env.EXPECT_DIRECTIONS.split(','));
    }
    if (process.env.REQUIRE_TRANSLATION === '1') assert.equal(translated.length, results.length);
    if (process.env.MAX_DELAY_MS) {
      assert.equal(translated.length, results.length);
      assert.ok(translated.every(row => row.displayMs <= Number(process.env.MAX_DELAY_MS)), 'Translation too late');
    }
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
