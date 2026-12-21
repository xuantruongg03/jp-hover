const test = require('node:test');
const assert = require('node:assert/strict');
const translate = require('../utils/phrase_translation.js');

test('whole phrases preserve past tense, negatives, places and questions', () => {
  for (const [source, expected] of [
    ['昨日は新聞を読みませんでした。', 'Hôm qua đã không đọc báo.'],
    ['明日は会社へ行きません。', 'Ngày mai không đến công ty.'],
    ['いつ日本に行きますか？', 'Khi nào bạn đi Nhật Bản?'],
    ['今朝は何を食べましたか？', 'Sáng nay bạn đã ăn gì?'],
    ['お茶を飲みたくないです。', 'Không muốn uống trà.'],
    [' その切符 は いくらですか？ ', 'Vé đó bao nhiêu tiền?'],
    ['どこまで歩いて行きますか？', 'Bạn đi bộ đến đâu?'],
    ['映画を見ましたか？', 'Bạn xem phim chưa?'],
    ['難しくないです。', 'Không khó.'],
    ['ひらがなを練習しています', 'Đang luyện tập hiragana.']
  ]) assert.equal(translate(source), expected, source);
});

test('unsupported, incomplete or ambiguous phrases do not get a partial answer', () => {
  for (const source of ['', '行きませんか', '明日は学校に', '一緒に本を読みましょう',
    '映画を見ませんか？', '遊園地に行きます', '駅を行きます', '水に食べます',
    '学校に行きますが、友達は来ません。', '本を読みます。本を読みません。', 'A'.repeat(500)]) {
    assert.equal(translate(source), '', source);
  }
});
