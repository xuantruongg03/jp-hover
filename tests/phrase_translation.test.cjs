const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.JP_DICTIONARY = require('../data/dictionary.js').JP_DICTIONARY;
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

test('introductions preserve family roles, ownership, direction and negative existence', () => {
  for (const [ja, vi] of [
    ['こちらは僕の妹です。', 'Đây là em gái của tôi.'],
    ['その人はあなたのお兄さんですか？', 'Người đó là anh trai của bạn à?'],
    ['あの方はどなたですか？', 'Vị kia là ai?'],
    ['はい、姉です。', 'Vâng, chị gái.'],
    ['兄と妹がいます。', 'Có anh trai và em gái.'],
    ['弟と、姉もいますか？', 'Cũng có em trai và chị gái không?'],
    ['息子がいません。', 'Không có con trai.'],
    ['彼は先生ではありません。', 'Anh ấy không phải là giáo viên.'],
    ['お父さんもいますかはい。', 'Cũng có bố không? Vâng.'],
    ['娘と名前が分からない人がいます。', ''],
    ['父は医者でしたが、今は違います。', ''], ['先生がいませんか。', ''],
    ['兄がいますけど。', ''], ['これは兄の家です。', '']
  ]) assert.equal(translate(ja), vi, ja);
});

test('choices and reported actions do not silently lose negation or fragments', () => {
  for (const [ja, vi] of [
    ['あの青いのを買いたいです。', 'Muốn mua cái xanh kia.'],
    ['小さいのは高くないです。', 'Cái nhỏ không đắt.'],
    ['でも、白いのも好きです。', 'Nhưng tôi cũng thích cái trắng.'],
    ['その新しいのを見ましたか？', 'Bạn xem cái mới đó chưa?'],
    ['新しいのがいいです。', 'Tôi thích cái mới hơn.'],
    ['さっき何て言いましたか。', 'Vừa rồi bạn nói gì?'],
    ['誰が言いましたか？', 'Ai đã nói vậy?'],
    ['この先生が言いました。', 'Giáo viên này đã nói vậy.'],
    ['もう一回読みましょうか。', 'Chúng ta đọc lại một lần nữa nhé?'],
    ['新しいのを買いません。', ''], ['白いのが見えません。', ''],
    ['すごいのが好きじゃないです。', ''], ['友達が言いましたけど。', '']
  ]) assert.equal(translate(ja), vi, ja);
});

test('dictionary nouns need an unambiguous gloss and a complete supported predicate', () => {
  for (const [ja, vi] of [
    ['あの部屋は新しいですか。', 'Căn phòng kia có mới không?'],
    ['その本は机の上です。', 'Sách đó ở trên bàn học.'],
    ['ベッドは窓の隣です。', 'Giường ở bên cạnh cửa sổ.'],
    ['昼御飯は何時ですか。', 'Bữa trưa lúc mấy giờ?'],
    ['明日は出かけますか。', 'Ngày mai bạn ra ngoài không?'],
    ['昨日はお風呂に入りましたか。', 'Hôm qua bạn đi tắm chưa?'],
    ['冬と夏、どっちが好きですか？', 'Bạn thích mùa đông hay mùa hè hơn?'],
    ['春も好きです。', 'Tôi cũng thích mùa xuân.'],
    ['赤い本は机の上です。', ''], ['私の部屋は古いです。', ''],
    ['あの店は高いです。', ''], ['お茶と未知の物、どちらが好きですか。', ''],
    ['昨日は休みませんか。', ''], ['部屋は新しいですが、寒いです。', '']
  ]) assert.equal(translate(ja), vi, ja);
});

test('dates, event questions and boundaries preserve days separately from clock hours', () => {
  for (const [ja, vi] of [
    ['三月三十一日です。', 'Ngày 31 tháng 3.'],
    ['二月二十九日です。', 'Ngày 29 tháng 2.'],
    ['来年の試験は何曜日ですか。', 'Kỳ thi năm sau là thứ mấy?'],
    ['あなたの誕生日は何月何日ですか。', 'Sinh nhật của bạn là ngày mấy tháng mấy?'],
    ['会議が始まりましたか？', 'Cuộc họp bắt đầu chưa?'],
    ['授業が終わりました。', 'Buổi học đã kết thúc.'],
    ['十二月三十二日です。', ''], ['４月３１日です。', ''], ['二月三十日です。', ''],
    ['八月十日ではないです。', ''], ['会議が終わりません。', '']
  ]) assert.equal(translate(ja), vi, ja);
});

