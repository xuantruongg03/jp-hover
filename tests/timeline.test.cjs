const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const translations = [], rendered = [], historyUpdates = [];
  let now = 0, nextTick;
  const player = { matches: () => false };
  const video = {
    currentTime: 4, duration: 100, currentSrc: 'blob:video', isConnected: true, playbackRate: 1,
    textTracks: [], closest: () => player, addEventListener() {}, removeEventListener() {}
  };
  class Scan {
    static eligible(v) { return !v.mediaKeys; }
    constructor(timeline) { this.timeline = timeline; this.rows = []; }
    packet() { return video.packet; }
    startReading() { this.reading = true; }
    cancel() { this.timeline.endScan(null); }
  }
  const Timeline = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/caption_timeline.js'), 'utf8') +
    '\nCaptionTimeline', {
      performance: { now: () => now }, location: { hostname: 'www.youtube.com', pathname: '/watch', search: '?v=x' },
      AudioTranscriptScan: Scan, document: { querySelector: () => null }, setTimeout(callback, delay) { nextTick = { callback, delay }; return nextTick; },
      clearTimeout(timer) { if (timer === nextTick) nextTick = null; },
      chrome: { runtime: { sendMessage: async msg => {
        if (msg.action === 'LIVE_CAPTION_CUE') {
          return new Promise(resolve => translations.push({ text: msg.text, resolve }));
        }
        return { success: true };
      } } }
    });
  const overlay = {
    config: { whisperPreset: 'browser', whisperDirection: 'ja-vi', whisperUseTimeline: true },
    isActive: true, session: 4, syncControlsUI() {}, clearSegment() {},
    renderSegment(segment) { rendered.push(segment.sourceText); },
    updateHistoryTranslation(segment, result) { historyUpdates.push([segment.sourceText, result.translatedText]); }
  };
  return { timeline: new Timeline(overlay), nextTick: () => nextTick, video, translations, rendered, historyUpdates, advance(ms) { now += ms; } };
}

test('auto scan waits for eligible buffered YouTube audio and respects manual stop', async () => {
  const { timeline, video } = setup();
  timeline.sync(video);
  assert.ok(!timeline.active);
  video.packet = { start: 0 };
  video.mediaKeys = {};
  timeline.sync(video);
  assert.ok(!timeline.active);
  video.mediaKeys = null;
  video.duration = Infinity;
  timeline.sync(video);
  assert.ok(!timeline.active);
  video.duration = 100;
  timeline.sync(video);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(timeline.scanner.automatic && timeline.scanner.reading);
  await timeline.toggleScan();
  timeline.retryAfter = 0;
  timeline.sync(video);
  assert.ok(!timeline.active);
});

test('late translation updates history, and a slow translator prepares the next viable line', async () => {
  const { timeline, video, translations, rendered, historyUpdates, advance } = setup();
  video.textTracks = [{ kind: 'subtitles', language: 'ja', mode: 'showing', cues:
    [4, 6, 8].map((startTime, i) => ({ startTime, endTime: startTime + 2, text: ['一','二','三'][i] })) }];
  timeline.sync(video);
  advance(2750);
  video.currentTime = 6.75;
  timeline.tick();
  translations[0].resolve({ translatedText: 'Một' });
  await new Promise(resolve => setImmediate(resolve));
  timeline.tick();
  assert.deepEqual(rendered, ['一', '二']);
  assert.deepEqual(historyUpdates, [['一', 'Một']]);
  assert.equal(translations[1].text, '三');
  translations[1].resolve({ translatedText: 'Ba' });
  await new Promise(resolve => setImmediate(resolve));
  video.paused = true;
  timeline.tick();
  assert.equal(translations[2].text, '二');
});

test('prepared lines follow the onset at double speed, wait through buffering, and stop cleanly', () => {
  const { timeline, video, rendered, nextTick } = setup();
  timeline.sync(video);
  video.currentTime = 3.9;
  video.playbackRate = 2;
  timeline.endScan({ start: 0, end: 30, rows: [
    { start: 4, end: 5, text: '日本語', language: 'ja', result: { translatedText: 'Tiếng Nhật' } }
  ] });
  assert.deepEqual(rendered, []);
  assert.ok(nextTick().delay >= 50 && nextTick().delay <= 51);
  nextTick().callback(); // Stalled video clock.
  assert.deepEqual(rendered, []);
  video.currentTime = 4;
  nextTick().callback();
  assert.deepEqual(rendered, ['日本語']);
  video.currentTime = 4.96;
  nextTick().callback();
  assert.ok(nextTick().delay >= 20 && nextTick().delay <= 21);
  video.paused = true;
  nextTick().callback();
  assert.equal(nextTick().delay, 100);
  assert.deepEqual(rendered, ['日本語']);
  timeline.stop();
  assert.equal(nextTick(), null);
});
