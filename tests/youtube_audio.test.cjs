const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('YouTube audio is matched to its player and only complete clusters reach a scan', () => {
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
  const buffer = ms.addSourceBuffer('audio/webm; codecs="opus"');
  const request = () => {
    let response;
    const receive = e => { response = e.detail; };
    video.addEventListener('zyno:audio-packet', receive);
    const event = new CustomEvent('zyno:read-audio', { detail: 11 });
    Object.defineProperty(event, 'target', { value: video });
    document.dispatchEvent(event);
    video.removeEventListener('zyno:audio-packet', receive);
    return response;
  };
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
