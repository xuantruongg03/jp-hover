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

async function capture(whisperUseTimeline = false) {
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
    async load() { loads++; }
    prepareTranslation() { warmups++; }
    transcribe(pcm) { return new Promise(resolve => jobs.push({ pcm, resolve })); }
    close() {}
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../offscreen/offscreen.js'), 'utf8'), {
    self: { ZynoAudioUtils }, chrome, navigator, BrowserCaption, AudioContext, Date: { now: () => clock },
    setInterval: () => 1, clearInterval() {},
    setTimeout(fn) { startTimer = fn; return 1; }, clearTimeout() { startTimer = null; }
  });
  const send = (action, payload = {}) => new Promise(resolve =>
    listener({ target: 'offscreen', action, ...payload }, {}, resolve));
  const res = await send('OFFSCREEN_START_CAPTURE', { config: { whisperPreset: 'browser', whisperDirection: 'ja-vi', whisperUseTimeline } });
  assert.equal(res.success, true);
  function audio(ms, amplitude) {
    const frame = new Float32Array(160).fill(amplitude);
    for (let i = 0; i < ms; i += 10) {
      node.onaudioprocess({ inputBuffer: { getChannelData: () => frame } });
    }
  }
  return { audio, jobs, send, advance(ms) { clock += ms; },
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

test('speech warms translation once, cuts at 300 ms silence and 2.6 s continuous speech', async () => {
  const { audio, jobs, warmups } = await capture();
  audio(700, 0.3);
  audio(290, 0);
  assert.equal(jobs.length, 0);
  audio(10, 0);
  assert.equal(jobs[0].pcm.length, 16000);
  jobs[0].resolve({ text: 'はい' });
  await new Promise(resolve => setImmediate(resolve));
  audio(2600, 0.2);
  assert.equal(jobs[1].pcm.length, 41600);
  assert.equal(warmups(), 1);
});

test('live speech cuts at 2 seconds after two fast results and backs off on a slow pass', async () => {
  const { audio, jobs, advance } = await capture();
  for (const elapsed of [800, 550, 1800]) {
    audio(jobs.length === 2 ? 2000 : 2600, 0.2);
    advance(elapsed);
    jobs.at(-1).resolve({ text: 'こんにちは' });
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.deepEqual(jobs.map(job => job.pcm.length), [41600, 41600, 32000]);
  audio(2000, 0.3);
  assert.equal(jobs.length, 3);
  audio(600, 0.3);
  assert.equal(jobs[3].pcm.length, 41600);
});

test('a busy worker keeps the newest batch and changing the media clock invalidates old results', async () => {
  const { send, jobs, audio, results } = await capture();
  for (const level of [0.1, 0.2, 0.3, 0.4]) audio(2600, level);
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
  audio(2600, 0.1);
  assert.equal(jobs.length, 3);
});
