importScripts('match.js');
const M = self.CahiersMatch;
const REMOTE = 'https://nathanzhe.github.io/cahiers-du-repertoire/data/lookup.json';
const SITE = 'https://nathanzhe.github.io/cahiers-du-repertoire/';
const DAY = 24 * 3600 * 1000;
let ixPromise = null;

async function loadData() {
  const { cache } = await chrome.storage.local.get('cache');
  if (cache && Date.now() - cache.at < DAY) return cache.data;
  try {
    const r = await fetch(REMOTE, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    await chrome.storage.local.set({ cache: { at: Date.now(), data } });
    return data;
  } catch (e) {
    if (cache) return cache.data;                       // stale copy is better than nothing
    return (await fetch(chrome.runtime.getURL('lookup.json'))).json();   // copy bundled with the extension
  }
}
// 插件只标手册好评：去掉只在编辑个人十佳里的片（x=1）
function getIndex() { return ixPromise || (ixPromise = loadData().then(d => { d.films = d.films.filter(f => !f.x); return M.buildIndex(d); })); }

function summary(ix, i) {
  const d = ix.data.directors[i];
  return { name: d.name, en: d.en, tier: d.tier, n: d.n, recent: d.recent, top10: d.top10, span: d.span, country: d.country,
           films: ix.filmsOf[i].slice(0, 8).map(f => { const x = ix.data.films[f]; return `${x.zh || x.orig}（${x.year}）`; }),
           url: SITE + '#q=' + encodeURIComponent(d.name) };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    const ix = await getIndex();
    if (msg.type === 'page') {
      const films = msg.db ? ix.byDb.get(msg.db) || [] : msg.lb ? ix.byLb.get(msg.lb) || [] : [];
      const film = films.length ? ix.data.films[films[0]] : null;
      const filmDirs = film ? film.d : [];
      const names = msg.names.map(n => {
        let i = M.directorByName(ix, n);
        if (i == null && filmDirs.length === 1 && msg.names.length === 1) i = filmDirs[0];
        return i == null ? null : summary(ix, i);
      });
      reply({ names, inList: !!film, version: ix.data.version });
    } else if (msg.type === 'search') {
      const q = M.parseLine(msg.text); if (!q) return reply({});
      const r = M.lookupLocal(ix, q);
      reply({ directors: r.directors.slice(0, 5).map(i => summary(ix, i)),
              films: r.films.slice(0, 5).map(f => { const x = ix.data.films[f]; return { title: x.zh || x.orig, orig: x.orig, year: x.year, directors: x.d.map(i => summary(ix, i)) }; }),
              site: SITE + '#q=' + encodeURIComponent(msg.text) });
    } else if (msg.type === 'refresh') {
      await chrome.storage.local.remove('cache'); ixPromise = null; const ix2 = await getIndex(); reply({ version: ix2.data.version });
    }
  })().catch(e => reply({ error: String(e) }));
  return true;
});
