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
      translatePhrase: require('../utils/phrase_translation.js'),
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

test('cold startup recovers early speech without overwriting a newer cue or replaying it after seek', () => {
  const { timeline, video } = setup();
  const shown = [], saved = [];
  timeline.overlay.renderSegment = row => shown.push(row);
  timeline.overlay.rememberSegment = row => saved.push(row);
  video.currentTime = 0;
  video.packet = { start: 0 };
  timeline.sync(video);
  timeline.scanner.keepOpening = () => !timeline.scanner.seeked;
  video.currentTime = 4;
  const cue = (start, end, text) => ({ start, end, text, language: 'ja', result: { translatedText: text } });
  timeline.rows.push(cue(0, 1, '一'));
  timeline.tick();
  assert.ok(shown[0].recovered);
  assert.equal(shown[0].start, 0);
  timeline.rows.push(cue(1, 2, '二'), cue(3, 5, '三'));
  timeline.tick();
  assert.deepEqual(shown.map(row => row.sourceText), ['一', '三']);
  assert.deepEqual(saved.map(row => row.sourceText), ['二']);
  timeline.onSeek();
  video.currentTime = 6;
  timeline.tick();
  assert.equal(shown.length, 2);
  assert.equal(saved.length, 1);
});

test('a pending model translation cannot block a recognized phrase or replace aligned subtitles', () => {
  const { timeline, video, translations } = setup();
  const displayed = [];
  timeline.overlay.renderSegment = row => displayed.push(row.translatedText);
  timeline.sync(video);
  timeline.endScan({ start: 0, end: 20, rows: [
    { start: 4, end: 6, text: '日本語', language: 'ja' },
    { start: 6, end: 8, text: '水をください', language: 'ja' },
    { start: 8, end: 10, text: '水をください', language: 'ja', result: { translatedText: 'Cho mình nước nhé.' } }
  ] });
  video.currentTime = 6;
  timeline.tick();
  video.currentTime = 8;
  timeline.tick();
  assert.deepEqual(displayed, ['', 'Cho tôi nước.', 'Cho mình nước nhé.']);
  assert.equal(translations.length, 1);
});

test('short breaths keep the last subtitle steady, but seeks and long silence clear it', () => {
  const { timeline, video, nextTick } = setup();
  const events = [];
  timeline.overlay.renderSegment = line => {
    timeline.overlay.currentSegment = line;
    events.push(line.sourceText);
  };
  timeline.overlay.clearSegment = () => {
    timeline.overlay.currentSegment = null;
    events.push('silence');
  };
  timeline.sync(video);
  const cue = (start, end, text) => ({ start, end, text, language: 'ja', result: { translatedText: text } });
  timeline.endScan({ start: 0, end: 20, rows: [
    cue(4, 5, '一'), cue(5.3, 7, '二'), cue(9, 11, '三')
  ] });
  video.currentTime = 5.25;
  timeline.tick();
  assert.deepEqual(events, ['一']);
  assert.ok(nextTick().delay >= 49 && nextTick().delay <= 51);
  assert.equal(timeline.overlay.currentSegment.end, 5, 'replay timestamp unchanged');
  video.currentTime = 5.3;
  timeline.tick();
  assert.deepEqual(events, ['一', '二']);
  video.currentTime = 7.05;
  timeline.tick();
  assert.deepEqual(events, ['一', '二', 'silence']);
  video.currentTime = 4.8;
  timeline.tick();
  video.currentTime = 5.15;
  timeline.onSeek();
  timeline.tick();
  assert.equal(events.at(-1), 'silence');
});

test('align split captions in either direction without losing an aligned translation or spanning silence', () => {
  const { timeline } = setup();
  const row = (start, end, text) => ({ start, end, text });
  const originals = [row(0, 4, '初めまして。田中です。'), row(4, 6, '次は'), row(6, 8, '東京です。'),
    row(10, 14, '違う'), row(15, 20, '終わり'), row(21, 24, '空行')];
  const pairs = [row(0, 2, 'Rất vui được gặp bạn.'), row(2.1, 4, 'Tôi là Tanaka.'),
    row(4, 8, 'Ga tiếp theo là Tokyo.'), row(10, 11, 'A'), row(13, 14, 'B'),
    row(15, 15.4, 'Intro'), row(15.45, 20, 'Hết.'), row(21, 22.5, ''), row(22.5, 24, 'Dở dang')];
  timeline.constructor.alignTracks(originals, pairs, 'Phụ đề gốc');
  assert.deepEqual(originals.map(row => row.result?.translatedText), [
    'Rất vui được gặp bạn. Tôi là Tanaka.', 'Ga tiếp theo là Tokyo.', 'Ga tiếp theo là Tokyo.',
    undefined, 'Hết.', undefined
  ]);
  assert.equal(originals[2].start, 6);
  assert.equal(originals[1].end, 6);
});
