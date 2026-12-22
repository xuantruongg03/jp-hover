const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ZynoAudioUtils = require('../offscreen/audio_utils.js');

test('a single audio pass ends at the earlier of video end and one hour from the playhead', () => {
  const Scan = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/audio_scan.js'), 'utf8') +
    '\nAudioTranscriptScan', { AbortController, location: { hostname: 'www.youtube.com' } });
  const video = { currentTime: 2045.75, duration: 9800 };
  const timeline = { video, overlay: { config: {} } };
  assert.equal(new Scan(timeline).end, 5645.75);
  video.duration = 2200;
  assert.equal(new Scan(timeline).end, 2200);
});

async function capture(whisperUseTimeline = false, loading, config = {}, timelineOnly = false) {
  let listener;
  const node = { connect() {}, disconnect() {}, gain: {} };
  const messages = [], jobs = [];
  let warmups = 0, loads = 0, startTimer, clock = 1000;
  const chrome = { runtime: {
    onMessage: { addListener(fn) { listener = fn; } },
    sendMessage: async msg => messages.push(msg)
  }};
  const navigator = { mediaDevices: { getUserMedia: async () => ({
    getAudioTracks: () => [{ addEventListener() {} }], getTracks: () => []
  }) } };
  class AudioContext {
    sampleRate = 16000;
    createMediaStreamSource() { return node; }
    createGain() { return node; }
    createScriptProcessor() { return node; }
    close() {}
  }
  class BrowserCaption {
    async load() { loads++; if (loading) await loading; }
    warmChrome() {}
    resetTranslation() {}
    prepareTranslation() { warmups++; }
    transcribe(pcm) { return new Promise(resolve => jobs.push({ pcm, resolve })); }
    translate(text) { return new Promise(resolve => jobs.push({ text, resolve })); }
    close() {}
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../offscreen/offscreen.js'), 'utf8'), {
    self: { ZynoAudioUtils }, atob, chrome, navigator, BrowserCaption, AudioContext, Date: { now: () => clock },
    setInterval: () => 1, clearInterval() {},
    setTimeout(fn) { startTimer = fn; return 1; }, clearTimeout() { startTimer = null; }
  });
  const send = (action, payload = {}) => new Promise(resolve =>
    listener({ target: 'offscreen', action, ...payload }, {}, resolve));
  const res = await send('OFFSCREEN_START_CAPTURE', { timelineOnly, config: { whisperPreset: 'browser', whisperDirection: 'ja-vi', whisperUseTimeline, ...config } });
  assert.equal(res.success, true);
  function audio(ms, amplitude) {
    const frame = new Float32Array(160).fill(amplitude);
    for (let i = 0; i < ms; i += 10) {
      node.onaudioprocess({ inputBuffer: { getChannelData: () => frame } });
    }
  }
  return { audio, jobs, send, attached: () => Boolean(node.onaudioprocess), advance(ms) { clock += ms; },
    warmups: () => warmups, loads: () => loads, expire: () => startTimer?.(),
    results: () => messages.filter(m => m.action === 'OFFSCREEN_TRANSCRIPTION_RESULT') };
}

test('timed subtitles can start without speech models, switching to audio loads Whisper only once', async () => {
  const { audio, send, loads, warmups, expire } = await capture(true);
  audio(90, 0.4);
  await send('OFFSCREEN_TIMELINE', { active: true });
  expire();
  audio(1100, 0.4);
  assert.equal(loads(), 0);
  assert.equal(warmups(), 0);
  await send('OFFSCREEN_TIMELINE', { active: true, scanning: true });
  await send('OFFSCREEN_TIMELINE', { active: false });
  assert.equal(loads(), 1);
  assert.equal(warmups(), 1);
  const direct = await capture(true);
  direct.expire();
  assert.equal(direct.loads(), 1);
});

test('speech warms translation once, cuts at 180 ms silence and 2.4 s continuous speech', async () => {
  const { audio, jobs, warmups } = await capture();
  audio(700, 0.3);
  audio(170, 0);
  assert.equal(jobs.length, 0);
  audio(10, 0);
  assert.equal(jobs[0].pcm.length, 14080);
  jobs[0].resolve({ text: 'はい' });
  await new Promise(resolve => setImmediate(resolve));
  audio(2400, 0.2);
  assert.equal(jobs[1].pcm.length, 38400);
  assert.equal(warmups(), 1);
});

