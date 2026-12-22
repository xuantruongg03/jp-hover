const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DEFAULT_SETTINGS } = require('../constant.js');

function createEngine({ gpu = true, failAt, Translator, translationWorkers, config = DEFAULT_SETTINGS } = {}) {
  const calls = [];
  class Worker {
    constructor(url) {
      if (url === 'translation_worker.js') {
        this.messages = [];
        translationWorkers.push(this);
      }
    }
    postMessage(message) {
      if (this.messages) {
        this.messages.push(message);
        return;
      }
      if (message.init) this.device = message.init.short ? 'short' : message.init.devicePreference;
      const step = message.init ? 'load' : 'run';
      calls.push([this.device, step]);
      if (failAt === 'pending') return;
      const data = this.device !== 'wasm' && step === failAt
        ? { error: 'GPU failure' }
        : message.init ? { ready: true } : { result: { text: message.language, pcm: message.pcm } };
      queueMicrotask(() => this.onmessage({ data }));
    }
    terminate() { calls.push([this.device, 'stop']); }
  }
  const source = fs.readFileSync(path.join(__dirname, '../offscreen/browser_caption.js'), 'utf8');
  const Engine = vm.runInNewContext(source + '\nBrowserCaption', {
    navigator: { gpu: gpu && { requestAdapter: async () => ({}) } }, AbortSignal, clearTimeout, setTimeout,
    DOMException, Worker, Translator
  });
  return { engine: new Engine(config, () => {}), calls };
}

test('new installations keep audio and translations on the device', () => {
  assert.equal(DEFAULT_SETTINGS.whisperPreset, 'browser');
  assert.equal(DEFAULT_SETTINGS.whisperBrowserTranslation, 'local');
});

for (const failAt of ['load', 'run']) {
  test('GPU failure during ' + failAt + ' retries on a fresh CPU worker', async () => {
    const { engine, calls } = createEngine({ failAt });
    await engine.load();
    const pcm = Float32Array.of(0.2, 0.5);
    const result = await engine.transcribe(pcm, 'ja');
    assert.equal(result.pcm, pcm);
    assert.equal(result.text, 'ja');
    assert.deepEqual(calls.slice(-3), [['webgpu', 'stop'], ['wasm', 'load'], ['wasm', 'run']]);
    engine.close();
  });
}

test('closing during initialization aborts without retrying', async () => {
  const { engine, calls } = createEngine({ gpu: false, failAt: 'pending' });
  const pending = engine.load();
  await new Promise(resolve => setImmediate(resolve));
  engine.close();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(calls, [['wasm', 'load'], ['wasm', 'stop']]);
});

test('Chrome sessions are reused without requesting language pack downloads', async () => {
  let created = 0;
  let closed = 0;
  const { engine } = createEngine({ Translator: {
    availability: async ({ sourceLanguage }) => sourceLanguage === 'ja' ? 'available' : 'downloadable',
    create: async () => {
      created++;
      return { translate: async () => 'Xin chào', destroy: () => closed++ };
    }
  } });
  assert.equal(await engine.translateWithChrome('Xin chào', 'vi', 'ja'), '');
  assert.equal(created, 0);
  for (let i = 0; i < 2; i++) {
    assert.equal((await engine.translate('こんにちは、先生', 'ja', 'vi')).translatedText, 'Xin chào');
  }
  assert.equal(created, 1);
  engine.close();
  await Promise.resolve();
  assert.equal(closed, 1);
});

