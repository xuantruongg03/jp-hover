// Reproducible, offline build from the two documented inputs in data/javi/NOTICE.md.
// node scripts/build-lexicon.cjs final.csv jmdict-eng-3.6.2+20261208010459.json.tgz
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');
const { pageSize, hash, keys } = require('../utils/lexicon.js');

function input(file, digest) {
  const data = fs.readFileSync(file);
  if (createHash('sha256').update(data).digest('hex') !== digest) throw Error('Unexpected input ' + file);
  return data;
}

function parseVietnamese(csv) {
  const entries = new Map();
  const record = /("(?:[^"]|"")*"|[^,\r\n]+),("(?:[^"]|"")*"|[^,\r\n]*)\r?(?:\n|$)/y;
  const unquote = s => (s.startsWith('"') ? s.slice(1, -1).replace(/""/g, '"') : s).trim().normalize('NFC');
  while (record.lastIndex < csv.length) {
    const at = record.lastIndex;
    const row = record.exec(csv);
    if (!row) throw Error('Invalid CSV near character ' + at);
    const meaning = unquote(row[2]).replace(/\r?\n/g, ' ').replace(/\s+/gu, ' ');
    if (!/[a-zA-ZÀ-ỹ]/u.test(meaning) || /<[^>]*>|https?:\/\//.test(meaning)) continue;
    for (const raw of unquote(row[1]).split(/,\s*/)) {
      const word = raw.normalize('NFKC').trim();
      if (!/[ぁ-んァ-ヿ一-龯々]/u.test(word) || word.length > 48 || /[<>\r\n]/.test(word)) continue;
      if (!entries.has(word)) entries.set(word, [word, [], meaning, '', 0]);
    }
  }
  return entries;
}

function addReadings(entries, tar) {
  // The pinned tar archive contains a single JSON file with one entry per line.
  const data = zlib.gunzipSync(tar);
  const size = parseInt(data.toString('ascii', 124, 135), 8);
  let count = 0;
  for (let start = 512, end; start < size + 512; start = end + 1) {
    end = data.indexOf(10, start);
    if (end < 0) break;
    const line = data.toString('utf8', start, end);
    if (!line.startsWith('{"id":')) continue;
    const entry = JSON.parse(line.replace(/[,\]]$/, ''));
    count++;
    for (const form of [...entry.kanji, ...entry.kana]) {
      const row = entries.get(form.text.normalize('NFKC'));
      if (!row) continue;
      const forms = entry.kana.filter(r => r.text === form.text || r.appliesToKanji.includes('*') ||
        r.appliesToKanji.includes(form.text));
      if (!forms.length) continue;
      const sense = entry.sense.find(s => s.appliesToKanji.includes('*') || s.appliesToKanji.includes(form.text));
      const pos = sense?.partOfSpeech.find(p => /^(?:adj-|v[15ks]|n|exp|adv|prt|int)/.test(p));
      if (!row[3] || (form.common && !row[4])) row[3] = pos || '';
      if (form.common) row[4] = 1;
      for (const r of forms) {
        if (r.tags.includes('ik') || row[1].includes(r.text)) continue;
        if (r.common) row[1].unshift(r.text);
        else row[1].push(r.text);
      }
    }
  }
  if (count !== 219426) throw Error('Incomplete JMdict ' + count);
}

const entries = parseVietnamese(input(process.argv[2], '8b25e5e841c47c61bd77c8c6dc959ac325330a484500387677cec04a34d2377c').toString('utf8'));
addReadings(entries, input(process.argv[3], 'e7c338cdec0beea69fc26d6274a41ad9db1a94719ad9b3285df9f2efd41419d0'));
const rows = [...entries.values()];
for (const [word, readings] of rows) {
  if (/^[ぁ-んァ-ヶー]+$/.test(word)) readings.splice(0, readings.length, word);
}
// Keep common terms together for fewer page loads. Ties keep source order.
rows.sort((a, b) => b[4] - a[4] || Number(!!b[3]) - Number(!!a[3]) || a[0].length - b[0].length);
const folder = path.join(__dirname, '..', 'data', 'javi');
fs.mkdirSync(folder, { recursive: true });
let bytes = 0;
function write(name, data) {
  const zipped = zlib.gzipSync(data, { level: 6 });
  bytes += zipped.length;
  fs.writeFileSync(path.join(folder, name + '.gz'), zipped);
}
const pairs = [];
for (let id = 0; id < rows.length; id++) {
  if (!(id % pageSize)) write(id / pageSize, JSON.stringify(rows.slice(id, id + pageSize)));
  for (const key of keys(rows[id])) pairs.push(hash(key) * 1048576 + id);
}
pairs.sort((a, b) => a - b);
const index = Buffer.alloc(pairs.length * 8);
pairs.forEach((pair, i) => {
  index.writeUInt32LE(Math.floor(pair / 1048576), i * 8);
  index.writeUInt32LE(pair % 1048576, i * 8 + 4);
});
write('index', index);
console.log({ words: rows.length, withReading: rows.filter(r => r[1].length).length,
  pages: Math.ceil(rows.length / pageSize), keys: pairs.length, bytes });
