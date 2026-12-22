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

test('spoken requests preserve pace, polarity and time without guessing a longer sentence', () => {
  for (const [source, expected] of [
    ['もう少しゆっくり話してもらえませんか？', 'Bạn có thể nói chậm hơn một chút được không?'],
    ['もうちょっと大きな声で読んでいただけますか。', 'Bạn có thể đọc to hơn một chút được không?'],
    ['朝ごはんはまだ食べていません。', 'Vẫn chưa ăn bữa sáng.'],
    ['本はまだ読んでないの？', 'Vẫn chưa đọc sách?'],
    ['午後三時半です。', '3 giờ rưỡi chiều.'],
    ['午前９時ごろですか？', 'Khoảng 9 giờ sáng?'],
    ['十じ？', '10 giờ?'],
    ['午後十五時。', ''], ['一時停止してください。', ''], ['午前九時からです。', ''],
    ['まだ読んでいませんが、明日読みます。', ''], ['ゆっくり話してもいいですか。', '']
  ]) assert.equal(translate(source), expected, source);
});

test('listener responses preserve the whole utterance without inventing a time', () => {
  assert.equal(translate('えっと、夜の八時半に。'), 'Ừm, lúc 8 giờ rưỡi tối.');
  assert.equal(translate('うん、朝は七時ごろに。ええ。'), 'Ừ, khoảng 7 giờ sáng. Vâng.');
  assert.equal(translate('はい、午後二時です。'), 'Vâng, 2 giờ chiều.');
  assert.equal(translate('はい、午前三時に出発します。'), '');
  assert.equal(translate('うん、昼は三時から五時まで。'), '');
});

test('shopping and item lists retain all nouns, acknowledgements and unfinished enumerations', () => {
  for (const [source, expected] of [
    ['スーパーで焼き魚弁当を買いました。', 'Đã mua cơm hộp cá nướng ở siêu thị.'],
    ['ローソンのはい、唐揚げ弁当を買って。', 'Mua cơm hộp gà chiên của Lawson…'],
    ['お茶とおにぎりをください。', 'Cho tôi trà và cơm nắm.'],
    ['豆腐とはいえっとあとみそ汁。', 'Đậu phụ và canh miso.'],
    ['えと、肉と野菜と。', 'Ừm, thịt và rau…'],
    ['卵と、魚と野菜が入っています。', 'Bên trong có trứng, cá và rau.'],
    ['野菜と未知の食材と肉。', ''], ['昨日の弁当を買った。', ''], ['本を買って帰った。', ''],
    ['魚と野菜が入っていません。', ''], ['卵とパンを買っていません。', '']
  ]) assert.equal(translate(source), expected, source);
});

test('spoken fragments and actions keep tense, the selected activity, and unfinished lists', () => {
  for (const [source, expected] of [
    ['あなたは昼食は？', 'Bữa trưa của bạn thì sao?'],
    ['朝ご飯は、えっと。', 'Bữa sáng…'],
    ['それとパンを一緒に。', 'Cái đó cùng với bánh mì…'],
    ['食べてきました。', 'Đã ăn rồi.'],
    ['買ってきた？', 'Bạn đã mua rồi à?'],
    ['三食。', '3 bữa.'], ['三色。', ''],
    ['０１２３４５。', '012345'],
    ['そこで食べたものが一番美味しかった。', 'Món đã ăn ở đó là ngon nhất.'],
    ['京都に行ってよかったです。', 'Tôi thấy mừng vì đã đến Kyoto.'],
    ['本と。', 'Sách và…'], ['どこかに行ってよかった。', ''],
    ['会社で見た人が一番面白かった。', ''], ['飲んできませんでした。', '']
  ]) assert.equal(translate(source), expected, source);
});
