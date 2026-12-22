const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const utils = require('../offscreen/audio_utils.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the actual WASM adapter bridge omits powerPreference on Windows, keeping other options', () => {
  const source = read('offscreen/vendor/ort-wasm-simd-threaded.asyncify.mjs');
  const fn = source.slice(source.indexOf('function Lc('), source.indexOf('function Mc('));
  assert.ok(fn.includes('navigator.gpu.requestAdapter'));
  for (const platform of ['Win32', 'Linux']) {
    let options;
    const navigator = { platform, gpu: { requestAdapter(args) {
      options = args;
      return { then() {} };
    } } };
    const request = vm.runInNewContext(fn + '\nLc', { navigator, B: new Int32Array(10), C: new Uint32Array(10),
      Ah: ['high-performance'], yh: ['core'], L: 0, O: n => n, u() {}, mh() {} });
    request(0, 1, 4, 0);
    assert.equal(Object.hasOwn(options, 'powerPreference'), platform !== 'Win32');
    assert.equal(options.featureLevel, 'core');
    assert.equal(options.forceFallbackAdapter, false);
  }
});

test('repetition survives punctuation and width changes, but not genuine short replies or long numbers', () => {
  assert.ok(utils.isCaptionLoop('このように、 このように。えーと、このように、 このように。'));
  assert.ok(utils.isCaptionLoop('ｶﾀｶﾅ、カタカナ、ｶﾀｶﾅ、カタカナ'));
  assert.ok(utils.isCaptionLoop('Đúng rồi, đúng rồi, đúng rồi, đúng rồi.'));
  assert.ok(!utils.isCaptionLoop('電話は０９０００００００００です。'));
  assert.ok(!utils.isCaptionLoop('はい、はい、聞こえます。'));
});

test('retry a Japanese decoder loop on the very same PCM only with installed SenseVoice', async () => {
  const output = [], reads = [];
  let available = false, fail = false;
  const self = { ZynoAudioUtils: utils, postMessage: x => output.push(x) };
  vm.runInNewContext(read('offscreen/whisper_worker.js').replace(/^import .*$/gm, ''), {
    self, installed: async () => available,
    whisper: { ensureLoaded() {}, transcribe: async pcm => pcm[0] === 0
      ? { text: '次の文です。' } : { looped: true, text: '' } },
    loadSenseVoice: async () => async pcm => {
      reads.push(pcm);
      if (fail) throw new Error('inference failed');
      return { text: 'お元気ですか。', language: 'ja' };
    }
  });
  await self.onmessage({ data: { init: { modelId: 'tiny' } } });
  const pcm = Float32Array.of(1, 2, 3);
  const run = async (language, samples = pcm) => {
    await self.onmessage({ data: { language, pcm: samples } });
    return output.at(-1).result;
  };
  assert.equal((await run('ja')).text, '');
  available = true;
  assert.equal((await run('vi')).text, '');
  assert.equal(reads.length, 0);
  const result = await run('ja');
  assert.equal(result.text, 'お元気ですか。');
  assert.equal(result.recoveredBy, 'SenseVoice');
  assert.equal(reads[0], pcm);
  fail = true;
  assert.equal((await run('ja')).text, '');
  assert.equal((await run('ja', Float32Array.of(0))).text, '次の文です。');
});

test('YouTube JSON3 joins fragments, bounds overlapping automatic cues and skips degenerate output', () => {
  const Captions = vm.runInNewContext(read('content/youtube_captions.js') + '\nYouTubeCaptions', { ZynoAudioUtils: utils });
  const rows = Captions.cues({ events: [
    { tStartMs: 0, dDurationMs: 4600, segs: [{ utf8: '日' }, { utf8: '本語' }] },
    { tStartMs: 550, dDurationMs: 2000, segs: [{ utf8: '日本語' }] },
    { tStartMs: 1000, segs: [{ utf8: '\n' }] },
    { tStartMs: 1700, segs: [{ utf8: '聞いてください。' }] },
    { tStartMs: 2000, segs: [{ utf8: 'このように、'.repeat(32) }] }
  ] }, 3);
  assert.deepEqual(Array.from(rows, r => [r.text, r.startTime, r.endTime]), [['日本語', 0, 1.7], ['聞いてください。', 1.7, 3]]);
});
