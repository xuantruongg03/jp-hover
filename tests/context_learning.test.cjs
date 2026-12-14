const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ console, Intl });
for (const file of ['constant.js', 'utils/helpers.js', 'content/romaji.js', 'data/kanji_hanviet.js',
    'data/grammar_rules.js', 'data/dictionary_expanded.js', 'data/dictionary.js', 'content/engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
}
const engine = context.japaneseEngine;

test('the same surface form can have different readings and meanings within a sentence', () => {
  const text = '四月一日です。一日に三回。';
  const tokens = engine.tokenizeJapanese(text).filter(t => t.word === '一日');
  assert.equal(tokens.length, 2);
  const [date, frequency] = tokens.map(t => engine.analyze(t.word, text, t.start));
  assert.equal(date.reading, 'ついたち');
  assert.match(date.meaning, /mùng 1/);
  assert.equal(frequency.speechText, 'いちにち');
  assert.match(frequency.meaning, /Một ngày/);
  assert.equal(engine.analyze('中', '一日中', 2).reading, 'じゅう');
});

test('contextual readings apply to common phrases without changing the default noun', () => {
  for (const [word, sentence, reading] of [
    ['何', '何にしますか。', 'なに'], ['何', '何ですか。', 'なん'],
    ['方', 'この方は先生です。', 'かた'], ['方', '私の方が速い。', 'ほう'],
    ['人気', '人気のない道を歩く。', 'ひとけ'], ['人気', '人気の店に行く。', 'にんき']
  ]) assert.equal(engine.analyze(word, sentence, sentence.indexOf(word)).reading, reading, sentence);
});

test('word search ranks exact forms, all homophones, readings, place names and inflections before partial hits', () => {
  const search = context.searchJapaneseDictionary;
  for (const [query, expected] of [
    ['北海道', '北海道'], ['ほっかいどう', '北海道'], ['ﾎｯｶｲﾄﾞｳ', '北海道'], ['Hokkaido', '北海道'],
    ['Bắc Hải Đạo', '北海道'], ['bac hai dao', '北海道'], ['Osaka', '大阪'], ['Ōsaka', '大阪'],
    ['おおさか', '大阪'], ['オオサカ', '大阪'], ['ginkou', '銀行'], ['mat me', '涼しい'], ['は', 'は']
  ]) assert.equal(search(query, 1)[0]?.word, expected, query);
  assert.equal(context.isVietnameseQuery('ginkou'), false);
  assert.deepEqual(new Set(search('はし', 3).map(x => x.word)), new Set(['橋', '箸', '端']));
  assert.equal(engine.analyze('はし', 'はしで食べる', 0).baseWord, '箸');
  assert.equal(engine.analyze('はし', 'はしを渡る', 0).baseWord, '橋');
  const past = search('食べました')[0];
  assert.equal(past.r, 'たべました');
  assert.match(past.t, /食べる.*Quá khứ/);
  assert.match(search('涼しくなかったです')[0].t, /涼しい/);
});

test('custom dictionary changes refresh search in both directions', () => {
  context.setCustomDictionaryOverrides({ 北海道: { m: 'Địa danh yêu thích' } });
  try {
    assert.equal(context.searchJapaneseDictionary('北海道')[0].m, 'Địa danh yêu thích');
    assert.equal(context.lookupVietnameseToJapanese('địa danh yêu thích').words[0].word, '北海道');
    assert.equal(context.lookupJapaneseWord('ほっかいどう').meaning, 'Địa danh yêu thích');
  } finally { context.setCustomDictionaryOverrides({}); }
  assert.equal(context.searchJapaneseDictionary('北海道')[0].m, 'Hokkaido');
});

test('comparison rules respect Japanese word order and do not silently change a place name', async () => {
  for (const [query, translation] of [
    ['北海道は大阪より涼しいです', 'Hokkaido mát hơn Osaka.'],
    ['大阪より北海道のほうが涼しいです。', 'Hokkaido mát hơn Osaka.'],
    ['大阪の方が北海道より暑いです', 'Osaka nóng hơn Hokkaido.'],
    ['今日は昨日よりずっと寒いです', 'Hôm nay lạnh hơn hôm qua nhiều.'],
    ['電車はバスより速い', 'Tàu điện nhanh hơn xe buýt.']
  ]) assert.equal((await engine.translateSentence(query, {direction: 'ja-vi'}))?.meaning, translation);
  const input = '北海道は尾坂より涼しいです';
  const hint = engine.suggestPlaceSpelling(input);
  assert.equal(engine.analyzeComparison(input).meaning, 'Hokkaido mát hơn 尾坂.');
  assert.equal(hint.text, '北海道は大阪より涼しいです');
  assert.equal(hint.meaning, 'Hokkaido mát hơn Osaka.');
  for (const unsupported of ['大阪は京都より涼しくないです', '東京よりお知らせします', '大阪は京都より寒いですか', '北海道は大阪より']) {
    assert.equal(engine.analyzeComparison(unsupported), null);
  }
});

test('the online sentence path sends all kana unchanged and combines all Vietnamese segments', async () => {
  const calls = [];
  engine.callGoogleTranslateAPI = async (text, sl, tl) => {
    calls.push([text, sl, tl]);
    return text.includes('より') ? [[['Hokkaido đến từ Osaka']]] : [[['Tôi giặt đồ.'], ['Đã đủ rồi.']]];
  };
  try {
    const opts = { onlineOnly: true, direction: 'ja-vi' };
    assert.equal((await engine.translateSentence('北海道は大阪より涼しいです', opts)).meaning, 'Hokkaido mát hơn Osaka.');
    assert.equal((await engine.translateSentence('せんたくします。じゅうぶんです。', opts)).meaning, 'Tôi giặt đồ. Đã đủ rồi.');
    assert.deepEqual(calls, [['北海道は大阪より涼しいです', 'ja', 'vi'], ['せんたくします。じゅうぶんです。', 'ja', 'vi']]);
  } finally { delete engine.callGoogleTranslateAPI; }
});
