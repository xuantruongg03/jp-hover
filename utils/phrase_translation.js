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
    今何時ですか: 'Bây giờ là mấy giờ?', 何時ですか: 'Mấy giờ rồi?', 元気ですか: 'Bạn khỏe không?',
    どういう意味: 'Nghĩa là gì?', どういう意味ですか: 'Nghĩa là gì?', どうして: 'Tại sao?',
    いくらですか: 'Bao nhiêu tiền?', これはいくらですか: 'Cái này bao nhiêu tiền?',
    どうぞ: 'Xin mời.', じゃあ: 'Vậy thì…', また明日: 'Hẹn mai gặp lại.',
    もう一度言ってください: 'Xin hãy nói lại một lần nữa.', ゆっくり話してください: 'Xin hãy nói chậm lại.',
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
    const response = { はい: 'Vâng', うん: 'Ừ', えと: 'Ừm', えっと: 'Ừm', ええ: 'Vâng' };
    const leading = /^(はい|うん|えっ?と|ええ)[、。]/u.exec(phrase);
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

  function conversation(phrase, question) {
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

  if (typeof module !== 'undefined') module.exports = translatePhrase;
  else globalThis.translatePhrase = translatePhrase;
})();
