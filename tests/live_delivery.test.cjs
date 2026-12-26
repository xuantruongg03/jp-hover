const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function session() {
  const event = { addListener() {} };
  let background, receive;
  const pending = [];
  const window = { addEventListener() {} };
  const chrome = {
    commands: { onCommand: event }, storage: { onChanged: event },
    runtime: {
      onInstalled: event, onStartup: event,
      onMessage: { addListener(fn) { if (!background) background = fn; else receive = fn; } },
      async sendMessage(msg) {
        if (msg.action === 'OFFSCREEN_TRANSLATE') {
          return new Promise(resolve => pending.push({ ...msg.live, resolve }));
        }
      }
    },
    tabs: { onRemoved: event, async sendMessage(tab, msg) { if (msg.action !== 'LIVE_CAPTION_STATE') receive(msg); } }
  };
  const run = (file, suffix = '') => vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', file), 'utf8') + suffix,
    { window, JPConstants: require('../constant.js'), document: { hidden: true, addEventListener() {} }, chrome, CaptionTimeline: class {} });
  const state = run('background.js', '\nliveCaptionState');
  Object.assign(state, {
    startedAt: 347, tabId: 4, active: true,
    config: { whisperPreset: 'browser', whisperDirection: 'ja-vi', whisperShowTranslation: true }
  });
  run('content/live_caption.js');
  const overlay = window.zynoLiveCaption;
  Object.assign(overlay, {
    isActive: true, session: state.startedAt, secondaryBox: {},
    renderSegment(line, save) {
      this.currentSegment = line;
      this.secondaryBox.textContent = line.translatedText;
      if (save) this.rememberSegment(line);
    }
  });
  const send = msg => background(msg, {}, () => {});
  const speak = text => send({ action: 'OFFSCREEN_TRANSCRIPTION_RESULT', text });
  const draft = (index, text) => send({ action: 'OFFSCREEN_TRANSLATION_PARTIAL', ...pending[index], text });
  const finish = async (index, translatedText) => {
    pending[index].resolve({ translatedText, provider: 'M2M100' });
    await new Promise(resolve => setImmediate(resolve));
  };
  return { overlay, send, speak, draft, finish };
}

test('draft is transient, late final replaces only its own history entry, even after a newer final', async () => {
  const { overlay, speak, draft, finish } = session();
  speak('一');
  draft(0, 'Một');
  assert.equal(overlay.secondaryBox.textContent, 'Một…');
  assert.equal(overlay.history[0].translatedText, undefined);
  speak('二');
  draft(1, 'Hai');
  draft(0, 'cũ');
  assert.equal(overlay.secondaryBox.textContent, 'Hai…');
  await finish(1, 'Hai.');
  await finish(0, 'Một.');
  draft(1, 'cũ');
  assert.equal(overlay.secondaryBox.textContent, 'Hai.');
  assert.deepEqual(Array.from(overlay.history, line => line.translatedText), ['Hai.', 'Một.']);
});

test('a discarded result cannot reappear after pause or language change', async () => {
  const { overlay, speak, send, draft, finish } = session();
  speak('一');
  send({ action: 'LIVE_CAPTION_SET_PAUSED', paused: true });
  send({ action: 'LIVE_CAPTION_SET_PAUSED', paused: false });
  draft(0, 'cũ');
  await finish(0, 'Một.');
  speak('二');
  send({ action: 'LIVE_CAPTION_UPDATE_CONFIG', config: { whisperDirection: 'vi-ja' } });
  draft(1, 'cũ');
  await finish(1, 'Hai.');
  assert.equal(overlay.secondaryBox.textContent, undefined);
  assert.deepEqual(Array.from(overlay.history, line => line.translatedText), [undefined, undefined]);
});

test('the bundled TextStreamer emits cumulative, throttled drafts and exactly one final', async () => {
  const { TextStreamer } = await import('../offscreen/vendor/transformers.web.min.js');
  const output = [];
  let now = 0;
  const self = { postMessage: message => output.push(message) };
  // Stub only generation and token-to-word mapping. Exercise the worker's
  // real streamer, including its initial prompt and incomplete last word.
  const fake = async (_, { streamer }) => {
    if (streamer) {
      streamer.put([[0n]]);
      for (const word of [1n, 2n, 3n, 4n]) {
        now += 70;
        streamer.put([[word]]);
      }
      streamer.end();
    }
    return [{ translation_text: 'Tôi đang học bài' }];
  };
  fake.tokenizer = {
    all_special_ids: [0],
    decode: tokens => Array.from(tokens, id => ['PROMPT', 'Tôi', 'đang', 'học', 'bài'][id]).join(' ')
  };
  const source = fs.readFileSync(path.join(__dirname, '../offscreen/translation_worker.js'), 'utf8');
  vm.runInNewContext(source.replace(/^import .*$/gm, ''), {
    self, TextStreamer, pipeline: async () => fake, performance: { now: () => now }
  });
  const data = { text: '勉強しています', direction: 'ja-vi', stream: true };
  await self.onmessage({ data });
  assert.deepEqual(output.map(o => o.partial || o.translatedText), ['Tôi', 'Tôi đang học', 'Tôi đang học bài']);
  output.length = 0;
  await self.onmessage({ data: { ...data, stream: false } });
  assert.deepEqual(output.map(o => o.translatedText), ['Tôi đang học bài']);
});

test('only standby primes the cached translator and the dummy output is never published', async () => {
  const messages = [], calls = [];
  const self = { postMessage: message => messages.push(message) };
  const source = fs.readFileSync(path.join(__dirname, '../offscreen/translation_worker.js'), 'utf8');
  vm.runInNewContext(source.replace(/^import .*$/gm, ''), {
    self, pipeline: async () => async (text, options) => {
      calls.push([text, options.src_lang, options.tgt_lang, options.max_new_tokens]);
      return [{ translation_text: 'dummy' }];
    }
  });
  await self.onmessage({ data: { text: '', direction: 'ja-vi' } });
  assert.deepEqual(calls, []);
  await self.onmessage({ data: { text: '', direction: 'ja-vi', prime: true } });
  assert.deepEqual(calls, [['。', 'ja', 'vi', 3]]);
  assert.equal(messages.length, 2);
  assert.ok(messages.every(message => message.ready && !message.translatedText));
});
