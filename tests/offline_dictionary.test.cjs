const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { createReader, pageSize, hash } = require('../utils/lexicon.js');

function load(file) {
  const data = fs.readFileSync(path.join(__dirname, '../data/javi', file + '.gz'));
  return new Uint8Array(zlib.gunzipSync(data)).buffer;
}

function harness() {
  const read = createReader(async name => load(name));
  const messages = [];
  const context = vm.createContext({ console, Intl, chrome: { runtime: { id: 'offline', async sendMessage(msg) {
    messages.push(msg);
    if (msg.action === 'LOOKUP_JAVI') return read(msg.keys);
    if (msg.action === 'TRANSLATE_LOCAL_SENTENCE') return context.nativeResult;
    throw Error('Unexpected external request');
  } } } });
  context.window = context;
  for (const file of ['constant.js', 'utils/helpers.js', 'content/romaji.js', 'data/kanji_hanviet.js',
    'data/grammar_rules.js', 'data/dictionary_expanded.js', 'data/dictionary.js',
    'content/offline_lookup.js', 'content/engine.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
  return { context, engine: context.japaneseEngine, pack: vm.runInContext('offlineJapanese', context), messages };
}

test('pack can be decompressed, all index offsets are in bounds and hashes sorted', () => {
  let count = 0, readings = 0;
  for (let n = 0; n < 88; n++) {
    const page = JSON.parse(new TextDecoder().decode(load(n)));
    assert.ok(page.length > 0 && page.length <= pageSize);
    count += page.length;
    for (const row of page) {
      if (!row[0] || !row[2] || !Array.isArray(row[1])) assert.fail('Malformed dictionary entry');
      if (row[1].length) readings++;
    }
  }
  assert.equal(count, 358558);
  assert.equal(readings, 344460);
  const pairs = new Uint32Array(load('index'));
  assert.equal(pairs.length, 1308365 * 2);
  for (let i = 0; i < pairs.length; i += 2) {
    if (pairs[i + 1] >= count || (i && pairs[i] < pairs[i - 2])) assert.fail('Corrupt index at ' + i);
  }
});

test('reader loads pages on demand and never accepts a hash alone', async () => {
  const calls = [];
  const lookup = createReader(async file => {
    calls.push(file);
    if (file === 'index') return new Uint32Array([hash('猫'), 0]).buffer;
    return new TextEncoder().encode(JSON.stringify([['犬', ['いぬ'], 'Con chó', 'n', 1]])).buffer;
  });
  assert.deepEqual(await lookup(['雪']), []);
  assert.deepEqual(calls, ['index']);
  assert.deepEqual(await lookup(['猫']), []);
  assert.deepEqual(await lookup(['猫']), []);
  assert.deepEqual(calls, ['index', '0']);
});

test('official reading variants, reverse lookup, inflection and user overrides share the offline pack', async () => {
  const { pack, engine, context } = harness();
  for (const [input, word] of [['reizouko', '冷蔵庫'], ['luat su', '弁護士'], ['tủ lạnh', '冷蔵庫'],
    ['銀行口座', '銀行口座'], ['キッサテン', '喫茶店'], ['ふんいき', '雰囲気']]) {
    const hits = await pack.prepare(input);
    assert.equal(pack.merge(context.searchJapaneseDictionary(input), hits)[0].word, word, input);
  }
  await pack.prepare('大学に申し込みました。');
  assert.equal(engine.analyze('申し込みました').baseWord, '申し込む');
  assert.equal(engine.analyze('申し込みました').reading, 'もうしこみました');
  context.setCustomDictionaryOverrides({ 冷蔵庫: { r: 'れいぞうこ', m: 'Tủ nhà mình' } });
  await pack.prepare('冷蔵庫');
  assert.equal(engine.analyze('冷蔵庫').meaning, 'Tủ nhà mình');
});

test('context picks a reading for the same spelling, including conjugated words', async () => {
  const { pack, engine } = harness();
  for (const [sentence, word, reading] of [
    ['窓が開く', '開く', 'あく'], ['本を開きます', '開きます', 'ひらきます'],
    ['会議を開く', '開く', 'ひらく'], ['仕事が辛い', '辛い', 'つらい'], ['辛いカレー', '辛い', 'からい']
  ]) {
    await pack.prepare(sentence);
    assert.equal(engine.analyze(word, sentence, sentence.indexOf(word)).reading, reading);
  }
});

test('offline mode never falls through to Google or AI, even with no installed language pack', async () => {
  const { engine, context, messages, pack } = harness();
  const opts = { localOnly: true, engine: 'ai' };
  const original = '喫茶店で弁護士に会いました。';
  await pack.prepare('お世話になっております。');
  assert.match((await engine.translateSentence('お世話になっております。', opts)).meaning, /chào hỏi/);
  assert.equal(await engine.translateSentence(original, opts), null);
  context.nativeResult = 'Tôi đã gặp luật sư ở quán cà phê.';
  assert.equal((await engine.translateSentence(original, opts)).meaning, context.nativeResult);
  assert.deepEqual(messages.map(m => m.action), ['LOOKUP_JAVI', 'TRANSLATE_LOCAL_SENTENCE', 'TRANSLATE_LOCAL_SENTENCE']);
  assert.equal(messages.at(-1).text, original);
});
