const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8');
const JPConstants = require('../constant.js');

function model(fetch, name = 'native-clean') {
  const NativeCaption = vm.runInNewContext([
    source('utils/loopback.js'), source('offscreen/native_caption.js'), 'NativeCaption'
  ].join('\n'), {
    BrowserCaption: { responses: new Map([['はい', 'Vâng.']]) },
    fetch, AbortController, AbortSignal, Int16Array
  });
  return new NativeCaption({ whisperBrowserModel: name, whisperEndpoint: 'https://example.com' }, () => {});
}

test('only explicit local modes use loopback, live cleans once and buffered clips skip the second pass', async () => {
  for (const name of ['tiny', 'sense-ja', 'native-fake', null]) assert.equal(JPConstants.nativeCaption(name), false);
  const routes = [], frames = [];
  const request = async (url, init) => {
    assert.equal(new URL(url).origin, 'http://127.0.0.1:17863');
    assert.equal(init.headers['X-Zyno-Local'], '1');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal(init.method, 'POST');
    const route = new URL(url).pathname;
    routes.push(route);
    if (route === '/clean') return new Response(new Int16Array(init.body.length));
    if (route === '/speech') frames.push([...init.body]);
    return Response.json({ api: 1, model: 'CPU', text: '東京' });
  };
  const caption = model(request);
  await caption.load();
  const received = [];
  for (let t = 0; t < 160; t += 20) {
    caption.filterLive(new Float32Array(320).fill(1), t, 1, (pcm, level, at) => {
      assert.equal(level, 0);
      received.push([pcm[0], at]);
    }, assert.fail);
  }
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(received.map(r => r[1]), [0, 20, 40, 60, 80, 100, 120, 140]);
  const x = received[0][0];
  await caption.transcribe([-x, 0, x]);
  await caption.transcribe([-2, 0, 2]);
  await model(request, 'native-ja').transcribe([-2, 0, 2]);
  assert.deepEqual(routes, ['/health', '/clean', '/speech', '/speech', '/speech']);
  assert.deepEqual(frames, [[-26214, 0, 26214], [-32767, 0, 32767], [-32767, 0, 32767]]);
});

test('wrong protocol, invalid PCM, overload and offline helper fail without contacting another provider', async () => {
  await assert.rejects(model(() => Response.json({ api: 2 })).load(), /không tương thích/);
  await assert.rejects(model(() => new Response('x')).clean(new Int16Array(2)), /độ dài/);
  await assert.rejects(model(() => new Response('', { status: 503 })).load(), /HTTP 503/);
  let calls = 0;
  const caption = model(() => { calls++; throw Error('offline'); });
  assert.equal((await caption.translate('はい。', 'ja', 'vi')).translatedText, 'Vâng.');
  assert.ok((await caption.translate('何', 'ja', 'vi', undefined, true)).empty);
  assert.ok((await caption.translate('hello', 'en', 'vi')).skipped);
  await assert.rejects(caption.translate('東京', 'ja', 'vi'), /start.py/);
  assert.equal(calls, 1);
});

test('discard stale translations on seek and abort in-flight requests on close', async () => {
  let finish;
  const caption = model(() => new Promise(resolve => { finish = resolve; }));
  const pending = caption.translate('春', 'ja', 'vi');
  caption.resetTranslation();
  finish(Response.json({ translatedText: 'mùa xuân' }));
  assert.ok((await pending).skipped);
  const other = model((url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  }));
  const speech = other.transcribe([0]);
  other.close();
  await assert.rejects(speech, { name: 'AbortError' });
});

function scan() {
  const Scan = vm.runInNewContext(source('content/audio_scan.js') + '\nAudioTranscriptScan', {
    JPConstants, ZynoAudioUtils: require('../offscreen/audio_utils.js'),
    location: { hostname: 'www.youtube.com' }, AbortController, atob, btoa
  });
  return new Scan({ video: Object.freeze({ currentTime: 2, duration: 90 }),
    overlay: { config: { whisperBrowserModel: 'native-clean' } } });
}

test('filter uses bounded packets with 200 ms of context, no drift or mutation of player samples', async () => {
  const s = scan(), count = 64211;
  const channels = [new Float32Array(count).fill(.75), new Float32Array(count).fill(.25)];
  const input = { numberOfChannels: 2, getChannelData: n => channels[n] };
  const received = [];
  s.sendPcm = async (pcm, start, end, clean) => {
    assert.equal(clean, true);
    assert.ok(pcm.every(x => x === .5));
    received.push(pcm.length);
    return { pcm: Buffer.alloc(pcm.length * 2).toString('base64') };
  };
  await s.consume(input, 2);
  assert.deepEqual(received, [64000, 3411]);
  assert.equal(s.cursor, 2 + count / 16000);
  assert.equal(s.samples, 0, 'music alone must not trigger voice activity');
  assert.ok(channels[0].every(x => x === .75) && channels[1].every(x => x === .25));
  await s.consume(input, 30);
  assert.deepEqual(received, [64000, 3411, 64000, 3411]);
  s.sendPcm = async () => ({ pcm: 'AAAA' });
  await assert.rejects(s.consume(input, 45), /độ dài/);
});

test('speech boundaries use filtered energy while recognition retains weak consonants', async () => {
  const s = scan();
  const voice = new Float32Array(320).fill(.01);
  await s.consumeFrames(voice, null, 2, 0, 320, new Float32Array(320).fill(.5));
  assert.equal(s.samples, 320);
  assert.ok(Math.abs(s.frames[0][0] - .402) < .0001);
  assert.equal(s.speechStart, 2);
});

test('live filter ignores old audio after navigation and bounds the backlog on a slow machine', async () => {
  const requests = [], events = [], errors = [];
  const caption = model((url, { body }) => new Promise(resolve => {
    requests.push(() => resolve(new Response(body)));
  }));
  const feed = (generation, value) => caption.filterLive(new Float32Array(2560).fill(value), 123,
    generation, (pcm, level, time) => events.push([pcm.length, level, time]), err => errors.push(err.message));
  feed(1, .8);
  feed(2, .5);
  requests[0]();
  requests[1]();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, [[2560, .725, 123]]);
  for (let j = 0; j < 15; j++) feed(2, .5);
  assert.equal(requests.length, 3);
  assert.equal(errors.length, 1);
  requests[2]();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(events.length, 1);
  caption.close();
});
