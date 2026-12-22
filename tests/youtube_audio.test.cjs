const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function player(mime = 'audio/webm; codecs="opus"') {
  class SourceBuffer {
    timestampOffset = 1;
    appends = [];
    appendBuffer(bytes) { this.appends.push(bytes); }
  }
  class MediaSource extends EventTarget {
    addSourceBuffer() { return new SourceBuffer(); }
  }
  const ms = new MediaSource();
  const document = new EventTarget();
  class HTMLVideoElement extends EventTarget {}
  const video = new HTMLVideoElement();
  const URL = { createObjectURL: () => 'blob:test' };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/youtube_audio.js'), 'utf8'), {
    window: { MediaSource, SourceBuffer }, MediaSource, URL, HTMLVideoElement, document, CustomEvent
  });
  video.currentSrc = URL.createObjectURL(ms);
  const buffer = ms.addSourceBuffer(mime);
  const request = (at = 11) => {
    let response;
    const receive = e => { response = e.detail; };
    video.addEventListener('zyno:audio-packet', receive);
    const event = new CustomEvent('zyno:read-audio', { detail: at });
    Object.defineProperty(event, 'target', { value: video });
    document.dispatchEvent(event);
    video.removeEventListener('zyno:audio-packet', receive);
    return response;
  };
  return { buffer, ms, video, document, request };
}

test('YouTube audio is matched to its player and only complete clusters reach a scan', () => {
  const { buffer, ms, video, request } = player();
  buffer.appendBuffer(Uint8Array.of(26, 69, 223, 163));
  const bytes = Uint8Array.of(31, 67, 182, 117, 0x88, 0xe7, 0x82, 0x27, 0x10, 13, 12, 11, 10);
  buffer.appendBuffer(bytes.subarray(0, 9));
  buffer.appendBuffer(bytes.subarray(9, 10));
  assert.equal(request(), undefined);
  buffer.appendBuffer(bytes.subarray(10));
  assert.equal(buffer.appends.length, 4);
  assert.equal(request().start, 11);
  assert.deepEqual(new Uint8Array(request().bytes), bytes);
  video.mediaKeys = {};
  assert.equal(request(), undefined);
  video.mediaKeys = null;
  video.currentSrc = 'blob:another';
  assert.equal(request(), undefined);
  video.currentSrc = 'blob:test';
  ms.dispatchEvent(new Event('sourceclose'));
  assert.equal(request(), undefined);
});

test('WebM accepts a split cluster signature and several clusters in one append', () => {
  const { buffer, document, request } = player();
  let notifications = 0;
  document.addEventListener('zyno:audio-ready', () => notifications++);
  const init = [26, 69, 223, 163, 13, 14];
  const cluster = ms => [31, 67, 182, 117, 0x88, 0xe7, 0x82, ms >> 8, ms & 255, 13, 12, 11, 10];
  buffer.appendBuffer(Uint8Array.from([...init, 31, 67]));
  assert.equal(request(), undefined);
  buffer.appendBuffer(Uint8Array.from([...cluster(0).slice(2), ...cluster(4000), ...cluster(8000)]));
  assert.equal(notifications, 3);
  assert.deepEqual([...new Uint8Array(request(2).header)], init);
  assert.equal(request(2).start, 1);
  assert.equal(request(6).start, 5);
  assert.equal(request(10).start, 9);
});

test('AAC timing uses mdhd scale and 32/64-bit tfdt, ignoring incomplete or unassociated media', () => {
  const { buffer, request } = player('audio/mp4; codecs="mp4a.40.2"');
  function box(type, ...data) {
    const b = Buffer.concat([Buffer.alloc(4), Buffer.from(type), ...data]);
    b.writeUInt32BE(b.length);
    return b;
  }
  const mdhd = Buffer.alloc(16);
  mdhd.writeUInt32BE(48000, 12);
  const init = Buffer.concat([box('ftyp'), box('moov', box('trak', box('mdia', box('mdhd', mdhd))))]);
  buffer.appendBuffer(init);
  const data = box('mdat', Buffer.from([8,7,6]));
  buffer.appendBuffer(data);
  assert.equal(request(), undefined);
  for (const [version, seconds] of [[0, 10], [1, 100000]]) {
    const time = Buffer.alloc(version ? 12 : 8);
    time[0] = version;
    if (version) time.writeBigUInt64BE(BigInt(48000 * seconds), 4);
    else time.writeUInt32BE(48000 * seconds, 4);
    const chunk = Buffer.concat([box('moof', box('traf', box('tfdt', time))), data]);
    for (let i = 0; i < chunk.length - 1; i++) buffer.appendBuffer(chunk.subarray(i, i + 1));
    assert.notEqual(request(seconds + 1)?.start, seconds + 1);
    buffer.appendBuffer(chunk.subarray(-1));
    const packet = request(seconds + 1);
    assert.equal(packet.start, seconds + 1);
    assert.deepEqual(Buffer.from(packet.header), init);
    assert.deepEqual(Buffer.from(packet.bytes), chunk);
  }
});

test('YouTube startup is restricted to local mode and a real watch-page origin', () => {
  const { youtubeWatchId, autoYouTubeEnabled } = require('../constant.js');
  assert.equal(youtubeWatchId('https://www.youtube.com/watch?v=one&list=two'), 'one');
  for (const url of ['https://youtube.com/', 'https://bad-youtube.com/watch?v=x', 'https://youtube.com.example/watch?v=x',
    'http://youtube.com/watch?v=x', 'https://www.youtube.com/watch']) assert.equal(youtubeWatchId(url), '');
  assert.ok(autoYouTubeEnabled({}));
  assert.ok(autoYouTubeEnabled({ whisperBrowserTranslation: 'phrases' }));
  for (const settings of [{ enabled:false }, { whisperAutoYouTube:false }, { whisperUseTimeline:false },
    { whisperPreset:'server' }, { whisperBrowserTranslation:'online' }]) assert.equal(autoYouTubeEnabled(settings), false);
});

test('an initial burst of short WebM clusters preserves opening speech with a bounded packet count', () => {
  const { buffer, request } = player();
  buffer.timestampOffset = 0;
  const cluster = ms => [31, 67, 182, 117, 0x88, 0xe7, 0x82, ms >> 8, ms & 255, 13, 12, 11, 10];
  const chunks = Array.from({ length: 129 }, (_, i) => cluster(i * 500));
  buffer.appendBuffer(Uint8Array.from([26, 69, 223, 163, ...chunks.slice(0, 60).flat()]));
  assert.equal(request(0).start, 0);
  assert.equal(request(5.1).start, 5);
  assert.equal(request(29.5).start, 29.5);
  buffer.appendBuffer(Uint8Array.from(chunks.slice(60).flat()));
  assert.equal(request(0).start, 0.5);
  assert.equal(request(64).start, 64);
});