test('use the full local dictionary and distinguish start dates from durations', () => {
  for (const [ja, vi] of [
    ['こんばんは、森さん。大きい電車ですね。', 'Chào buổi tối 森さん. Tàu điện to nhỉ.'],
    ['新しいテーブルですか？', 'Bàn mới à?'], ['古い本ではありません。', ''],
    ['郵便局はどこですか。', 'Bưu điện ở đâu?'],
    ['すみません、お手洗いはどこですか？', 'Xin lỗi, nhà vệ sinh ở đâu?'],
    ['交番はどこですか。', 'Đồn cảnh sát nhỏ khu phố ở đâu?'],
    ['冬休みは何日間ですか。', 'Kỳ nghỉ đông kéo dài mấy ngày?'],
    ['佐藤さん、来年の冬休みは何日からですか？', '佐藤さん, kỳ nghỉ đông năm sau bắt đầu từ ngày mấy?'],
    ['夏休みは何日までですか。', 'Kỳ nghỉ hè kéo dài đến ngày mấy?'],
    ['すみません、お手洗いはどこか分かりません。', ''], ['夏休みは何日ですか。', ''],
    ['夏休みは何日からですか、それとも明日からですか。', '']
  ]) assert.equal(translate(ja), vi, ja);
});

test('multi-option questions preserve every choice and reject unknown words', () => {
  assert.equal(translate('日本語と英語とベトナム語で、どれが一番好きですか？'),
    'Trong số tiếng Nhật, tiếng Anh và tiếng Việt, bạn thích gì nhất?');
  assert.equal(translate('春と夏と未知の語でどれが好きですか？'), '');
  assert.equal(translate('春と夏でどれが好きですか、それとも冬？'), '');
});

test('short topic questions consult a single noun, without guessing a missing verb', async () => {
  const lookup = async w => ({ 眼鏡: 'Kính đeo mắt', 時計: 'Đồng hồ', 万年筆: 'Bút máy' })[w];
  assert.equal(await translate.nounQuestion('私の眼鏡は？', lookup), 'Còn kính đeo mắt của tôi thì sao?');
  assert.equal(await translate.nounQuestion('僕の時計はどこですか。', lookup), 'Đồng hồ của tôi ở đâu?');
  assert.equal(await translate.nounQuestion('私の万年筆は？', lookup), 'Còn bút máy của tôi thì sao?');
  for (const text of ['万年筆は', '万年筆はどこですか、教えてください。', '私の新しい時計は？', '時計は高い？']) {
    assert.equal(await translate.nounQuestion(text, lookup), '');
  }
});

test('relative dates retain day, month, place and start or end of stay', () => {
  assert.equal(translate('はい、先月の10日からここにいます。'), 'Vâng, tôi đã ở đây từ ngày 10 tháng trước.');
  assert.equal(translate('来月の二十六日まで京都にいますか？'), 'Bạn sẽ ở Kyoto đến ngày 26 tháng sau phải không?');
  assert.equal(translate('今月の３日から大阪に住んでいます。'), 'Tôi sống ở Osaka từ ngày 3 tháng này.');
  for (const bad of ['先月の32日からここにいます。', '先月の十日間ここにいます。', '今月の2日からどこにいますか']) {
    assert.equal(translate(bad), '');
  }
});

test('shopping keeps garment, colour, demonstrative and verb across short replies', () => {
  assert.equal(translate('その緑の帽子も買いたいです。'), 'Tôi cũng muốn mua mũ màu xanh lá đó.');
  assert.equal(translate('あの白いのをかぶりたくないです。'), 'Tôi không muốn đội cái màu trắng kia.');
  assert.equal(translate('はい、どうぞコートを脱ぎますね。'), 'Vâng, xin mời. Tôi cởi áo khoác nhé.');
  assert.equal(translate('この赤いスカートを見たいです。'), 'Tôi muốn xem chân váy màu đỏ này.');
  assert.equal(translate('どうぞ、試着してください。'), 'Mời bạn mặc thử.');
  for (const line of ['このスカートを見たいですが', '彼の黒い帽子を見たいです', 'あの青いのも買いたいですか？']) {
    assert.equal(translate(line), '');
  }
});