test('live speech cuts at 1.8 seconds after two fast results and backs off on a slow pass', async () => {
  const { audio, jobs, advance } = await capture();
  for (const elapsed of [800, 550, 1800]) {
    audio(jobs.length === 2 ? 1800 : 2400, 0.2);
    advance(elapsed);
    jobs.at(-1).resolve({ text: 'こんにちは' });
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.deepEqual(jobs.map(job => job.pcm.length), [38400, 38400, 28800]);
  audio(2000, 0.3);
  assert.equal(jobs.length, 3);
  audio(400, 0.3);
  assert.equal(jobs[3].pcm.length, 38400);
});

test('a busy worker keeps the newest batch and changing the media clock invalidates old results', async () => {
  const { send, jobs, audio, results } = await capture();
  for (const level of [0.1, 0.2, 0.3, 0.4]) audio(2400, level);
  assert.equal(jobs.length, 1);
  jobs[0].resolve({ text: 'こんにちは' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(jobs.length, 2);
  assert.ok(Math.abs(jobs[1].pcm[0] - 0.4) < 0.001);
  await send('OFFSCREEN_TIMELINE', { active: true });
  jobs[1].resolve({ text: '古い' });
  audio(6000, 0.1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(jobs.length, 2);
  assert.deepEqual(results().map(m => m.text), ['こんにちは']);
  await send('OFFSCREEN_TIMELINE', { active: false });
  audio(2400, 0.1);
  assert.equal(jobs.length, 3);
});

test('startup retains recent PCM and counts queue time but discards stale cold-start audio', async () => {
  for (const wait of [900, 3000]) {
    let ready;
    const { audio, jobs, advance, results } = await capture(false, new Promise(r => { ready = r; }));
    audio(650, 0.2);
    advance(180);
    audio(180, 0);
    assert.equal(jobs.length, 0);
    advance(wait);
    ready();
    await new Promise(resolve => setImmediate(resolve));
    if (wait > 2500) {
      assert.equal(jobs.length, 0);
      continue;
    }
    assert.equal(jobs.length, 1);
    advance(250);
    jobs[0].resolve({ text: 'こんにちは' });
    await new Promise(resolve => setImmediate(resolve));
    const [result] = results();
    assert.equal(result.latencyMs, 250);
    assert.equal(result.capturedAt - result.speechEndedAt, 180);
    assert.equal(result.queueMs, wait);
  }
});

test('short speech tolerates hesitation and never cuts on pre-roll alone', async () => {
  const { audio, jobs } = await capture();
  audio(500, 0);
  audio(210, 0.3);
  audio(200, 0);
  assert.equal(jobs.length, 0);
  audio(310, 0.2);
  audio(180, 0);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].pcm.length, (280 + 210 + 200 + 310 + 180) * 16);
});

test('pause, direction change and stop each invalidate in-flight audio and pending clips', async () => {
  for (const [action, payload] of [
    ['OFFSCREEN_SET_PAUSED', { paused: true }],
    ['OFFSCREEN_UPDATE_CONFIG', { config: { whisperDirection: 'vi-ja' } }],
    ['OFFSCREEN_STOP_CAPTURE', {}]
  ]) {
    const { audio, send, jobs, results } = await capture();
    audio(4800, 0.2);
    await send(action, payload);
    jobs[0].resolve({ text: '古い' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(jobs.length, 1);
    assert.equal(results().length, 0);
  }
});

test('buffered audio flushes a tail at the playhead and exits promptly once playback outruns it', async () => {
  const Scan = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/audio_scan.js'), 'utf8') +
    '\nAudioTranscriptScan', { AbortController, Blob, location: { hostname: 'www.youtube.com' } });
  const video = { currentTime: 0, isConnected: true, duration: 90, currentSrc: 'blob:x', closest() {} };
  const scan = new Scan({ video, overlay: { config: {} } });
  const events = [];
  scan.packet = () => ({ start: 0, header: new ArrayBuffer(2), bytes: new ArrayBuffer(100) });
  scan.decoder = { decodeAudioData: async () => ({ duration: 2 }) };
  scan.consume = async () => { scan.cursor = 2; scan.samples = 8000; video.currentTime = 1.6; };
  scan.flush = async () => { events.push('flush'); scan.samples = 0; };
  scan.wait = async ms => {
    events.push(ms);
    assert.ok(events.length < 4);
    video.currentTime = 2.5;
  };
  scan.unavailable = () => events.push('live');
  await scan.readBuffered();
  assert.deepEqual(events, ['flush', 100, 'live']);
});

test('preload is opt-in and does not start M2M100 for online, disabled or timed-only sessions', async () => {
  for (const extra of [{}, { whisperBrowserTranslation: 'online' }, { whisperBrowserTranslation: 'phrases' }, { whisperShowTranslation: false }]) {
    const config = { whisperPreloadTranslation: true, ...extra };
    const live = await capture(false, null, config);
    const expected = Object.keys(extra).length ? 0 : 1;
    assert.equal(live.warmups(), expected);
    live.audio(500, 0.3);
    assert.equal(live.warmups(), expected);
    const timed = await capture(true, null, config);
    await timed.send('OFFSCREEN_TIMELINE', { active: true });
    timed.expire();
    assert.equal(timed.warmups(), 0);
  }
  const live = await capture();
  assert.equal(live.warmups(), 0);
  await live.send('OFFSCREEN_UPDATE_CONFIG', { config: { whisperPreloadTranslation: true } });
  assert.equal(live.warmups(), 1);
});

for (const sampleRate of [44100, 48000]) {
  test('the worklet preserves 16 kHz sample counts across block boundaries at ' + sampleRate + ' Hz', () => {
    const frames = [];
    let Processor;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../offscreen/vad_processor.js'), 'utf8'), {
      sampleRate,
      AudioWorkletProcessor: class {
        port = { postMessage: samples => frames.push(samples) };
      },
      registerProcessor(name, ctor) { Processor = ctor; }
    });
    const node = new Processor();
    for (let i = 0; i < sampleRate; i += 128) {
      const count = Math.min(128, sampleRate - i);
      node.process([[new Float32Array(count).fill(0.6), new Float32Array(count).fill(0.2)]]);
    }
    assert.equal(frames.length, 50);
    const mono = frames.map(frame => ZynoAudioUtils.downsampleFloat32(frame, sampleRate));
    assert.ok(mono.every(frame => frame.length === 320 && Math.abs(frame[0] - 0.4) < 1e-6));
    assert.equal(ZynoAudioUtils.concatFloat32Arrays(mono).length, 16000);
  });
}

test('SenseVoice keeps a soft Japanese ending and releases after the pause', async () => {
  const { audio, jobs } = await capture(false, null, { whisperBrowserModel: 'sense-ja' });
  audio(300, 0.004);
  audio(700, 0.08);
  audio(360, 0.004);
  audio(210, 0);
  assert.equal(jobs.length, 0);
  audio(10, 0);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].pcm.length, 16 * (280 + 700 + 360 + 220));
});

