// Real extension page, storage and CacheStorage. No model files required.
const assert = require('node:assert/strict');
const benchmark = require('./models_probe.cjs');

benchmark(async ({ ctx, sw }) => {
  const base = new URL('/', sw.url()).href;
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + 'popup/popup.html');
  const model = page.locator('#whisper-browser-model');
  const direction = page.locator('#select-whisper-direction');
  const mode = page.locator('#whisper-browser-translation');
  await direction.selectOption('vi-ja', { force: true });
  await model.selectOption('sense-ja', { force: true });
  await mode.selectOption('phrases', { force: true });
  await page.waitForFunction(async () => {
    const { jpSettings: s } = await chrome.storage.local.get('jpSettings');
    return s.whisperDirection === 'ja-vi' && s.whisperBrowserModel === 'sense-ja' &&
      s.whisperBrowserTranslation === 'phrases';
  });
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#whisper-browser-model').value === 'sense-ja');
  assert.equal(await direction.isDisabled(), true);
  assert.equal(await mode.inputValue(), 'phrases');
  assert.equal(await page.locator('#whisper-browser-device').evaluate(el => el.closest('.anki-field').hidden), true);
  const manage = await page.locator('#local-models').evaluate(a => a.href);
  assert.ok(manage.endsWith('/popup/models.html#sense-ja'));
  await model.selectOption('tiny', { force: true });
  assert.equal(await direction.isDisabled(), true);
  await mode.selectOption('local', { force: true });
  assert.equal(await direction.isDisabled(), false);
  assert.equal(await page.locator('#whisper-browser-device').evaluate(el => el.closest('.anki-field').hidden), false);
  await page.goto(manage);
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Chưa lưu gói này.');
  const fake = name => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from('wrong file') });
  const input = page.locator('#files');
  await input.setInputFiles([fake('model.int8.onnx')]);
  assert.match(await page.locator('#status').textContent(), /Thiếu tệp tokens.txt/);
  await input.setInputFiles([fake('model.int8.onnx'), fake('tokens.txt')]);
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('tệp bị hỏng'));
  assert.equal(await page.evaluate(async () => (await (await caches.open('zyno-short-whisper-v1')).keys()).length), 0);
  assert.deepEqual(errors, []);
  console.log('Passed model settings persistence, direction, missing files and checksum rejection.');
}).catch(e => { console.error(e); process.exitCode = 1; });