test('household actions keep topic, negation, and interrogative intent', () => {
  assert.equal(translate('あなたは？'), 'Còn bạn thì sao?');
  assert.equal(translate('君は？'), 'Còn bạn thì sao?');
  assert.equal(translate('その窓も開けますか？'), 'Có cần mở cửa sổ đó nữa không?');
  assert.equal(translate('この箱を閉じてください。'), 'Xin hãy đóng hộp này.');
  assert.equal(translate('カーテンを開けないでください。'), 'Xin đừng mở rèm cửa.');
  assert.equal(translate('ドアをまだ閉めていません。'), 'Vẫn chưa đóng cửa.');
  assert.equal(translate('その扉はどうしますか？'), 'Còn cửa đó thì sao?');
  for (const ambiguous of ['君は', 'その窓を閉めてくださいませんか？', '開けるとはどういうことですか？']) {
    assert.equal(translate(ambiguous), '');
  }
});

test('a recent explicit topic is required to disambiguate the kana for door', () => {
  const context = ['扉を開けました。'];
  assert.equal(translate.inContext('このとを閉めてください。', context).text, 'この戸を閉めてください。');
  assert.equal(translate.inContext('とはどうしますか？', ['明日は雨ですね。']), undefined);
  assert.equal(translate.inContext('とはどういう意味ですか？', context), undefined);
  assert.equal(translate.inContext('窓とは違います。', context), undefined);
  assert.equal(translate.inContext('そのとは閉めてください。', []), undefined);
});

test('location, presence and putting something in a container preserve their roles', () => {
  assert.equal(translate('先週、傘はどこにありましたか？'), 'Tuần trước, ô đã ở đâu?');
  assert.equal(translate('来月も財布に入れますか？'), 'Tháng sau, cũng bỏ vào ví phải không?');
  assert.equal(translate('いいえ、鍵をその箱に入れます。'), 'Không, bỏ chìa khóa vào hộp đó.');
  assert.equal(translate('この本はあの部屋にありますか？'), 'Sách này ở trong căn phòng kia phải không?');
  assert.equal(translate('その箱に入れません。'), 'Không bỏ vào hộp đó.');
  assert.equal(translate('その学校に入れますか？'), '');
  assert.equal(translate('来週の月曜日にあります。'), '');
  assert.equal(translate('すみませんお手洗いはどこですわ？'), 'Xin lỗi, nhà vệ sinh ở đâu?');
});

test('contextual homophones need the matching prior question', () => {
  assert.equal(translate.inContext('はい、空いています。', ['その窓は開いていますか？']).text, 'はい、開いています。');
  assert.equal(translate.inContext('はい、空いています。', ['今晩は空いていますか？']), undefined);
  const order = 'その白いシャツを期待です。';
  assert.equal(translate.inContext(order, ['どのシャツを着ますか？']).text, 'その白いシャツを着たいです。');
  assert.equal(translate.inContext(order, []), undefined);
  assert.equal(translate.inContext('来年を期待です。', ['何を着ますか。']), undefined);
  assert.equal(translate('明日どの帽子をかぶりますか。'), 'Ngày mai bạn sẽ đội mũ nào?');
});

test('joined introductions, family, age and travel retain the complete utterance', () => {
  assert.equal(translate('初めまして。どうぞよろしくお願いいたします。'), 'Rất vui được gặp bạn. Mong bạn giúp đỡ.');
  assert.equal(translate('こんばんは、お入りください。'), 'Chào buổi tối. Mời bạn vào.');
  assert.equal(translate('はじめましてよろしくお願いしますが、もう時間です。'), '');
  assert.equal(translate('母の年は５１です。'), 'Mẹ 51 tuổi.');
  assert.equal(translate('父の歳は450です。'), '');
  assert.equal(translate('来年の春休みも姉の家に行きますか？'), 'Kỳ nghỉ xuân năm sau, bạn cũng đến nhà chị gái không?');
  assert.equal(translate('去年の冬休み、どこへ行きましたか？'), 'Kỳ nghỉ đông năm ngoái, bạn đã đi đâu?');
  assert.equal(translate('叔父の家に行きませんか？'), '');
});

test('month days do not become quantities, and wearing a hat differs from putting on clothes', () => {
  assert.equal(translate('来月の十三日です。'), 'Ngày 13 tháng sau.');
  assert.equal(translate('先月の４日ですか？'), 'Ngày 4 tháng trước phải không?');
  assert.equal(translate('花子さん、試験は今月ですか？'), '花子さん, kỳ thi là tháng này phải không?');
  assert.equal(translate('今月の32日です。'), '');
  assert.equal(translate('今月の五日間です。'), '');
  assert.equal(translate('あれも被ってください。'), 'Xin hãy đội cái kia nữa.');
  assert.equal(translate('これをかぶりません。'), 'Tôi không đội cái này.');
});