test('SenseVoice preserves a hesitation after a short opening word', async () => {
  const { audio, jobs } = await capture(false, null, { whisperBrowserModel: 'sense-ja' });
  audio(450, 0.09);
  audio(500, 0);
  assert.equal(jobs.length, 0);
  audio(650, 0.14);
  audio(220, 0);
  assert.equal(jobs.length, 1);
});

test('read-ahead keeps quiet consonants across packets without moving the cue to the start of the pre-roll', async () => {
  const requests = [];
  const Scan = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/audio_scan.js'), 'utf8') +
    '\nAudioTranscriptScan', {
      AbortController, btoa, ZynoAudioUtils, location: { hostname: 'www.youtube.com' },
      chrome: { runtime: { async sendMessage(msg) {
        requests.push(Buffer.from(msg.pcm, 'base64'));
        return { text: '昨日', language: 'ja' };
      } } }
    });
  const scan = new Scan({
    video: { currentTime: 0, duration: 60, paused: true },
    overlay: { config: { whisperBrowserModel: 'sense-ja' }, syncControlsUI() {} },
    direction: 'ja-vi', tick() {}
  });
  const packet = pcm => ({ getChannelData: () => pcm, numberOfChannels: 1 });
  const first = new Float32Array(16640);
  first.fill(0.005, 16000);
  await scan.consume(packet(first), 0);
  const second = new Float32Array(16000);
  second.fill(0.1, 0, 8000);
  await scan.consume(packet(second), 1.04);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].length, (4480 + 8000 + 5760) * 2);
  assert.equal(requests[0].readInt16LE((4480 - 640) * 2), 164);
  assert.equal(scan.rows[0].start, 1);
  assert.ok(Math.abs(scan.rows[0].end - 1.86) < 0.00001);
});

