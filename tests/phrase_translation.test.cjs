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

test('spoken comparison and quoted-word questions require a complete supported construction', () => {
  assert.equal(translate('一番面白かった映画はどれですか？'), 'Phim nào thú vị nhất?');
  assert.equal(translate('今までで一番難しかった仕事は何？'), 'Công việc nào khó nhất từ trước đến nay?');
  assert.equal(translate('努力ってどういう意味？'), '“努力” có nghĩa là gì?');
  assert.equal(translate('勉強とはどういうどういう意味ですか？'), '“勉強” có nghĩa là gì?');
  assert.equal(translate('今までで一番面白い映画は'), '');
  assert.equal(translate('努力ってどういう意味か説明します。'), '');
});

test('discourse markers tolerate fillers, leave continued sentences to the translator', () => {
  assert.equal(translate('え、では、例えば。'), 'Vậy thì, ví dụ…');
  assert.equal(translate('どこが一番暑いですか？'), 'Nơi nào nóng nhất?');
  assert.equal(translate('どこが一番暑いか教えてください。'), '');
  assert.equal(translate('それじゃあさ。'), 'Vậy thì…');
  assert.equal(translate('まあ、全部合わせて。'), 'Tính tất cả…');
  assert.equal(translate('じゃあね、これからは。'), 'Vậy thì, từ giờ trở đi…');
  assert.equal(translate('あの、これからは学校へ行きます。'), '');
  assert.equal(translate('全部合わせていくらですか？'), '');
});
