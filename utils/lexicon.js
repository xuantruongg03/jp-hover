// Shared by the offline pack builder and the MV3 service worker.
// Only the small index and recently used pages are kept in memory, once per browser.
(() => {
  const pageSize = 4096;
  const kana = text => text.normalize('NFKC').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const fold = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
  function glosses(meaning) {
    return meaning.replace(/\([^()]*\)/g, ' ').split(/(?:\d+\.\s+|[,;\/\n])/)
      .map(s => s.trim().replace(/\.$/, '')).filter(s => s && s.length <= 64).slice(0, 10);
  }
  function keys([word, readings, meaning]) {
    return new Set([word, kana(word), ...readings.map(kana), ...glosses(meaning).map(g => 'vi:' + fold(g))]);
  }
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  async function unpack(name) {
    const response = await fetch(chrome.runtime.getURL('data/javi/' + name + '.gz'));
    if (!response.ok) throw new Error('Cannot read dictionary ' + name);
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }

  function createReader(load = unpack) {
    let index;
    const pages = new Map();
    function page(n) {
      const promise = pages.get(n) || load(String(n)).then(data => JSON.parse(new TextDecoder().decode(data)))
        .catch(error => { pages.delete(n); throw error; });
      pages.delete(n);
      pages.set(n, promise);
      if (pages.size > 12) pages.delete(pages.keys().next().value);
      return promise;
    }
    return async function lookup(request) {
      // Index entries are sorted (hash, record number) pairs, little-endian.
      index ??= load('index').then(data => new Uint32Array(data)).catch(err => { index = null; throw err; });
      const pairs = await index;
      const jobs = new Map();
      for (const key of request) {
        const h = hash(key);
        let lo = 0, hi = pairs.length / 2;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (pairs[mid * 2] < h) lo = mid + 1;
          else hi = mid;
        }
        for (let i = lo * 2; pairs[i] === h && i < lo * 2 + 48; i += 2) {
          const id = pairs[i + 1];
          if (!jobs.has(id)) jobs.set(id, new Set());
          jobs.get(id).add(key);
          if (jobs.size >= 80) break;
        }
        if (jobs.size >= 80) break;
      }
      const rows = await Promise.all([...jobs].map(async ([id, expected]) => {
        const row = (await page(Math.floor(id / pageSize)))[id % pageSize];
        // Hash collisions are possible. Always verify against the actual text.
        if (!row || ![...keys(row)].some(key => expected.has(key))) return null;
        return row;
      }));
      return rows.filter(Boolean);
    };
  }

  const api = { pageSize, hash, keys, glosses, fold, kana, createReader };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.JpLexicon = api;
})();