test('automatic timeline cannot attach tab audio or start live recognition on loss of packets', async () => {
  const buffered = await capture(true, undefined, {}, true);
  assert.equal(buffered.attached(), false);
  await buffered.send('OFFSCREEN_TIMELINE', { active:true });
  await buffered.send('OFFSCREEN_TIMELINE', { active:false });
  buffered.expire();
  assert.equal(buffered.loads(), 0);
  await buffered.send('OFFSCREEN_TIMELINE', { active:true, scanning:true });
  await buffered.send('OFFSCREEN_TIMELINE', { active:false });
  assert.equal(buffered.loads(), 1);
  assert.equal(buffered.attached(), false);
  assert.equal((await capture()).attached(), true);
});

test('multiple CTC sentences share the input clock, including context before speech', async () => {
  const Scan = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/audio_scan.js'), 'utf8') +
    '\nAudioTranscriptScan', {
      AbortController, btoa, ZynoAudioUtils, location: { hostname:'www.youtube.com' },
      chrome: { runtime: { async sendMessage() {
        return { text:'え？元気ですか？元気です。', language:'ja', boundaries:[
          { index:2, seconds:0.48 }, { index:8, seconds:1.86 }
        ] };
      } } }
    });
  const scan = new Scan({
    video:{ currentTime:0, duration:60, paused:false },
    overlay:{ config:{ whisperBrowserModel:'sense-ja' }, syncControlsUI() {} },
    direction:'ja-vi', tick() {}
  });
  scan.automatic = true;
  const pcm = new Float32Array(64000);
  pcm.fill(0.1, 16000, 57600);
  await scan.consume({ getChannelData:() => pcm, numberOfChannels:1 }, 0);
  assert.deepEqual(Array.from(scan.rows, r => r.text), ['え？元気ですか？', '元気です。']);
  assert.equal(scan.rows[0].start, 1);
  assert.equal(scan.rows[0].end, scan.rows[1].start);
  assert.ok(Math.abs(scan.rows[1].start - (1 - 0.28 + 1.86)) < 0.001);
});

test('suppress the repeated Whisper phrase in the report but preserve ordinary speech', () => {
  const bad = ZynoAudioUtils.isLikelyWhisperHallucination;
  assert.equal(bad('このように、 '.repeat(32)), true);
  assert.equal(bad('このように、このように。 このように… このように。'), true);
  assert.equal(bad('このように、このようにしてください。'), false);
  assert.equal(bad('楽しいってどういう、どういう意味？'), false);
  assert.equal(bad('はい、はい。'), false);
});

test('Whisper decoder terminates token loops in Japanese and automatic language modes', async () => {
  const { LogitsProcessorList } = await import('../offscreen/vendor/transformers.web.min.js');
  for (const language of ['ja', '']) {
    let loop = true;
    const pipe = async (pcm, options) => {
      assert.equal(options.max_new_tokens, 22);
      const processors = new LogitsProcessorList();
      processors.extend(options.logits_processor);
      const scores = new Float32Array(20);
      const ids = [1n, 2n, 3n, 4n];
      for (let i = 0; i < 4; ++i) {
        ids.push(5n, 6n, 7n, loop ? 8n : BigInt(10 + i));
        processors([ids], { data: scores });
        assert.equal(scores[1] === -Infinity, loop && i === 3);
      }
      assert.equal(scores[9], 0); // EOS remains possible
      return { text: loop ? 'このように、'.repeat(4) : 'このように書きます。' };
    };
    pipe.model = { generation_config: {
      lang_to_id: { '<|ja|>': 2, '<|vi|>': 3 }, task_to_id: { transcribe: 4 }, eos_token_id: 9
    } };
    const code = fs.readFileSync(path.join(__dirname, '../offscreen/browser_whisper.js'), 'utf8')
      .replace(/^import .*$/gm, '').replace('export default bridge;', 'bridge;');
    const bridge = vm.runInNewContext(code, { pipeline: async () => pipe, Float32Array });
    const read = async () => (await bridge.transcribe(new Float32Array(16000), { language, devicePreference: 'webgpu' })).text;
    assert.equal(await read(), '');
    loop = false;
    assert.equal(await read(), 'このように書きます。');
  }
});

