// Usage: node scripts/import_festival.js <festival.csv> <id> "<显示名称>" [官方片单URL]
// CSV columns (header row required): title,orig,director,section   (director: several names separated by " / " or ",")
const fs = require('fs'), path = require('path');
require('../js/match.js'); const M = globalThis.CahiersMatch;
const [csvPath, id, name, url] = process.argv.slice(2);
if (!csvPath || !id || !name) { console.error('usage: import_festival.js file.csv id name [url]'); process.exit(1); }
const root = path.join(__dirname, '..');
const ix = M.buildIndex(JSON.parse(fs.readFileSync(path.join(root, 'data/lookup.json'), 'utf8')));
function parseCSV(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += c; }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const [hdr, ...rows] = parseCSV(fs.readFileSync(csvPath, 'utf8').replace(/^﻿/, ''));
const col = k => hdr.findIndex(h => h.trim().toLowerCase() === k);
const films = [], unsure = [];
for (const r of rows) {
  const g = k => (col(k) >= 0 ? r[col(k)] || '' : '').trim();
  const dirs = g('director').split(/\s*(?:\/|,|，|、| and | & )\s*/).filter(Boolean);
  const d = [];
  for (const n of dirs) { const i = M.directorByName(ix, n); if (i != null) { const D = ix.data.directors[i]; if (M.norm(n) !== M.norm(D.name) && M.norm(n) !== M.norm(D.en) && !(D.alt || []).some(a => M.norm(a) === M.norm(n))) unsure.push(`${n} → ${D.name} / ${D.en}（未采用，确认后手动加）`); else d.push(i); } }
  films.push({ title: g('title'), orig: g('orig'), director: g('director'), section: g('section'), d });
}
const dir = path.join(root, 'data/festivals'); fs.mkdirSync(dir, { recursive: true });
const file = id + '.json';
fs.writeFileSync(path.join(dir, file), JSON.stringify({ name, url: url || '', updated: new Date().toISOString().slice(0, 10), films }, null, 1));
const idxPath = path.join(dir, 'index.json');
const idx = fs.existsSync(idxPath) ? JSON.parse(fs.readFileSync(idxPath, 'utf8')) : [];
const entry = { id, name, file }; const k = idx.findIndex(x => x.id === id);
if (k >= 0) idx[k] = entry; else idx.unshift(entry);
fs.writeFileSync(idxPath, JSON.stringify(idx, null, 1));
console.log(`${films.length} films, ${films.filter(f => f.d.length).length} by listed directors`);
if (unsure.length) console.log('Check these name matches:\n  ' + unsure.join('\n  '));
