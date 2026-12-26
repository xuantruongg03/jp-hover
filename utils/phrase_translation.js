// A deliberately small, fully local grammar for common learning situations.
// Match the entire utterance. Never display a translated prefix as a full line.
(() => {
  const times = new Map(Object.entries({
    昨日: 'hôm qua', 今日: 'hôm nay', 今朝: 'sáng nay', 今晩: 'tối nay', 今夜: 'tối nay',
    明日: 'ngày mai', 明後日: 'ngày kia', 毎日: 'mỗi ngày', 毎朝: 'mỗi sáng', 毎晩: 'mỗi tối',
    来週: 'tuần sau', 先週: 'tuần trước', 来年: 'năm sau', 今: 'bây giờ', いつ: 'khi nào'
  }));
  // A pause after a time expression or discourse marker often produces
  // a complete ASR fragment. Preserve its unfinished nature in Vietnamese.
  const leadIns = new Map(Object.entries({
    今までで: 'từ trước đến nay', これまでで: 'cho đến nay', 今までのところ: 'tính đến lúc này',
    これからは: 'từ giờ trở đi', その後は: 'sau đó', その前に: 'trước đó',
    例えば: 'ví dụ', たとえば: 'ví dụ', つまり: 'nói cách khác', 要するに: 'tóm lại',
    結論から言うと: 'nói ngắn gọn', 全部合わせて: 'tính tất cả', ひっくるめて: 'tính chung tất cả',
    引っ括めて: 'tính chung tất cả', 全部ひっくるめて: 'tính chung tất cả'
  }));
  const places = new Map(Object.entries({
    ここ: 'đây', そこ: 'đó', あそこ: 'đằng kia', どこ: 'đâu', 何処: 'đâu',
    うち: 'nhà', 家: 'nhà', 駅: 'nhà ga', 学校: 'trường', 会社: 'công ty', 大学: 'trường đại học',
    日本: 'Nhật Bản', ベトナム: 'Việt Nam', 東京: 'Tokyo', 大阪: 'Osaka', 京都: 'Kyoto',
    空港: 'sân bay', 図書館: 'thư viện', 病院: 'bệnh viện', スーパー: 'siêu thị',
    コンビニ: 'cửa hàng tiện lợi', ホテル: 'khách sạn', 公園: 'công viên', 店: 'cửa hàng'
  }));
  const objects = new Map(Object.entries({
    何: 'gì', なに: 'gì', これ: 'cái này', それ: 'cái đó', あれ: 'cái kia',
    水: 'nước', お水: 'nước', お茶: 'trà', コーヒー: 'cà phê', 牛乳: 'sữa', パン: 'bánh mì',
    朝御飯: 'bữa sáng', 昼御飯: 'bữa trưa', 晩御飯: 'bữa tối',
    鍵: 'chìa khóa', かぎ: 'chìa khóa', カギ: 'chìa khóa', かばん: 'túi xách', カバン: 'túi xách',
    鞄: 'túi xách', 袋: 'túi', 財布: 'ví', ポケット: 'túi', リュック: 'ba lô',
    冷蔵庫: 'tủ lạnh', 部屋: 'căn phòng', アパート: 'căn hộ', 靴箱: 'tủ giày', 階段: 'cầu thang',
    扉: 'cửa', 玄関: 'lối vào', 窓: 'cửa sổ', カーテン: 'rèm cửa', 引き出し: 'ngăn kéo',
    箱: 'hộp', 傘: 'ô', 入り口: 'lối vào', 入口: 'lối vào', お手洗い: 'nhà vệ sinh',
    机: 'bàn học', テーブル: 'bàn', ベッド: 'giường', 戸: 'cửa', ドア: 'cửa',
    スカート: 'chân váy', ズボン: 'quần dài', ワンピース: 'váy liền', 帽子: 'mũ', セーター: 'áo len',
    ジャケット: 'áo khoác', Tシャツ: 'áo thun', マフラー: 'khăn quàng cổ', 服: 'quần áo',
    シャツ: 'áo sơ mi', 上着: 'áo khoác ngoài', 靴下: 'tất', 靴: 'giày', コート: 'áo khoác',
    夏休み: 'kỳ nghỉ hè', 冬休み: 'kỳ nghỉ đông', 春休み: 'kỳ nghỉ xuân',
    誕生日: 'sinh nhật', 会議: 'cuộc họp', テスト: 'bài kiểm tra', 試験: 'kỳ thi',
    朝ごはん: 'bữa sáng', 昼ごはん: 'bữa trưa', 晩ごはん: 'bữa tối', 朝食: 'bữa sáng', 昼食: 'bữa trưa', 夕食: 'bữa tối',
    朝ご飯: 'bữa sáng', 昼ご飯: 'bữa trưa', 晩ご飯: 'bữa tối', ご飯: 'cơm', ごはん: 'cơm',
    卵: 'trứng', 玉子: 'trứng', 豆腐: 'đậu phụ', 卵豆腐: 'trứng hấp kiểu Nhật', 玉子豆腐: 'trứng hấp kiểu Nhật',
    サラダ: 'salad', ポテトサラダ: 'salad khoai tây', 漬物: 'dưa muối', お漬物: 'dưa muối',
    肉: 'thịt', 魚: 'cá', 野菜: 'rau', 果物: 'trái cây', タンパク質: 'chất đạm', たんぱく質: 'chất đạm',
    味噌汁: 'canh miso', みそ汁: 'canh miso', おにぎり: 'cơm nắm', 弁当: 'cơm hộp', お弁当: 'cơm hộp',
    生姜焼き: 'thịt xào gừng', しょうが焼き: 'thịt xào gừng', 唐揚げ: 'gà chiên', 焼き魚: 'cá nướng',
    寿司: 'sushi', お寿司: 'sushi', ラーメン: 'mì ramen', 本: 'sách', 映画: 'phim',
    新聞: 'báo', 音楽: 'nhạc', 写真: 'ảnh', 切符: 'vé', 日本語: 'tiếng Nhật', 英語: 'tiếng Anh',
    ベトナム語: 'tiếng Việt', 漢字: 'chữ Hán', ひらがな: 'hiragana', カタカナ: 'katakana'
  }));
  const experiences = new Map(Object.entries({
    旅行: 'chuyến đi', 試合: 'trận đấu', 授業: 'buổi học', 仕事: 'công việc',
    イベント: 'sự kiện', 思い出: 'kỷ niệm', 経験: 'trải nghiệm', 料理: 'món ăn'
  }));
  const adjectives = new Map(Object.entries({
    大き: 'to', 小さ: 'nhỏ', 新し: 'mới', 古: 'cũ', 悪: 'tệ', 速: 'nhanh', 遅: 'chậm',
    楽し: 'vui', 面白: 'thú vị', おもしろ: 'thú vị', 美味し: 'ngon', おいし: 'ngon',
    嬉し: 'vui mừng', 忙し: 'bận', 難し: 'khó', 優し: 'dịu dàng', 暑: 'nóng', 寒: 'lạnh',
    安: 'rẻ', かわい: 'dễ thương', 美し: 'đẹp', すご: 'tuyệt', 怖: 'đáng sợ', 悲し: 'buồn'
  }));
  const verbs = new Map(Object.entries({
    食べ: 'ăn', 飲み: 'uống', 買い: 'mua', 読み: 'đọc', 書き: 'viết', 見: 'xem',
    聞き: 'nghe', 撮り: 'chụp', 勉強し: 'học', 練習し: 'luyện tập', 話し: 'nói',
    行き: 'đi', いき: 'đi', 帰り: 'về', 来: 'đến'
  }));
  const forms = new Map(Object.entries({
    ます: '', ました: 'đã ', ません: 'không ', ませんでした: 'đã không ',
    たいです: 'muốn ', たくないです: 'không muốn ', ましょう: 'chúng ta hãy '
  }));
  const ongoing = new Map(Object.entries({
    食べて: 'ăn', 飲んで: 'uống', 買って: 'mua', 読んで: 'đọc', 書いて: 'viết', 見て: 'xem',
    聞いて: 'nghe', 勉強して: 'học', 練習して: 'luyện tập', 話して: 'nói'
  }));
  const fixed = new Map(Object.entries({
    失礼します: 'Xin phép.', 初めまして: 'Rất vui được gặp bạn.', はじめまして: 'Rất vui được gặp bạn.',
    今何時ですか: 'Bây giờ là mấy giờ?', 何時ですか: 'Mấy giờ rồi?', 元気ですか: 'Bạn khỏe không?',
    どういう意味: 'Nghĩa là gì?', どういう意味ですか: 'Nghĩa là gì?', どうして: 'Tại sao?',
    いくらですか: 'Bao nhiêu tiền?', これはいくらですか: 'Cái này bao nhiêu tiền?',
    どうぞ: 'Xin mời.', じゃあ: 'Vậy thì…', また明日: 'Hẹn mai gặp lại.',
    もう一度言ってください: 'Xin hãy nói lại một lần nữa.', ゆっくり話してください: 'Xin hãy nói chậm lại.',
    そうですか: 'Vậy à?', いいですね: 'Hay quá nhỉ.', そうですね: 'Đúng vậy.', お願いします: 'Nhờ bạn nhé.',
    いい天気ですね: 'Thời tiết đẹp nhỉ.', いい天気です: 'Thời tiết đẹp.'
  }));

  function sentence(text, question) {
    return text[0].toUpperCase() + text.slice(1) + (question ? '?' : '.');
  }

  // Unambiguous clock readings only. Reject incomplete counters, ranges
  // and continuations so a time never replaces the rest of an utterance.
  const hours = new Map();
  const digits = '零一二三四五六七八九';
  for (let n = 0; n < 24; ++n) {
    const tens = n >= 20 ? '二十' : n >= 10 ? '十' : '';
    hours.set(tens + (n && n % 10 === 0 ? '' : digits[n % 10]), n);
    hours.set(String(n), n);
  }
  function clockPhrase(phrase, question) {
    const match = /^(午前|午後|朝|夜)?([のはが]、?)?([零一二三四五六七八九十\d]{1,3})(?:時|じ)(半)?(ごろ|頃|くらい|ぐらい)?(ですか|です|に)?$/u.exec(phrase);
    if (!match || !hours.has(match[3])) return '';
    const [, period, particle, number, half, approximate, ending] = match;
    const hour = hours.get(number);
    if ((period && (hour === 0 || hour >= 12)) || (!period && particle) ||
        (!period && !half && !approximate && !ending && !question)) return '';
    const suffix = { 午前: ' sáng', 午後: hour >= 6 ? ' tối' : ' chiều', 朝: ' sáng', 夜: ' tối' };
    const label = (approximate ? 'khoảng ' : ending === 'に' ? 'lúc ' : '') +
      hour + ' giờ' + (half ? ' rưỡi' : '') + (suffix[period] || '');
    return sentence(label, question || ending === 'ですか');
  }

  // Speech recognition can include a listener's short response in a cue.
  // Only translate it if the entire remaining utterance is understood.
  function withResponses(phrase, question) {
    const greeting = /^(こんにちは|こんばんは|おはようございます|初めまして|はじめまして)[、。]?(?:どうぞ、?)?(どうぞ|いらっしゃいませ|お元気ですか|入ってください|お入りください|よろしく(?:お願い(?:します|いたします))?)$/u.exec(phrase);
    if (greeting) {
      const hello = { こんにちは: 'Xin chào.', こんばんは: 'Chào buổi tối.', おはようございます: 'Chào buổi sáng.',
        初めまして: 'Rất vui được gặp bạn.', はじめまして: 'Rất vui được gặp bạn.' };
      const tail = { どうぞ: 'Xin mời.', いらっしゃいませ: 'Xin chào quý khách.', お元気ですか: 'Bạn có khỏe không?' };
      const rest = tail[greeting[2]] || (greeting[2].startsWith('よろしく') ? 'Mong bạn giúp đỡ.' : 'Mời bạn vào.');
      return hello[greeting[1]] + ' ' + rest;
    }
    const response = { いいえ: 'Không', はい: 'Vâng', うん: 'Ừ', えと: 'Ừm', えっと: 'Ừm', ええ: 'Vâng' };
    const leading = /^(はい|いいえ|うん|えっ?と|ええ)[、。]/u.exec(phrase);
    const trailing = /。(はい|うん|ええ)$/u.exec(phrase);
    if (!leading && !trailing) return '';
    const middle = phrase.slice(leading?.[0].length || 0, trailing?.index);
    const meaning = conversation(middle, question) || fixed.get(middle);
    if (!meaning) return '';
    const start = leading ? response[leading[1]] + ', ' + meaning[0].toLowerCase() + meaning.slice(1) : meaning;
    return start + (trailing ? ' ' + response[trailing[1]] + '.' : '');
  }

  // Recognize complete noun lists, including continuations and short
  // acknowledgements between items. Never silently drop an unknown item.
  const shops = new Map(Object.entries({
    コンビニ: 'cửa hàng tiện lợi', スーパー: 'siêu thị', 駅: 'nhà ga', パン屋: 'tiệm bánh',
    ホットモット: 'Hotto Motto', ほっともっと: 'Hotto Motto', セブンイレブン: '7-Eleven', ローソン: 'Lawson'
  }));
  function itemName(noun) {
    if (/^(何|なに|これ|それ|あれ)$/u.test(noun)) return '';
    const bento = /^(生姜焼き|しょうが焼き|唐揚げ|焼き魚)弁当$/u.exec(noun);
    return bento ? 'cơm hộp ' + objects.get(bento[1]) : objects.get(noun);
  }

  function itemPhrase(phrase, question) {
    const purchase = /^(?:(.+?)(の|で)(?:はい、|えっと、|、)?)?(.+?)を(買って|買った|買いました|買います)$/u.exec(phrase);
    if (purchase && !question) {
      const [, shop, particle, noun, verb] = purchase;
      const item = itemName(noun);
      if (!item || (shop && !shops.has(shop))) return '';
      const place = shop ? (particle === 'で' ? ' ở ' : ' của ') + shops.get(shop) : '';
      const action = verb === '買って' || verb === '買います' ? 'Mua ' : 'Đã mua ';
      return action + item + place + (verb === '買って' ? '…' : '.');
    }
    if (!phrase.includes('と')) return '';
    const suffix = /(が入ったものなんですけど|が入っています|が入っている|をください|です|と)$/u.exec(phrase)?.[1];
    const list = suffix ? phrase.slice(0, -suffix.length) : phrase;
    const items = list.split(/と、?(?:はい、?)?(?:えー?っと、?)?(?:あと、?)?/u).map(itemName);
    if (items.length < 2 || !items.every(Boolean)) return '';
    const last = items.pop();
    const names = items.join(', ') + ' và ' + last;
    if (suffix === 'と') return question ? '' : sentence(names, false).slice(0, -1) + '…';
    const prefix = suffix?.startsWith('が') ? 'bên trong có ' : suffix === 'をください' ? 'cho tôi ' : '';
    return sentence(prefix + names, question);
  }

  // A pause mid-list or after a topic marker is common in spontaneous
  // speech. Keep its continuation visible, without guessing the next verb.
  function fragment(phrase, question) {
    const topic = /^(?:(私|僕|わたし|ぼく|あなた)は、?)?(朝|昼|夜|朝食|昼食|夕食|朝ご飯|昼ご飯|晩ご飯)は(?:、?えっ?と)?$/u.exec(phrase);
    if (topic) {
      const who = !topic[1] ? '' : topic[1] === 'あなた' ? 'bạn' : 'tôi';
      const time = { 朝: 'Buổi sáng', 昼: 'Buổi trưa', 夜: 'Buổi tối' }[topic[2]];
      let label = time || sentence(objects.get(topic[2]), false).slice(0, -1);
      if (who) label += time ? (question ? ' của ' : ' thì ') + who : ' của ' + who;
      return label + (question ? ' thì sao?' : '…');
    }
    if (question) return '';
    const list = /^(?:(?:えっ?と|こう)、)?(.+?)と$/u.exec(phrase);
    if (list && itemName(list[1])) return sentence(itemName(list[1]) + ' và', false).slice(0, -1) + '…';
    const together = /^(?:(これ|それ|あれ)と、?)?(.+?)(?:を|と)?一緒に$/u.exec(phrase);
    if (together && itemName(together[2])) {
      const first = together[1] ? objects.get(together[1]) + ' cùng với ' : 'cùng với ';
      return sentence(first + itemName(together[2]), false).slice(0, -1) + '…';
    }
    const meals = /^(?:(?:そう)?で、?すね、?)?([一二三四五六七八九1-9])食$/u.exec(phrase);
    if (meals) return (phrase.startsWith('そう') ? 'Đúng vậy, ' : '') + hours.get(meals[1]) + ' bữa.';
    return '';
  }

  function spokenVerb(phrase, question) {
    const returned = /^(食べて|飲んで|買って|読んで|見て|聞いて)(?:きた|来た|きました|来ました)(か|よ|ね)?$/u.exec(phrase);
    if (returned) {
      const ask = question || returned[2] === 'か';
      return sentence((ask ? 'bạn ' : '') + 'đã ' + ongoing.get(returned[1]) +
        (ask ? ' rồi à' : returned[2] === 'ね' ? ' rồi nhỉ' : ' rồi'), ask);
    }
    // Distinguish the activity at a place from the place itself.
    const event = /^(?:(うん|はい)、?)?(ここ|そこ|あそこ|学校|会社|日本|東京|大阪|京都)で(やった|した|見た|食べた|買った)(これ|それ|あれ|こと|もの|の)が(?:一番|1番)(.+?)かった(?:です)?$/u.exec(phrase);
    if (event && adjectives.has(event[5])) {
      const verb = { やった: 'làm', した: 'làm', 見た: 'xem', 食べた: 'ăn', 買った: 'mua' }[event[3]];
      const noun = /^(やった|した)$/u.test(event[3]) ? 'việc' : event[3] === '食べた' ? 'món' : 'thứ';
      const which = { これ: ' này', それ: ' đó', あれ: ' kia' }[event[4]] || '';
      const yes = event[1] === 'うん' ? 'ừ, ' : event[1] ? 'vâng, ' : '';
      const description = verb === 'làm' && which ? verb + ' ' + noun + which : noun + which + ' đã ' + verb;
      return sentence(yes + description + ' ở ' + places.get(event[2]) +
        ' là ' + adjectives.get(event[5]) + ' nhất', question);
    }
    const relief = /^(?:あ{1,3}、?)?(ここ|そこ|あそこ|日本|東京|大阪|京都)(?:は|に)(行って|来て|戻って)(?:よかった|良かった)(?:なあ?)?(と思ったり|と思いました|です)?(、?あとは)?$/u.exec(phrase);
    if (relief && !question) {
      const action = relief[2] === '戻って' ? 'quay lại' : 'đến';
      const text = 'Tôi thấy mừng vì đã ' + action + ' ' + places.get(relief[1]);
      return text + (relief[4] ? ', rồi còn…' : relief[3] === 'と思ったり' ? '…' : '.');
    }
    return '';
  }

  // Keep the age and gender distinctions that a free translation can lose.
  // Don't infer a possessor for unmarked family terms.
  const people = new Map(Object.entries({
    父: 'bố', お父さん: 'bố', 母: 'mẹ', お母さん: 'mẹ', 両親: 'bố mẹ',
    兄: 'anh trai', お兄さん: 'anh trai', 姉: 'chị gái', お姉さん: 'chị gái',
    弟: 'em trai', 弟さん: 'em trai', 妹: 'em gái', 妹さん: 'em gái', 兄弟: 'anh chị em',
    祖父: 'ông', 祖母: 'bà', 夫: 'chồng', 妻: 'vợ', 息子: 'con trai', 娘: 'con gái',
    子供: 'con', 子ども: 'con', 家族: 'gia đình', 友達: 'bạn', 友だち: 'bạn',
    先生: 'giáo viên', 学生: 'học sinh', 留学生: 'du học sinh', 医者: 'bác sĩ', 会社員: 'nhân viên công ty'
  }));
  const owners = { 私: 'tôi', わたし: 'tôi', 僕: 'tôi', うち: 'tôi', あなた: 'bạn', 彼: 'anh ấy', 彼女: 'cô ấy' };
  const demonstrative = { この: 'này', その: 'đó', あの: 'kia' };
  function person(text) {
    const marked = /^(この|その|あの)(男の人|女の人|人|方|子|先生|学生)$/u.exec(text);
    if (marked) {
      const noun = { 男の人: 'người đàn ông', 女の人: 'người phụ nữ', 人: 'người', 方: 'vị', 子: 'đứa trẻ' };
      return (noun[marked[2]] || people.get(marked[2])) + ' ' + demonstrative[marked[1]];
    }
    const owned = /^(私|わたし|僕|うち|あなた|彼|彼女)の(.+)$/u.exec(text);
    if (owned && people.has(owned[2])) return people.get(owned[2]) + ' của ' + owners[owned[1]];
    return people.get(text);
  }

  function introductions(text, question) {
    const existence = /^(.+?)(が|も)(います|いません|いる)(か)?$/u.exec(text);
    if (existence) {
      const names = existence[1].split(/と、?/u).map(person);
      if (!names.length || names.length > 4 || !names.every(Boolean)) return '';
      const also = existence[2] === 'も' ? 'cũng ' : '';
      const ask = question || !!existence[4];
      if (ask && existence[3] === 'いません') return '';
      const last = names.pop();
      const who = (names.length ? names.join(', ') + ' và ' : '') + last;
      return sentence(also + (existence[3] === 'いません' ? 'không có ' : 'có ') + who + (ask ? ' không' : ''), ask);
    }
    const role = /^(?:(.+?)は)?(.+?)(です|ではありません|じゃありません|でした)(か|ね)?$/u.exec(text);
    if (!role) return '';
    const [, subject, value, verb, ending] = role;
    const label = { これ: 'đây', それ: 'đó', あれ: 'kia', こちら: 'đây', そちら: 'đó', あちら: 'kia' };
    const noun = subject && (person(subject) || owners[subject] || label[subject]);
    if (subject && !noun) return '';
    const who = /^(どなた|誰|だれ)$/u.test(value);
    const target = who ? 'ai' : person(value);
    if (!target) return '';
    const negative = verb.endsWith('ません');
    const ask = question || ending === 'か';
    if ((negative && (ask || who)) || (who && ending === 'ね')) return '';
    const copula = negative ? 'không phải là ' : verb === 'でした' ? 'đã là ' : '';
    const start = noun ? noun + ' ' : '';
    const part = copula || (noun ? 'là ' : '');
    return sentence(start + part + target + (ending === 'ね' ? ' nhỉ' : ask && !who ? ' à' : ''), ask || who);
  }

  function reportedSpeech(text, question) {
    const repeat = /^(もう一度|もう一回)(聞き|見|読み)(ますか|ましょうか|たいですか|たいです|ます)$/u.exec(text);
    if (repeat) {
      const verb = repeat[2] === '聞き' ? 'nghe' : verbs.get(repeat[2]);
      if (repeat[3] === 'ましょうか') return 'Chúng ta ' + verb + ' lại một lần nữa nhé?';
      const ask = question || repeat[3].endsWith('か');
      return sentence((ask ? 'bạn ' : 'tôi ') + (repeat[3].startsWith('たい') ? 'muốn ' : '') +
        verb + ' lại một lần nữa' + (ask ? ' không' : ''), ask);
    }
    const ask = /^(今|さっき|昨日)?、?何(?:を|て|と)?言いましたか$/u.exec(text);
    if (ask) return sentence((!ask[1] ? '' : ask[1] === '昨日' ? 'hôm qua ' : 'vừa rồi ') + 'bạn nói gì', true);
    const speaker = /^(.+?)が言いました(か)?$/u.exec(text);
    if (!speaker) return '';
    const who = /^(誰|だれ|どなた)$/u.test(speaker[1]);
    const subject = who ? 'ai' : person(speaker[1]) || owners[speaker[1]];
    if (!subject) return '';
    const query = question || !!speaker[2];
    return sentence(subject + ' đã nói vậy' + (query && !who ? ' à' : ''), query || who);
  }

  // A nominalized adjective (e.g. 赤いの) refers to a choice. Match the
  // entire predicate and particle to keep contrast, negation and questions.
  const properties = new Map([...adjectives, ['赤','đỏ'], ['青','xanh'], ['白','trắng'],
    ['黒','đen'], ['高','đắt'], ['長','dài'], ['短','ngắn'], ['重','nặng'], ['軽','nhẹ']]);
  function choices(text, question) {
    const preference = /^(どれ|どちら|どっち|(.+?)いの)が(いい|良い)(です)?(か)?$/u.exec(text);
    if (preference) {
      if (!preference[2]) return 'Cái nào thì tốt hơn?';
      if (properties.has(preference[2])) {
        const ask = question || preference[5];
        return sentence((ask ? 'bạn thích cái ' : 'tôi thích cái ') + properties.get(preference[2]) + (ask ? ' à' : ' hơn'), !!ask);
      }
    }
    const match = /^(この|その|あの)?(.+?)いの(を|は|が|も)(.+)$/u.exec(text);
    if (!match || !properties.has(match[2])) return '';
    const [, which, stem, particle, predicate] = match;
    const item = 'cái ' + properties.get(stem) + (which ? ' ' + demonstrative[which] : '');
    const action = /^(見|買い|読み|食べ|飲み)(ます|ました|たいです)(か)?$/u.exec(predicate);
    if (action && particle === 'を') {
      const ask = question || action[3];
      const verb = verbs.get(action[1]);
      const tense = action[2] === 'たいです' ? 'muốn ' : action[2] === 'ました' && !ask ? 'đã ' : '';
      const end = ask ? (action[2] === 'ました' ? ' chưa' : ' không') : '';
      return sentence((ask ? 'bạn ' : '') + tense + verb + ' ' + item + end, !!ask);
    }
    if (particle === 'を') return '';
    const also = particle === 'も' ? 'cũng ' : '';
    const like = /^(好き|嫌い)(です)?(か)?$/u.exec(predicate);
    if (like) {
      const ask = question || like[3];
      return sentence((ask ? 'bạn ' : 'tôi ') + also + (like[1] === '好き' ? 'thích ' : 'ghét ') +
        item + (ask ? ' không' : ''), !!ask);
    }
    const adj = /^(.*?)(い|くない|くありません)(?:です)?(か|ね)?$/u.exec(predicate);
    if (!adj || !properties.has(adj[1])) return '';
    const ask = question || adj[3] === 'か';
    return sentence(item + ' ' + also + (adj[2] === 'い' ? '' : 'không ') + properties.get(adj[1]) +
      (ask ? ' à' : adj[3] === 'ね' ? ' nhỉ' : ''), !!ask);
  }

  // Only use a dictionary noun when it has a single short gloss and the
  // complete predicate is covered. Unknown modifiers go to the full model.
  function namedItem(text) {
    const parts = /^(この|その|あの)?([ぁ-ヿ一-龯ー]{1,12})$/u.exec(text);
    if (!parts) return '';
    const [, which, key] = parts;
    if (/^(何|なに|これ|それ|あれ|ここ|そこ|あそこ|どこ|何処)$/u.test(key)) return '';
    const dictionary = typeof JP_DICTIONARY !== 'undefined' ? JP_DICTIONARY : globalThis.JP_DICTIONARY_EXPANDED;
    const entry = dictionary?.[key];
    const meaning = entry?.pos === 'n' && entry.m?.replace(/ \([^()]*\)$/u, '');
    const gloss = meaning && /^[\p{L} ]{1,30}$/u.test(meaning)
      ? meaning[0].toLowerCase() + meaning.slice(1) : '';
    const noun = objects.get(key) || places.get(key) || experiences.get(key) || gloss;
    return noun ? noun + (which ? ' ' + demonstrative[which] : '') : '';
  }

  function describeItem(text, question) {
    const list = /^(.+?)で、?どれが(一番|1番)?(好き|嫌い)ですか$/u.exec(text);
    if (list) {
      const items = list[1].split(/と、?/u).map(namedItem);
      if (items.length >= 2 && items.length <= 6 && items.every(Boolean)) {
        const last = items.pop();
        const verb = list[3] === '好き' ? 'thích' : 'ghét';
        const category = [...items, last].every(item => item.startsWith('mùa ')) ? 'mùa nào' : 'gì';
        return sentence('trong số ' + items.join(', ') + ' và ' + last + ', bạn ' + verb + ' ' + category + ' nhất', true);
      }
    }
    const compare = /^(.+?)と、?(.+?)、?(どちら|どっち)が(好き|嫌い)(?:です)?か$/u.exec(text);
    if (compare) {
      const a = namedItem(compare[1]), b = namedItem(compare[2]);
      if (a && b) return sentence('bạn ' + (compare[4] === '好き' ? 'thích ' : 'ghét ') + a + ' hay ' + b + ' hơn', true);
    }
    const like = /^(?:(私|わたし|僕)は、?)?(.+?)(が|も|は)(少し|とても)?(好き|嫌い)です(か)?$/u.exec(text);
    if (like) {
      const noun = namedItem(like[2]);
      const ask = question || !!like[6];
      if (!noun || (like[1] && ask)) return '';
      const verb = like[5] === '好き' ? 'thích ' : 'ghét ';
      const degree = like[4] === '少し' ? 'hơi ' : like[4] ? 'rất ' : '';
      return sentence((ask ? 'bạn ' : 'tôi ') + (like[3] === 'も' ? 'cũng ' : '') +
        degree + verb + noun + (ask ? ' không' : ''), ask);
    }
    // An attributive adjective precedes the noun. Preserve an optional
    // greeting and addressee when ASR combines them with the description.
    const description = /^(?:(こんにちは|こんばんは|おはようございます)[、。](?:([ぁ-ヿ一-龯]{1,8})さん[、。])?)?(.+?)い(.+)です(ね|か)?$/u.exec(text);
    if (description && adjectives.has(description[3])) {
      const item = namedItem(description[4]);
      if (item) {
        const greeting = { こんにちは: 'Xin chào', こんばんは: 'Chào buổi tối', おはようございます: 'Chào buổi sáng' };
        const intro = description[1] ? greeting[description[1]] + (description[2] ? ' ' + description[2] + 'さん' : '') + '. ' : '';
        const ask = question || description[5] === 'か';
        const tail = ask ? ' à' : description[5] === 'ね' ? ' nhỉ' : '';
        return intro + sentence(item + ' ' + adjectives.get(description[3]) + tail, ask);
      }
    }
    const topic = /^(.+?)は、?(.+)です(か|ね)?$/u.exec(text);
    if (!topic) return '';
    const noun = namedItem(topic[1]);
    if (!noun) return '';
    const ask = question || topic[3] === 'か';
    const predicate = topic[2];
    if (predicate === '何時' && ask) return sentence(noun + ' lúc mấy giờ', true);
    if (predicate === 'どこ' && ask) return sentence(noun + ' ở đâu', true);
    const position = /^(.+?)の(隣|前|中|後ろ|下|上|右|左)$/u.exec(predicate);
    const prep = { 隣: 'bên cạnh', 前: 'trước', 中: 'trong', 後ろ: 'sau', 下: 'dưới', 上: 'trên', 右: 'bên phải', 左: 'bên trái' };
    const place = position && namedItem(position[1]);
    const loc = place ? prep[position[2]] + ' ' + place : /^(ここ|そこ|あそこ)$/u.test(predicate) && places.get(predicate);
    const tail = ask ? ' à' : topic[3] === 'ね' ? ' nhỉ' : '';
    if (loc) return sentence(noun + ' ở ' + loc + tail, ask);
    const adj = /^(.+?)(い|くない)$/u.exec(predicate);
    if (!adj || !adjectives.has(adj[1])) return '';
    const value = adjectives.get(adj[1]);
    if (ask && adj[2] === 'い') return sentence(noun + ' có ' + value + ' không', true);
    return sentence(noun + ' ' + (adj[2] === 'くない' ? 'không ' : '') + value + tail, ask);
  }

  // Keep the garment, colour and verb together. Japanese distinguishes
  // wearing hats (かぶる), shoes/trousers (履く) and tops (着る).
  const colors = { 赤い: 'đỏ', 白い: 'trắng', 青い: 'xanh', 黒い: 'đen', 黄色い: 'vàng',
    茶色い: 'nâu', 緑の: 'xanh lá', 紫の: 'tím', ピンクの: 'hồng' };
  function clothing(text, question) {
    const which = /^(?:(今日|明日|今晩|今夜|昨日)、?)?どの(コート|シャツ|上着|服|ジャケット|セーター|Tシャツ|ワンピース|帽子|靴|靴下|ズボン|スカート)を(着|かぶり|履き|買い|見)(ます|ました|たいです)か$/u.exec(text);
    if (which) {
      const [, time, item, stem, form] = which;
      const wear = { 着: 'mặc', かぶり: 'đội', 履き: /靴/u.test(item) ? 'mang' : 'mặc', 買い: 'mua', 見: 'xem' };
      return sentence((time ? times.get(time) + ' ' : '') + 'bạn ' +
        (form === 'ました' ? 'đã ' : form === 'たいです' ? 'muốn ' : 'sẽ ') + wear[stem] + ' ' + objects.get(item) + ' nào', true);
    }
    if (question) return '';
    const suggest = /^(では|じゃあ)?、?(赤い|青い|黒い|白い|黄色い|茶色い|緑の|紫の|ピンクの)(.+?)(も|が)いいで、?す(よ|ね)?$/u.exec(text);
    if (suggest && objects.has(suggest[3])) {
      const [, intro, tone, item, particle, end] = suggest;
      return sentence((intro ? 'vậy thì ' : '') + objects.get(item) + ' màu ' + colors[tone] +
        (particle === 'も' ? ' cũng ổn' : ' là hợp') + (end === 'ね' ? ' nhỉ' : ''), false);
    }
    const wear = /^(?:(これ|それ|あれ)(も|を))?(かぶ|被)(ってください|ります|りました|りません|りたいです)$/u.exec(text);
    if (wear) {
      const [, item, particle, , form] = wear;
      const target = item ? ' ' + objects.get(item) : '';
      if (form === 'ってください') return 'Xin hãy đội' + target + (particle === 'も' ? ' nữa' : '') + '.';
      const marker = { ります: 'sẽ ', りました: 'đã ', りません: 'không ', りたいです: 'muốn ' };
      return 'Tôi ' + (particle === 'も' ? 'cũng ' : '') + marker[form] + 'đội' + target + '.';
    }
    const request = /^(どうぞ、?)?(かぶって|被って|着て|脱いで|試着して)ください$/u.exec(text);
    if (request) {
      const verb = { かぶって: 'đội', 被って: 'đội', 着て: 'mặc vào', 脱いで: 'cởi ra', 試着して: 'mặc thử' };
      return (request[1] ? 'Mời bạn ' : 'Xin hãy ') + verb[request[2]] + '.';
    }
    const order = /^(そうですか[?。、]?|どうぞ[。、]?)?(?:あの、|あの(?=この|その))?(この|その|あの)?(赤い|白い|青い|黒い|黄色い|茶色い|緑の|紫の|ピンクの)?(の|スカート|ズボン|ワンピース|帽子|セーター|ジャケット|Tシャツ|シャツ|コート|上着|靴下|靴|マフラー|服)(を|も)、?(見|買い|着|かぶり|被り|履き|脱ぎ|試着し)(たいです|たくないです|ます|ました)(ね)?$/u.exec(text);
    if (!order) return '';
    const [, intro, pointer, color, item, particle, stem, form, soft] = order;
    if (item === 'の' && (!color || color.endsWith('の'))) return '';
    const verbs = { 見: 'xem', 買い: 'mua', 着: 'mặc', かぶり: 'đội', 被り: 'đội',
      履き: item === 'ズボン' ? 'mặc' : 'mang', 脱ぎ: 'cởi', 試着し: 'mặc thử' };
    const noun = (item === 'の' ? 'cái' : objects.get(item)) + (color ? ' màu ' + colors[color] : '') +
      (pointer ? ' ' + demonstrative[pointer] : '');
    const lead = !intro ? '' : intro.startsWith('どうぞ') ? 'Xin mời. ' : 'Vậy à? ';
    return lead + 'Tôi ' + (particle === 'も' ? 'cũng ' : '') + forms.get(form) +
      verbs[stem] + ' ' + noun + (soft ? ' nhé.' : '.');
  }

  function schedule(text, question) {
    // Preserve a direct address and distinguish a day of the month from
    // a duration. Do not treat 日間, ranges or fragments as calendar dates.
    const period = /^(?:([ぁ-ヿ一-龯]{1,12})さん、)?(?:(.+?)は)?(先月|今月|来月)(?:の([一二三四五六七八九十\d]{1,3})日)?です(か|ね)?$/u.exec(text);
    if (period) {
      const [, name, topic, month, digits, ending] = period;
      const event = topic && namedItem(topic);
      if (topic && !event) return '';
      const day = digits && calendarDays.get(digits);
      if (digits && !(day >= 1 && day <= 31)) return '';
      const ask = question || ending === 'か';
      const when = (day ? 'ngày ' + day + ' ' : '') + periods[month];
      return sentence((name ? name + 'さん, ' : '') + (event ? event + ' là ' : '') + when +
        (ask ? ' phải không' : ending === 'ね' ? ' nhỉ' : ''), ask);
    }
    // Relative months are not month numbers. Require a known place and
    // an explicit predicate. Never infer a day from a duration.
    const stay = /^(?:私は)?(先月|今月|来月)の([一二三四五六七八九十\d]{1,3})日(から|まで)、?(.+?)に(います|いました|住んでいます)(か)?$/u.exec(text);
    if (stay) {
      const [, month, number, particle, where, predicate, ka] = stay;
      const day = calendarDays.get(number);
      if (!(day > 0 && day <= 31) || !places.has(where) || /^(どこ|何処)$/u.test(where)) return '';
      const ask = question || !!ka;
      const past = predicate === 'いました' || (month === '先月' && particle === 'から');
      const verb = predicate === '住んでいます' ? 'sống ở' : 'ở';
      const time = { 先月: 'tháng trước', 今月: 'tháng này', 来月: 'tháng sau' };
      return sentence((ask ? 'bạn ' : 'tôi ') + (past ? 'đã ' : month === '来月' ? 'sẽ ' : '') +
        verb + ' ' + places.get(where) + (particle === 'から' ? ' từ' : ' đến') +
        ' ngày ' + day + ' ' + time[month] + (ask ? ' phải không' : ''), ask);
    }
    // Reuse the kanji digit table without allowing impossible calendar days.
    const date = /^(?:私は)?([一二三四五六七八九十\d]{1,3})月([一二三四五六七八九十\d]{1,3})日です(か)?$/u.exec(text);
    if (date) {
      const month = hours.get(date[1]);
      const day = calendarDays.get(date[2]);
      if (!(month >= 1 && month <= 12 && day >= 1 && day <= [0,31,29,31,30,31,30,31,31,30,31,30,31][month])) return '';
      return sentence((text.startsWith('私は') ? 'của tôi là ' : '') + 'ngày ' + day + ' tháng ' + month, question || !!date[3]);
    }
    // 何日から asks for the start date. 何日間 asks for a duration.
    // Retain a name as written rather than guessing its pronunciation.
    const ask = /^(?:([ぁ-ヿ一-龯]{1,8})さん、)?(?:(今年|去年|来年|私|あなた)の)?(.+?)は(何月何日|何曜日|何日から|何日まで|何日間)ですか$/u.exec(text);
    if (ask) {
      const event = namedItem(ask[3]);
      const suffix = { 今年: ' năm nay', 去年: ' năm ngoái', 来年: ' năm sau', 私: ' của tôi', あなた: ' của bạn' };
      const query = { 何月何日: 'là ngày mấy tháng mấy', 何曜日: 'là thứ mấy',
        何日から: 'bắt đầu từ ngày mấy', 何日まで: 'kéo dài đến ngày mấy', 何日間: 'kéo dài mấy ngày' };
      const name = ask[1] ? ask[1] + 'さん, ' : '';
      if (event) return sentence(name + event + (suffix[ask[2]] || '') + ' ' + query[ask[4]], true);
    }
    const change = /^(.+?)が(始まり|終わり)(ました|ます)(か)?$/u.exec(text);
    if (!change) return '';
    const event = namedItem(change[1]);
    if (!event) return '';
    const action = change[2] === '始まり' ? 'bắt đầu' : 'kết thúc';
    const past = change[3] === 'ました';
    const query = question || !!change[4];
    return sentence(event + (past && !query ? ' đã ' : ' ') + action + (query ? past ? ' chưa' : ' à' : ''), query);
  }
  const calendarDays = new Map(hours);
  for (let day = 24; day <= 31; day++) {
    calendarDays.set(String(day), day);
    calendarDays.set(day < 30 ? '二十' + digits[day % 10] : day === 30 ? '三十' : '三十一', day);
  }

  // Locative に with ある (be located) and 入れる (put inside) has
  // different argument roles. Limit the latter to physical containers.
  const periods = { 昨日: 'hôm qua', 今日: 'hôm nay', 明日: 'ngày mai', 先月: 'tháng trước',
    今月: 'tháng này', 来月: 'tháng sau', 去年: 'năm ngoái', 今年: 'năm nay', 来年: 'năm sau',
    先週: 'tuần trước', 今週: 'tuần này', 来週: 'tuần sau', 一昨年: 'năm kia', おととし: 'năm kia' };
  function locationAction(text, question) {
    const since = /^(?:(.+?)は)?(先月|今月|来月|去年|今年|来年|一昨年|おととし|先週|今週|来週)からです(か)?$/u.exec(text);
    if (since) {
      const place = since[1] ? namedItem(since[1]) : '';
      if (since[1] && !place) return '';
      const ask = question || !!since[3];
      const home = /(?:アパート|部屋|家)$/u.test(since[1] || '');
      return sentence((home ? 'ở ' : '') + (place ? place + ' ' : '') +
        'từ ' + periods[since[2]] + (ask ? ' phải không' : ''), ask);
    }
    const expr = /^(?:(昨日|今日|明日|先月|今月|来月|去年|今年|来年|先週|今週|来週)(は|も)?、?)?(?:(.+?)(は|を|も)、?)?(.+?)に(あります|ありました|ありません|入れます|入れました|入れません)(か)?$/u.exec(text);
    if (!expr) return '';
    const [, period, emphasis, topic, particle, where, predicate, ka] = expr;
    const put = predicate.startsWith('入れ');
    const wh = /^(どこ|何処)$/u.test(where);
    if (put && !wh && !/^(この|その|あの)?(かばん|カバン|鞄|袋|箱|財布|ポケット|リュック|引き出し|冷蔵庫|靴箱)$/u.test(where)) return '';
    if (!put && !wh && !/^(?:この|その|あの)?(?:かばん|カバン|鞄|袋|箱|財布|ポケット|リュック|引き出し|冷蔵庫|靴箱|部屋|アパート|家|店|会社|学校|ホテル|駅)$/u.test(where)) return '';
    if (particle === 'を' && !put) return '';
    const noun = topic ? namedItem(topic) : '';
    const place = wh ? 'đâu' : namedItem(where);
    if (!place || (topic && !noun)) return '';
    const negative = predicate.endsWith('ません');
    const ask = question || !!ka || wh;
    if (negative && ask) return '';
    const prefix = (period ? periods[period] + ', ' : '') + (emphasis === 'も' || particle === 'も' ? 'cũng ' : '');
    const tense = negative ? 'không ' : predicate.endsWith('ました') ? 'đã ' : '';
    const action = put ? tense + 'bỏ ' + (noun ? noun + ' ' : '') + 'vào ' + place :
      (noun ? noun + ' ' : '') + tense + 'ở ' + (wh ? '' : 'trong ') + place;
    return sentence(prefix + action + (ask && !wh ? ' phải không' : ''), ask);
  }

  function travel(text, question) {
    // A time expression may attach to a complete direction question.
    // Keep the person whose home is mentioned, and preserve the particle も.
    const trip = /^(?:(?:(去年|今年|来年)の)?(夏休み|冬休み|春休み|休み|週末)(も|に|は)?、?)?(?:(.+?)の(家|うち)|どこ|何処)(へ|に)(行き|帰り|いき)(ます|ました|たいです)(か)?$/u.exec(text);
    if (!trip) return '';
    const [, year, vacation, particle, owner, home, , motion, form, ka] = trip;
    const who = owner && person(owner);
    if (home && !who) return '';
    const when = vacation === '休み' ? 'kỳ nghỉ' : vacation === '週末' ? 'cuối tuần' : objects.get(vacation);
    const prefix = vacation ? when + (year ? ' ' + periods[year] : '') + ', ' : '';
    const ask = question || !!ka || !home;
    const subject = ask ? 'bạn ' : '';
    const verb = motion === '帰り' ? 'về' : home ? 'đến' : 'đi';
    const end = !home ? 'đâu' : 'nhà ' + who + (ask ? ' không' : '');
    if (!home && particle === 'も') return '';
    return sentence(prefix + subject + (particle === 'も' ? 'cũng ' : '') + forms.get(form) + verb + ' ' + end, ask);
  }

  function everyday(text, question) {
    const trip = travel(text, question);
    if (trip) return trip;
    const age = /^(.+?)(?:の年|の歳)は(\d{1,3})(?:歳|才)?です(か)?$/u.exec(text);
    if (age && person(age[1]) && Number(age[2]) <= 120) {
      const ask = question || !!age[3];
      return sentence(person(age[1]) + ' ' + Number(age[2]) + ' tuổi' + (ask ? ' à' : ''), ask);
    }
    const locative = locationAction(text, question);
    if (locative) return locative;
    const whichItem = /^(.+?)はどれですか$/u.exec(text);
    if (whichItem && objects.has(whichItem[1])) return sentence(objects.get(whichItem[1]) + ' là cái nào', true);
    const pointed = /^(この|その|あの)(.+?)です$/u.exec(text);
    if (pointed && objects.has(pointed[2])) return sentence(objects.get(pointed[2]) + ' ' + demonstrative[pointed[1]], question);
    const door = /^(?:(ドア|扉|戸|窓|店|入り?口)は)?(開いて|閉まって)(います|いません)(か)?$/u.exec(text);
    if (door) {
      const ask = question || !!door[4];
      if (ask && door[3] === 'いません') return '';
      return sentence((door[1] ? objects.get(door[1]) + ' ' : '') +
        (door[3] === 'いません' ? 'không ' : 'đang ') + (door[2] === '開いて' ? 'mở' : 'đóng') + (ask ? ' à' : ''), ask);
    }
    const pronoun = /^(あなた|君|私|僕|彼|彼女|皆さん|みなさん|みんな)は$/u.exec(text);
    if (pronoun && question) {
      const who = { あなた: 'bạn', 君: 'bạn', 私: 'tôi', 僕: 'tôi', 彼: 'anh ấy', 彼女: 'cô ấy' };
      return 'Còn ' + (who[pronoun[1]] || 'mọi người') + ' thì sao?';
    }
    const next = /^(.+?)(は|を)どうしますか$/u.exec(text);
    if (next) {
      const item = namedItem(next[1]);
      if (item) return next[2] === 'は' ? 'Còn ' + item + ' thì sao?' : 'Bạn định làm gì với ' + item + '?';
    }
    // Keep positive/negative requests, questions and ongoing states distinct.
    const action = /^(この|その|あの)?(ドア|扉|戸|窓|カーテン|箱|引き出し|傘|本|店|入り?口)(を|は|も)(まだ|もう)?(開け|閉め|閉じ)(ますか|ましたか|ましょうか|てください|ないでください|ている|ています|ていません|ました|ます|ません)(ね)?$/u.exec(text);
    if (!action) return '';
    const [, which, noun, particle, time, verb, form, soft] = action;
    const target = objects.get(noun) + (which ? ' ' + demonstrative[which] : '');
    const operation = verb === '開け' ? 'mở' : 'đóng';
    const also = particle === 'も' ? 'cũng ' : '';
    const state = /^てい/u.test(form);
    if (time === 'まだ' && !state && form !== 'ません') return '';
    if (time === 'もう' && !/^(ました|ましたか)$/u.test(form)) return '';
    if (form.endsWith('ください')) {
      if (question || soft) return '';
      return sentence((form === 'ないでください' ? 'xin đừng ' : 'xin hãy ') +
        operation + ' ' + target + (also ? ' nữa' : ''), false);
    }
    if (form === 'ますか' || form === 'ましょうか') {
      return sentence((form === 'ましょうか' ? 'để tôi ' : 'có cần ') +
        operation + ' ' + target + (also ? ' nữa' : '') + (form === 'ますか' ? ' không' : ' nhé'), true);
    }
    if (form === 'ましたか') return sentence('đã ' + operation + ' ' + target + (also ? ' nữa' : '') + ' chưa', true);
    if (question) return '';
    const marker = time === 'まだ' && form.endsWith('ません') ? 'vẫn chưa ' :
      form.endsWith('ません') ? 'không ' : time === 'まだ' ? 'vẫn ' : state ? 'đang ' : form === 'ました' ? 'đã ' : '';
    return sentence(also + marker + operation + ' ' + target + (soft ? ' nhé' : ''), false);
  }

  function conversation(phrase, question) {
    const daily = everyday(phrase, question);
    if (daily) return daily;
    const event = schedule(phrase, question);
    if (event) return event;
    const description = describeItem(phrase, question);
    if (description) return description;
    const choice = choices(phrase, question) || clothing(phrase, question);
    if (choice) return choice;
    const personLine = introductions(phrase, question) || reportedSpeech(phrase, question);
    if (personLine) return personLine;
    const spoken = fragment(phrase, question) || spokenVerb(phrase.replace(/こここで/gu, 'ここで'), question);
    if (spoken) return spoken;
    const items = itemPhrase(phrase, question);
    if (items) return items;
    const clock = clockPhrase(phrase, question);
    if (clock) return clock;
    // Preserve まだ + negative ("not yet") and requests for a particular
    // pace. A bare dictionary gloss loses both of these distinctions.
    const pending = /^(?:(.+?)(?:は|を))?まだ(食べて|飲んで|読んで|見て|買って|書いて|聞いて)(?:いません|ません|いない|ない)(か|の)?$/u.exec(phrase);
    if (pending && (!pending[1] || objects.has(pending[1]))) {
      const noun = pending[1] ? ' ' + objects.get(pending[1]) : '';
      return sentence('vẫn chưa ' + ongoing.get(pending[2]) + noun, question || !!pending[3]);
    }
    const polite = /^(もう少し|もうちょっと)?(ゆっくり|大きな声で|小さな声で|はっきり)(話して|言って|読んで)(ください|くれますか|もらえますか|もらえませんか|いただけますか|いただけませんか)$/u.exec(phrase);
    if (!polite) return '';
    const verb = polite[3] === '読んで' ? 'đọc' : 'nói';
    const manner = { ゆっくり: 'chậm', 大きな声で: 'to', 小さな声で: 'nhỏ', はっきり: 'rõ' }[polite[2]];
    const request = verb + ' ' + manner + (polite[1] ? ' hơn một chút' : ' lại');
    return polite[4] === 'ください' ? 'Xin hãy ' + request + '.' : 'Bạn có thể ' + request + ' được không?';
  }

  function translatePhrase(text) {
    const clean = text.normalize('NFKC').trim();
    const question = /[?？]$/u.test(clean);
    const phrase = clean.replace(/\s+/gu, '').replace(/[。?!]+$/u, '');
    if (!phrase || phrase.length > 64) return '';
    if (fixed.has(phrase)) return fixed.get(phrase);
    // Pure digit strings (codes and telephone numbers) must retain all
    // digits including leading zeroes instead of going through generation.
    if (/^\d[\d-]{2,22}\d$/u.test(phrase)) return phrase;
    // ASR may collapse a short answer into the previous question.
    const pair = /^(.+(?:です|ます)か)[?。、]?(はい|いいえ)$/u.exec(phrase);
    if (pair && !question) {
      const ask = introductions(pair[1], true) || reportedSpeech(pair[1], true);
      if (ask) return ask + (pair[2] === 'はい' ? ' Vâng.' : ' Không.');
    }
    const excuse = /^すみません[、。]?(.+)$/u.exec(phrase);
    if (excuse) {
      const meaning = describeItem(question ? excuse[1].replace(/どこですわ$/u, 'どこですか') : excuse[1], question);
      if (meaning) return 'Xin lỗi, ' + meaning[0].toLowerCase() + meaning.slice(1);
    }
    const connect = /^(でも|そして|それから)、?(.+)$/u.exec(phrase);
    if (connect) {
      const meaning = conversation(connect[2], question);
      if (meaning) return ({ でも: 'Nhưng ', そして: 'Và ', それから: 'Rồi ' })[connect[1]] +
        meaning[0].toLowerCase() + meaning.slice(1);
    }
    const spoken = conversation(phrase, question) || withResponses(phrase, question);
    if (spoken) return spoken;
    const lead = /^(?:(?:えー?と?|あの|まあ|うーん)[、?]?)?(?:(じゃあ?|では|それじゃあ?)(?:さあ?|ね)?、?)?([ぁ-ヿ一-龯]+)$/u.exec(phrase);
    if (lead && !question && leadIns.has(lead[2])) {
      const part = leadIns.get(lead[2]);
      return (lead[1] ? 'Vậy thì, ' + part : part[0].toUpperCase() + part.slice(1)) + '…';
    }
    if (!question && /^(?:え、?)?(?:じゃあ?|では|それじゃあ?)(?:さあ?)?$/u.test(phrase)) return 'Vậy thì…';
    // Only match complete questions. Preserve the quoted Japanese term
    // when the speaker asks what it means rather than using its gloss.
    const meaning = /^([ぁ-ヿ一-龯ー]{1,16})(?:って|とは)(?:どういう){1,2}意味(?:ですか)?$/u.exec(phrase);
    if (meaning) return '“' + meaning[1] + '” có nghĩa là gì?';
    const best = /^(?:今までで、?)?(?:一番|1番)(.+?)(い|かった)(.+?)(?:って|は)(何|なに|どれ)(?:ですか)?$/u.exec(phrase);
    if (best && adjectives.has(best[1])) {
      const noun = experiences.get(best[3]) || objects.get(best[3]);
      if (noun && !/^(何|なに|これ|それ|あれ)$/u.test(best[3])) {
        return sentence(noun + ' nào ' + adjectives.get(best[1]) + ' nhất' +
          (phrase.startsWith('今までで') ? ' từ trước đến nay' : ''), true);
      }
    }
    const whereBest = /^(?:どこ|何処)(?:が|で)?(?:一番|1番)(.+?)(?:い|かった)(?:ですか|の)?$/u.exec(phrase);
    if (whereBest && adjectives.has(whereBest[1])) return sentence('nơi nào ' + adjectives.get(whereBest[1]) + ' nhất', true);
    const location = /^(.+?)(?:は|って)どこ(?:ですか)?$/u.exec(phrase);
    if (location && places.has(location[1])) return sentence(places.get(location[1]) + ' ở đâu', true);
    if (/^(どこ|何処)(ですか)?$/u.test(phrase)) return 'Ở đâu?';
    const price = /^(この|その|あの)(.+?)はいくら(?:ですか)?$/u.exec(phrase);
    if (price && objects.has(price[2]) && !/^(何|なに|これ|それ|あれ)$/u.test(price[2])) {
      const item = price[2] === '本' ? 'cuốn sách' : objects.get(price[2]);
      const which = { この: 'này', その: 'đó', あの: 'kia' }[price[1]];
      return sentence(item + ' ' + which + ' bao nhiêu tiền', true);
    }
    const request = /^(.+?)をください$/u.exec(phrase);
    if (request && objects.has(request[1]) && request[1] !== '何' && request[1] !== 'なに') {
      return sentence('cho tôi ' + objects.get(request[1]), false);
    }
    const when = /^(明後日|今朝|今晩|今夜|今日|昨日|明日|毎日|毎朝|毎晩|来週|先週|来年|いつ|今)(?:は|、)?(.+)$/u.exec(phrase);
    const prefix = when ? times.get(when[1]) + ' ' : '';
    const body = when ? when[2] : phrase;
    if (when && fixed.has(body)) {
      const tail = fixed.get(body);
      return sentence(prefix + tail[0].toLowerCase() + tail.slice(1, -1), tail.endsWith('?'));
    }
    const routine = /^(お?風呂に入り|シャワーを浴び|寝|起き|出かけ|休み|食べ)(ます|ました|ません|ませんでした|たいです)(か)?$/u.exec(body);
    if (routine && !(routine[3] && routine[2].startsWith('ません'))) {
      const ask = question || !!routine[3] || when?.[1] === 'いつ';
      const action = { 風呂に入り: 'đi tắm', お風呂に入り: 'đi tắm', シャワーを浴び: 'tắm vòi sen',
        寝: 'đi ngủ', 起き: 'thức dậy', 出かけ: 'ra ngoài', 休み: 'nghỉ', 食べ: 'ăn' }[routine[1]];
      const past = routine[2] === 'ました' && ask && when?.[1] !== 'いつ';
      return sentence(prefix + (ask ? 'bạn ' : '') + (past ? '' : forms.get(routine[2])) + action +
        (ask && when?.[1] !== 'いつ' ? past ? ' chưa' : ' không' : ''), ask);
    }
    const adj = /^(一番|1番|とても|すごく)?(.+?)(い|かった|くない|くなかった)(?:です)?(か|ね)?$/u.exec(body);
    if (adj && adjectives.has(adj[2])) {
      const degree = adj[1] || '';
      const copula = adj[3].startsWith('く') ? 'không ' : '';
      const value = (/とても|すごく/u.test(degree) ? 'rất ' : '') + adjectives.get(adj[2]) +
        (degree.endsWith('番') ? ' nhất' : '') + (adj[4] === 'ね' ? ' nhỉ' : '');
      return sentence(prefix + copula + value, question || adj[4] === 'か');
    }
    const match = /^(.+?)(を|に|へ|まで)(歩いて)?(.+?)(ます|ました|ません|ませんでした|たいです|たくないです|ましょう)(か)?$/u.exec(body);
    if (!match) return '';
    const [, noun, particle, walking, stem, form, ka] = match;
    const motion = /^(行き|いき|帰り|来)$/u.test(stem);
    const continuous = ongoing.has(stem.slice(0, -1)) && stem.endsWith('い') && /^(ます|ました)$/u.test(form);
    const habit = when && when[1].startsWith('毎');
    const verb = continuous ? (habit ? '' : 'đang ') + ongoing.get(stem.slice(0, -1)) : verbs.get(stem);
    const target = (motion ? places : objects).get(noun);
    if (!verb || !target || motion === (particle === 'を') || (walking && !motion)) return '';
    // A negative question often expresses an invitation. Leave it to the full model.
    if (ka && form.startsWith('ません')) return '';
    const query = Boolean(ka || question || when?.[1] === 'いつ' || /^(何|なに|どこ|何処)$/u.test(noun));
    const action = walking ? 'đi bộ ' + (verb === 'về' ? 'về' : 'đến')
      : motion && particle === 'まで' && verb === 'đi' ? 'đi đến'
      : motion && verb === 'đi' && !/^(Nhật Bản|Việt Nam|Tokyo|Osaka|Kyoto|đâu)$/u.test(target) ? 'đến' : verb;
    const wh = when?.[1] === 'いつ' || /^(何|なに|どこ|何処)$/u.test(noun);
    const subject = query ? 'bạn ' : '';
    const suffix = query && !wh ? (form === 'ました' ? ' chưa' : ' không') : '';
    if (query && form === 'ましょう') return '';
    const tense = query && !wh && form === 'ました' ? '' : forms.get(form);
    return sentence(prefix + subject + tense + action + ' ' + target + suffix, query);
  }

  // SenseVoice can render 戸 (door, pronounced と) as a particle.
  // Require a nearby explicit mention, a supported predicate and a
  // complete parse. Leave other uses of とは and negative clauses alone.
  translatePhrase.inContext = (text, recent) => {
    const previous = recent.at(-1) || '';
    if (/(?:ドア|扉|戸|窓)は開いていますか/u.test(previous) && /^(?:はい、)?空いています[。!！]?$/u.test(text)) {
      return { text: text.replace('空いて', '開いて') };
    }
    if (/(?:着ますか|着たいですか)/u.test(previous) && /(?:コート|シャツ|上着|服|ジャケット|セーター|ワンピース)を期待です[。!！]?$/u.test(text)) {
      const corrected = text.replace('を期待です', 'を着たいです');
      if (translatePhrase(corrected)) return { text: corrected };
    }
    if (!recent.some(line => /ドア|扉|戸[はをもが]/u.test(line))) return;
    const reading = text.replace(/^(この|その|あの)?と(?=[はをも](?:開け|閉め|閉じ|どうしますか))/u, '$1戸');
    if (reading !== text && translatePhrase(reading)) return { text: reading };
  };

  // The service worker can also page in a single unambiguous noun from
  // the larger dictionary. Do not translate bare topics without a question.
  translatePhrase.nounQuestion = async (text, lookup) => {
    const question = /^(?:(私|わたし|僕|あなた|彼|彼女)の)?([ァ-ヿー一-龯]{2,16})は(どこですか[?。]?|\?)$/u.exec(
      text.normalize('NFKC').replace(/\s+/gu, ''));
    if (!question) return '';
    const [, owner, word, ending] = question;
    const gloss = await lookup(word);
    if (!gloss || !/^[\p{L} ]{1,36}$/u.test(gloss)) return '';
    const name = gloss[0].toLowerCase() + gloss.slice(1) + (owner ? ' của ' + owners[owner] : '');
    return sentence(ending === '?' ? 'còn ' + name + ' thì sao' : name + ' ở đâu', true);
  };

  if (typeof module !== 'undefined') module.exports = translatePhrase;
  else globalThis.translatePhrase = translatePhrase;
})();