test('missing Chrome pack uses M2M100 locally and retains the latest waiting line', async () => {
  const translationWorkers = [];
  const { engine } = createEngine({
    translationWorkers,
    Translator: { availability: async () => 'downloadable' }
  });
  const first = engine.translate('一', 'ja', 'vi');
  const next = engine.translate('二', 'ja', 'vi');
  const last = engine.translate('三', 'ja', 'vi');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(translationWorkers.length, 1);
  const [worker] = translationWorkers;
  assert.equal(worker.messages.length, 1);
  assert.equal(worker.messages[0].direction, 'ja-vi');
  assert.equal((await next).skipped, true);
  worker.onmessage({ data: { translatedText: 'Một', provider: 'M2M100' } });
  assert.equal((await first).translatedText, 'Một');
  assert.equal(worker.messages[1].text, '三');
  engine.close();
  assert.equal((await last).skipped, true);
});

test('a transient failure retries once on a later line without restarting capture', async () => {
  const translationWorkers = [];
  const { engine } = createEngine({ translationWorkers });
  const first = engine.translate('一', 'ja', 'vi');
  await new Promise(resolve => setImmediate(resolve));
  translationWorkers[0].onmessage({ data: { error: 'Failed to fetch' } });
  assert.equal((await first).retryPending, true);
  assert.equal((await engine.translate('二', 'ja', 'vi')).retryPending, true);
  assert.equal(translationWorkers.length, 1);
  engine.retryAt = Date.now() - 1;
  const next = engine.translate('三', 'ja', 'vi');
  await new Promise(resolve => setImmediate(resolve));
  translationWorkers[1].onmessage({ data: { error: 'Failed to fetch' } });
  assert.equal((await next).retryPending, false);
  assert.equal((await engine.translate('四', 'ja', 'vi')).retryPending, false);
  assert.equal(translationWorkers.length, 2);
  engine.close();
});

test('failed local model can retry after resetting the translation mode', async () => {
  const translationWorkers = [];
  const { engine } = createEngine({ translationWorkers });
  const line = engine.translate('おはようございます、先生', 'ja', 'vi');
  await new Promise(resolve => setImmediate(resolve));
  translationWorkers[0].onmessage({ data: { error: 'offline' } });
  assert.equal((await line).error, 'offline');
  assert.equal((await engine.translate('再試行', 'ja', 'vi')).error, 'offline');
  engine.resetTranslation();
  const retry = engine.translate('再試行', 'ja', 'vi');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(translationWorkers.length, 2);
  engine.close();
  assert.equal((await retry).skipped, true);
});

test('a short phrase or empty result does not break the next line or reload the model', async () => {
  const translationWorkers = [];
  const { engine } = createEngine({ translationWorkers });
  await engine.prepareTranslation('ja-vi');
  const [worker] = translationWorkers;
  assert.equal(worker.messages[0].text, '');
  assert.ok(!engine.translationReady);
  assert.equal((await engine.translate('でしょ', 'ja', 'vi')).translatedText, 'Đúng không?');
  const first = engine.translate('。', 'ja', 'vi');
  await new Promise(resolve => setImmediate(resolve));
  worker.onmessage({ data: { ready: true } });
  assert.equal(engine.translationReady, true);
  worker.onmessage({ data: { empty: true, translatedText: '' } });
  assert.equal((await first).empty, true);
  const next = engine.translate('今日はいい天気です。', 'ja', 'vi');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(translationWorkers.length, 1);
  assert.equal(worker.messages.at(-1).text, '今日はいい天気です。');
  worker.onmessage({ data: { translatedText: 'Hôm nay trời đẹp.' } });
  assert.equal((await next).translatedText, 'Hôm nay trời đẹp.');
  engine.close();
});

test('background never calls Google or AI when the local language pack is missing', async () => {
  const event = { addListener() {} };
  const messages = [];
  const requests = [];
  const chrome = {
    runtime: {
      onInstalled: event, onStartup: event, onMessage: event,
      sendMessage: async message => { messages.push(message); return { translatedText: '' }; }
    },
    commands: { onCommand: event }, storage: { onChanged: event }, tabs: { onRemoved: event }
  };
  const source = fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8');
  const translate = vm.runInNewContext(source + '\ntranslateLiveCaptionText', {
    chrome, fetch: url => { requests.push(url); }, setTimeout, clearTimeout, AbortController
  });
  const result = await translate('こんにちは', 'ja', 'vi', {
    ...DEFAULT_SETTINGS, whisperUseAiTranslation: true
  });
  assert.ok(result.warning);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].action, 'OFFSCREEN_TRANSLATE');
  assert.equal(messages[0].target, 'offscreen');
  assert.deepEqual(requests, []);
});

