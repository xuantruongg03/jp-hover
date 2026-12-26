// Real loopback classifier and denoiser. Supply a speech clip followed
// by a mix made from the same clip with tests/mix_backing.py.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const benchmark = require('./models_probe.cjs');

benchmark(async ({ doc }) => {
  const files = process.argv.slice(2);
  assert.equal(files.length, 2);
  const result = await doc.evaluate(async encoded => {
    const decoder = new OfflineAudioContext(1, 1, 16000);
    const sources = await Promise.all(encoded.map(async file => {
      const data = Uint8Array.from(atob(file), c => c.charCodeAt(0));
      const audio = await decoder.decodeAudioData(data.buffer);
      return Int16Array.from(audio.getChannelData(0), x => Math.round(Math.max(-1, Math.min(1, x)) * 32767));
    }));
    const events = [];
    const engine = new NativeCaption({ whisperBrowserModel: 'native-ja' }, label => events.push(label));
    await engine.load();
    let wasMusic = false;
    const results = [];
    for (const [index, clip] of [sources[0], sources[1], sources[0]].entries()) {
      const calls = [];
      for (let i = 0; i + 32000 <= clip.length; i += 32000) {
        const pcm = clip.subarray(i, i + 32000);
        const cleaned = await engine.clean(pcm, wasMusic);
        if (cleaned && cleaned.length !== pcm.length) throw Error('filter changed sample count');
        wasMusic = !!cleaned;
        calls.push(wasMusic);
      }
      results.push({ music: index === 1, decisions: calls.map(Number).join('') });
    }
    engine.close();
    return { results, events };
  }, files.map(file => fs.readFileSync(file).toString('base64')));
  console.log(JSON.stringify(result));
  for (const { music, decisions } of result.results) {
    assert.ok(decisions.length > 0);
    assert.equal(decisions, (music ? '1' : '0').repeat(decisions.length));
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