test('reported repetition never reaches live delivery or buffered cues, next speech is preserved', async () => {
  const loop = 'このように、 '.repeat(32);
  const { audio, jobs, results, send } = await capture();
  for (const text of [loop, 'はい。']) {
    audio(700, 0.3);
    audio(250, 0);
    jobs.at(-1).resolve({ text });
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.deepEqual(results().map(entry => entry.text), ['はい。']);
  await send('OFFSCREEN_TIMELINE', { active: true, scanning: true });
  const response = send('OFFSCREEN_SCAN_PART', { pcm: 'AAA=' });
  jobs.at(-1).resolve({ text: loop });
  assert.equal((await response).text, '');
});

test('a second listening pass preserves cue boundaries and rejects unrelated words, quantities, polarity and late revisions', async () => {
  const Scan = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/audio_scan.js'), 'utf8') +
    '\nAudioTranscriptScan', { AbortController, location: { hostname: 'www.youtube.com' },
      translatePhrase: require('../utils/phrase_translation.js') });
  assert.ok(Scan.related('で、すね三色。', 'ですね三食'));
  assert.ok(Scan.related('障姜焼と。', '生姜焼きと。', '生姜焼き弁当を買って。'));
  assert.ok(!Scan.related('障姜焼と。', '生姜焼きと。', 'お弁当を買って。'));
  assert.ok(!Scan.related('午前八時半', '午前九時半'));
  assert.ok(!Scan.related('昨日朝ご飯を食べた', '昨日朝ご飯を食べなかった'));
  assert.ok(!Scan.related('会社に行きます', '水を飲みます'));
  const video = { currentTime: 0, duration: 40, playbackRate: 1 };
  const scan = new Scan({ video, overlay: { config: {} }, tick() {} });
  const first = { row: { start: 10, end: 11.5, text: 'で、すね三色。' }, inputStart: 10, samples: new Float32Array(24000).fill(1) };
  const second = { row: { start: 12, end: 14, text: '本を読みました。' }, inputStart: 11.75, samples: new Float32Array(36000).fill(2) };
  scan.rows = [first.row, second.row];
  let calls = 0, seek = false;
  scan.recognize = async pcm => {
    calls++;
    assert.equal(pcm[25600], 0);
    assert.equal(pcm[28000], 2);
    scan.seeked = seek;
    return { text: 'ですね三食本を買いました。', offsets: [{ seconds: 1.99, index: 5 }] };
  };
  video.currentTime = 8;
  await scan.refine(first, second);
  assert.equal(calls, 0);
  video.currentTime = 0;
  seek = true;
  await scan.refine(first, second);
  assert.equal(scan.rows[0], first.row);
  scan.seeked = seek = false;
  await scan.refine(first, second);
  assert.equal(scan.rows[0].result.translatedText, '3 bữa.');
  assert.equal(scan.rows[0].start, 10);
  assert.equal(scan.rows[0].end, 11.5);
  assert.equal(scan.rows[1], second.row);
});

test('standby reuses only a matching model and releases idle workers when disabled or expired', async () => {
  const config = { whisperPreset: 'browser', whisperBrowserModel: 'sense-ja', whisperDirection: 'ja-vi',
    whisperBrowserDevice: 'auto', whisperUseTimeline: true, whisperBrowserTranslation: 'phrases' };
  for (const mode of ['ready', 'release', 'expire', 'other']) {
    const { send, loads, attached, expire } = await capture(true, undefined, config, true);
    await send('OFFSCREEN_STOP_CAPTURE');
    const prepare = () => send('OFFSCREEN_PREPARE_YOUTUBE', { config, extended: true });
    await prepare();
    await prepare();
    assert.equal(loads(), 1);
    assert.equal(attached(), false);
    if (mode === 'release') await send('OFFSCREEN_RELEASE_STANDBY');
    if (mode === 'expire') expire();
    const next = mode === 'other' ? { ...config, whisperBrowserModel: 'tiny' } : config;
    await send('OFFSCREEN_START_CAPTURE', { config: next, timelineOnly: true });
    await send('OFFSCREEN_TIMELINE', { active: true, scanning: true });
    assert.equal(loads(), mode === 'ready' ? 1 : 2, mode);
    assert.equal(attached(), false);
  }
});

