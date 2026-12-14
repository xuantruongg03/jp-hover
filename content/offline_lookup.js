// Content scripts only retain the last few hundred relevant terms. All pack
// reads happen in the shared extension service worker, never on the website.
const offlineJapanese = (() => {
  const cache = new Map();
  const hira = text => katakanaToHiragana(text.normalize('NFKC'));
  const posLabel = code => {
    if (code.startsWith('v1')) return ['v2', 'Động từ nhóm II'];
    if (code.startsWith('v5')) return ['v1', 'Động từ nhóm I'];
    if (/^v[ks]/.test(code)) return ['v3', 'Động từ nhóm III'];
    if (code.startsWith('adj-i')) return ['adj-i', 'Tính từ -i'];
    if (code === 'adj-na') return [code, 'Tính từ -na'];
    if (/^n($|-)/.test(code)) return ['n', 'Danh từ'];
    return [code, ({ adv: 'Phó từ', exp: 'Cụm từ', int: 'Thán từ', prt: 'Trợ từ' })[code] || ''];
  };

  function makeKeys(text) {
    const keys = new Set();
    const jp = /[ぁ-ヿ一-龯々]/.test(text);
    if (text.length <= 48) {
      keys.add(text);
      keys.add(hira(text));
    }
    if (!jp && text.length <= 64) {
      keys.add('vi:' + removeVietnameseTones(text));
      if (/^[a-zāīūēō'-]+$/i.test(text)) keys.add(romajiToHiragana(text));
    }
    if (jp) {
      keys.add(text.replace(/[。！!]$/, ''));
      // Look up longer compounds before their constituents. Do not turn
      // arbitrary kana substrings inside a sentence into unrelated homophones.
      for (const part of text.slice(0, 240).match(/[ぁ-ヿ一-龯々]+/g) || []) {
        for (let start = 0; start < part.length && keys.size < 900; start++) {
          if (!/[一-龯ァ-ヶ々]/.test(part[start])) continue;
          for (let n = Math.min(12, part.length - start); n >= 2; n--) {
            const span = part.slice(start, start + n);
            if (/[はをが]/.test(span)) continue;
            keys.add(span);
          }
        }
      }
    }
    // Hydrate possible base forms so the existing inflection logic can
    // recognize words outside the small built-in dictionary.
    for (const candidate of [...keys]) {
      if (!/[ぁ-ん]$/.test(candidate) || candidate.length > 24) continue;
      for (const rule of GRAMMAR_DEINFLECT_PATTERNS) {
        if (!candidate.endsWith(rule.suffix) || candidate.length <= rule.suffix.length) continue;
        const stem = candidate.slice(0, -rule.suffix.length);
        for (const suffix of rule.replace) keys.add(stem + suffix);
        if (keys.size >= 1190) return [...keys].slice(0, 1200);
      }
    }
    return [...keys];
  }

  function remember(word, item) {
    if (cache.has(word)) cache.delete(word);
    cache.set(word, { baseWord: word, item, isKanaMatch: false });
    if (cache.size > 512) cache.delete(cache.keys().next().value);
  }

  async function prepare(raw, signal) {
    const text = raw.trim().normalize('NFKC');
    if (!text || signal?.aborted || !globalThis.chrome?.runtime?.id) return [];
    const keys = makeKeys(text);
    if (!keys.length) return [];
    let rows;
    try { rows = await chrome.runtime.sendMessage({ action: 'LOOKUP_JAVI', keys }); }
    catch (_) { return []; }
    if (signal?.aborted || !Array.isArray(rows)) return [];
    const matches = [];
    const reading = /^[a-zāīūēō'-]+$/i.test(text) ? romajiToHiragana(text) : hira(text);
    const vi = removeVietnameseTones(text);
    let changed = false;
    for (const [word, readings, m, code, common] of rows) {
      const [pos, label] = posLabel(code);
      const alt = readings.filter(r => r !== readings[0]).slice(0, 3);
      const t = [label, alt.length ? 'Cách đọc khác · ' + alt.join('、') : '', 'Bunchaway'].filter(Boolean).join(' · ');
      const item = { r: readings[0] || '', m, t, pos, packed: true };
      const exact = word === text;
      const readingMatch = readings.find(r => hira(r) === reading);
      // Do not use a rare alternative reading as a segmentation boundary.
      if (exact || (code && word.length > 1 && /[一-龯ァ-ヶ]/.test(word))) {
        if (!cache.has(word)) changed = true;
        remember(word, item);
      }
      let score = 0;
      if (exact) score = 205;
      else if (readingMatch || hira(word) === reading) score = 186;
      else if (keys.includes('vi:' + vi) && removeVietnameseTones(m).includes(vi)) {
        const primary = m.replace(/^1\.\s*/, '').split(/[,;(/]/)[0].trim().replace(/\.$/, '');
        score = primary.toLowerCase() === text.toLowerCase() ? 171 :
          removeVietnameseTones(primary) === vi ? 158 : 130;
      }
      if (score) matches.push({ ...item, word, r: readingMatch || item.r, score: score + common });
    }
    if (changed) {
      LOOKUP_CACHE.clear();
      window.japaneseEngine?.clauseTokenCache?.clear();
    }
    return matches;
  }

  function merge(core, packed, limit = 35) {
    const unique = new Map(core.map(item => [item.word, item]));
    for (const term of packed) {
      const local = unique.get(term.word);
      if (!local) {
        const override = getCustomDictionaryOverrides()[term.word];
        unique.set(term.word, override ? { ...term, ...override, t: override.t || 'Từ tùy chỉnh' } : term);
      } else if (!local.isCustomOverride) {
        const extra = term.m !== local.m && !local.m.includes(term.m) ? term.m : '';
        unique.set(term.word, { ...local, extra, score: Math.max(local.score, term.score) });
      }
    }
    return [...unique.values()].sort((a, b) => b.score - a.score).slice(0, limit);
  }

  return { prepare, merge, entry: word => cache.get(word) || null };
})();