test('overlay receives the original immediately and the matching local translation later', async () => {
  let listener;
  let finish;
  const event = { addListener() {} };
  const output = [];
  const chrome = {
    runtime: {
      onInstalled: event, onStartup: event,
      onMessage: { addListener(fn) { listener = fn; } },
      sendMessage: async msg => {
        if (msg.action === 'OFFSCREEN_TRANSLATE') return new Promise(resolve => { finish = resolve; });
      }
    },
    commands: { onCommand: event }, storage: { onChanged: event },
    tabs: {
      onRemoved: event,
      sendMessage: async (tab, msg) => { if (tab === 5 && msg.segment) output.push(msg.segment); }
    }
  };
  const source = fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8');
  const state = vm.runInNewContext(source + '\nliveCaptionState', { chrome });
  Object.assign(state, { active: true, tabId: 5, startedAt: 42, config: DEFAULT_SETTINGS });
  listener({ action: 'OFFSCREEN_TRANSCRIPTION_RESULT', text: '明日は学校に行きます。' }, {});
  assert.equal(output[0].pending, true);
  assert.equal(output[0].japaneseText, '明日は学校に行きます。');
  finish({ translatedText: 'Ngày mai tôi sẽ đi học.', provider: 'M2M100' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(output[1].id, output[0].id);
  assert.equal(output[1].session, 42);
  assert.equal(output[1].translationProvider, 'M2M100');
  assert.equal(output[1].vietnameseText, 'Ngày mai tôi sẽ đi học.');
});

for (const failAt of ['load', 'run']) {
  test('short model failure at ' + failAt + ' falls back once to regular Tiny with the original audio', async () => {
    const { engine, calls } = createEngine({ failAt, config: { whisperBrowserModel: 'short-tiny' } });
    await engine.load();
    const pcm = Float32Array.of(0.1);
    assert.equal((await engine.transcribe(pcm, 'vi')).pcm, pcm);
    assert.deepEqual(calls.slice(-3), [['short', 'stop'], ['wasm', 'load'], ['wasm', 'run']]);
    assert.equal(engine.short, false);
    engine.close();
  });
}

test('Chrome creation overlaps listening, first phrase reuses the same promise', async () => {
  let created = 0;
  let release;
  const { engine } = createEngine({ Translator: {
    availability: async () => 'available',
    create: () => { created++; return new Promise(resolve => { release = resolve; }); }
  } });
  const warmup = engine.prepareTranslation('ja-vi');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(created, 1);
  const first = engine.translate('本を読みます', 'ja', 'vi');
  assert.equal((await engine.translate('おはようございます。', 'ja', 'vi')).provider, 'Từ điển');
  release({ translate: async () => 'Đọc sách.', destroy() {} });
  await warmup;
  assert.equal(engine.translationReady, true);
  assert.equal((await first).provider, 'Chrome');
  assert.equal(created, 1);
  engine.close();
});

test('drafts never complete a translation or reach the next queued line', async () => {
  const translationWorkers = [], partial = [];
  const { engine } = createEngine({ translationWorkers });
  const first = engine.translate('一', 'ja', 'vi', text => partial.push(text));
  await new Promise(resolve => setImmediate(resolve));
  const second = engine.translate('二', 'ja', 'vi');
  await new Promise(resolve => setImmediate(resolve));
  const [worker] = translationWorkers;
  assert.equal(worker.messages[0].stream, true);
  worker.onmessage({ data: { partial: 'Một' } });
  assert.deepEqual(partial, ['Một']);
  assert.equal(worker.messages.length, 1);
  worker.onmessage({ data: { translatedText: 'Một.' } });
  assert.equal((await first).translatedText, 'Một.');
  assert.equal(worker.messages[1].stream, false);
  engine.resetTranslation();
  worker.onmessage({ data: { partial: 'Không còn hiệu lực' } });
  assert.equal((await second).skipped, true);
  assert.deepEqual(partial, ['Một']);
  engine.close();
});

test('a delayed native failure cannot replace a more recent request for M2M100', async () => {
  let release;
  const translationWorkers = [];
  const { engine } = createEngine({ translationWorkers, Translator: {
    availability: async () => 'available',
    create: async () => ({ translate: text => text === '旧' ? new Promise(r => { release = r; }) : '', destroy() {} })
  } });
  const old = engine.translate('旧', 'ja', 'vi', () => {});
  await new Promise(resolve => setImmediate(resolve));
  const current = engine.translate('新', 'ja', 'vi', () => {});
  release('');
  assert.equal((await old).skipped, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(translationWorkers[0].messages[0].text, '新');
  engine.close();
  assert.equal((await current).skipped, true);
});

test('recognition variants of a complete response bypass translation, longer sentences still reach Chrome', async () => {
  const calls = [];
  const { engine } = createEngine({ Translator: {
    availability: async () => 'available',
    create: async () => ({ translate: async text => { calls.push(text); return 'Dịch cả câu'; }, destroy() {} })
  } });
  for (const phrase of ['もう一度お願いします。', 'もう1度お願いします', 'もう １ 度お願いします！']) {
    assert.equal((await engine.translate(phrase, 'ja', 'vi')).translatedText, 'Xin nhắc lại một lần nữa.');
  }
  assert.equal((await engine.translate('先生、もう一度お願いします', 'ja', 'vi')).provider, 'Chrome');
  assert.deepEqual(calls, ['先生、もう一度お願いします']);
  engine.close();
});

test('phrase-only mode cannot start Chrome Translator or a translation worker on a miss', async () => {
  const translationWorkers = [];
  let native = 0;
  const { engine } = createEngine({
    Translator: { availability: () => { native++; return 'available'; } }, translationWorkers
  });
  assert.equal((await engine.translate('ありがとう。', 'ja', 'vi', null, true)).translatedText, 'Cảm ơn.');
  assert.equal((await engine.translate('最新の情報です', 'ja', 'vi', null, true)).empty, true);
  assert.equal(native, 0);
  assert.equal(translationWorkers.length, 0);
  engine.close();
});

test('SenseVoice uses a CPU worker even on a machine offering a GPU', async () => {
  const { engine, calls } = createEngine({ config: { whisperBrowserModel: 'sense-ja' } });
  await engine.load();
  assert.equal(engine.sense, true);
  let silent = false;
  const transcribe = engine.transcribe.bind(engine);
  engine.transcribe = async (pcm, language) => {
    silent = pcm.length === 3200 && pcm.every(v => v === 0) && language === 'ja';
    return transcribe(pcm, language);
  };
  assert.equal(await engine.primeSenseVoice(), undefined);
  assert.ok(silent);
  assert.equal(engine.short, false);
  assert.deepEqual(calls, [['wasm', 'load'], ['wasm', 'run']]);
  engine.close();
});

test('standby can prepare an installed Chrome language pair without starting a model download', async () => {
  for (const available of [true, false]) {
    const workers = [];
    const { engine } = createEngine({ translationWorkers: workers, Translator: {
      availability: async () => available ? 'available' : 'downloadable',
      create: async () => ({ destroy() {} })
    } });
    await engine.prepareTranslation('ja-vi', true, false);
    assert.equal(Boolean(engine.translationReady), available);
    assert.equal(workers.length, 0);
    engine.close();
  }
});