test('only an opted-in idle buffered Japanese engine survives a change of video', async () => {
  const config = { whisperPreset: 'browser', whisperBrowserModel: 'sense-ja',
    whisperDirection: 'ja-vi', whisperUseTimeline: true, whisperBrowserTranslation: 'phrases' };
  for (const mode of ['reuse', 'explicit stop', 'live', 'busy', 'translating', 'expire', 'disabled']) {
    const { send, loads, jobs, expire } = await capture(true, undefined, config, mode !== 'live');
    await send('OFFSCREEN_TIMELINE', { active: true, scanning: true });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(loads(), 1);
    let pending;
    if (mode === 'translating') pending = send('OFFSCREEN_TRANSLATE', { text: '日本語' });
    if (mode === 'busy') pending = send('OFFSCREEN_SCAN_PART', { pcm: 'AAE=' });
    const result = await send('OFFSCREEN_STOP_CAPTURE', { keepWarm: mode !== 'explicit stop' });
    assert.equal(result.retained, ['reuse', 'expire', 'disabled'].includes(mode), mode);
    if (mode === 'translating') {
      jobs[0].resolve({ translatedText: 'Tiếng Nhật' });
      assert.equal((await pending).skipped, true);
    }
    if (mode === 'busy') {
      jobs[0].resolve({ text: '別の動画' });
      assert.equal((await pending).cancelled, true);
    }
    if (mode === 'expire') expire();
    if (mode === 'disabled') await send('OFFSCREEN_RELEASE_STANDBY');
    await send('OFFSCREEN_START_CAPTURE', { config, timelineOnly: true });
    await send('OFFSCREEN_TIMELINE', { active: true, scanning: true });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(loads(), mode === 'reuse' ? 1 : 2, mode);
  }
});

test('read-ahead finds pauses in room noise without cutting quiet speech of constant volume', async () => {
  const Scan = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/audio_scan.js'), 'utf8') +
    '\nAudioTranscriptScan', { AbortController, ZynoAudioUtils, location: { hostname: 'www.youtube.com' } });
  const scan = new Scan({
    video: { currentTime: 0, duration: 60, paused: false },
    overlay: { config: { whisperBrowserModel: 'sense-ja' }, syncControlsUI() {} },
    direction: 'ja-vi', tick() {}
  });
  scan.automatic = true;
  scan.recognize = async () => ({ text: '日本語です。' });
  const play = async (seconds, level) => {
    const pcm = new Float32Array(16000 * seconds).fill(level);
    await scan.consume({ getChannelData: () => pcm, numberOfChannels: 1 }, scan.cursor);
  };
  await play(0.4, 0.007);
  await play(1.8, 0.18);
  await play(0.6, 0.007);
  assert.equal(scan.rows.length, 1);
  await play(2, 0.024);
  assert.equal(scan.rows.length, 1);
  await play(0.6, 0.007);
  assert.equal(scan.rows.length, 2);
  assert.ok(scan.rows[0].end < scan.rows[1].start);
});

test('finishing a scan preserves the pending subtitle while invalidating a stale live request', async () => {
  const { send, jobs } = await capture(true, undefined, { whisperBrowserModel: 'sense-ja' }, true);
  await send('OFFSCREEN_TIMELINE', { active: true, scanning: true });
  const line = send('OFFSCREEN_TRANSLATE', { text: '次の駅' });
  const live = send('OFFSCREEN_TRANSLATE', { text: '古い', live: { id: 1 } });
  await send('OFFSCREEN_TIMELINE', { active: true, scanning: false });
  jobs[0].resolve({ translatedText: 'Ga tiếp theo' });
  jobs[1].resolve({ translatedText: 'Cũ' });
  assert.equal((await line).translatedText, 'Ga tiếp theo');
  assert.equal((await live).skipped, true);
});
